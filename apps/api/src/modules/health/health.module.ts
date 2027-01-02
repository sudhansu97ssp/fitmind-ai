import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, Model, Types } from 'mongoose';
import {
  customCalorieAdjustmentSchema,
  healthProfileSchema,
  onboardingSchema,
  updateHealthProfileSchema,
  type CustomCalorieAdjustmentInput,
  type HealthCalculationHistoryEntry,
  type HealthCalculationResult,
  type HealthProfileDto,
  type HealthProfileInput,
  type OnboardingInput,
  type UpdateHealthProfileInput,
} from '@fitmind/shared';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { getIpPrefix } from '../../common/security.util';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuditService } from '../audit/audit.module';
import { User, UserDocument } from '../users/schemas/user.schema';
import { HealthCalculationService } from './health-calculation.service';
import {
  HealthCalculationSnapshot,
  HealthCalculationSnapshotDocument,
} from './schemas/health-calculation-snapshot.schema';
import {
  HealthProfile,
  HealthProfileDocument,
} from './schemas/health-profile.schema';

function toProfileDto(doc: HealthProfileDocument): HealthProfileDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    name: doc.name,
    dateOfBirth: doc.dateOfBirth,
    biologicalSex: doc.biologicalSex,
    heightCm: doc.heightCm,
    currentWeightKg: doc.currentWeightKg,
    targetWeightKg: doc.targetWeightKg,
    dietaryPreference: doc.dietaryPreference,
    foodAllergies: doc.foodAllergies,
    activityLevel: doc.activityLevel,
    workoutSchedule: doc.workoutSchedule,
    preferredCuisines: doc.preferredCuisines,
    dailyRoutine: doc.dailyRoutine ?? '',
    sleepSchedule: doc.sleepSchedule,
    healthConsiderations: doc.healthConsiderations,
    goals: doc.goals,
    pregnancyOrNursing: doc.pregnancyOrNursing,
    timezone: doc.timezone,
    units: doc.units,
    onboardingCompletedAt: doc.onboardingCompletedAt?.toISOString(),
    schemaVersion: doc.schemaVersion,
    updatedAt: doc.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class HealthProfileService {
  constructor(
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    @InjectModel(HealthCalculationSnapshot.name)
    private readonly snapshotModel: Model<HealthCalculationSnapshotDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly calcService: HealthCalculationService,
    private readonly audit: AuditService,
  ) {}

  private async getLatestBodyInputs(userId: string) {
    const oid = new Types.ObjectId(userId);
    const [latestWeight, latestMeasurement] = await Promise.all([
      this.connection
        .collection('weight_logs')
        .find({ userId: oid })
        .sort({ loggedAt: -1 })
        .limit(1)
        .toArray(),
      this.connection
        .collection('body_measurements')
        .find({ userId: oid })
        .sort({ recordedAt: -1 })
        .limit(1)
        .toArray(),
    ]);
    const w = latestWeight[0] ? Number(latestWeight[0].weightKg) : undefined;
    const m = latestMeasurement[0];
    return {
      latestWeightKg: Number.isFinite(w) ? w : undefined,
      measurements: m
        ? {
            waistCm: m.waistCm != null ? Number(m.waistCm) : undefined,
            neckCm: m.neckCm != null ? Number(m.neckCm) : undefined,
            hipCm: m.hipCm != null ? Number(m.hipCm) : undefined,
            bodyFatPct: m.bodyFatPct != null ? Number(m.bodyFatPct) : undefined,
          }
        : undefined,
    };
  }

  async getProfile(userId: string): Promise<HealthProfileDto | null> {
    const doc = await this.profileModel.findOne({
      userId: new Types.ObjectId(userId),
    });
    return doc ? toProfileDto(doc) : null;
  }

  async upsertProfile(
    userId: string,
    input: HealthProfileInput | UpdateHealthProfileInput,
    meta: { ipPrefix: string; correlationId: string },
    markOnboardingComplete = false,
  ): Promise<HealthProfileDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents name');
    if (!user) throw new NotFoundException('User not found');

    const payload: Record<string, unknown> = { ...input };
    if (!user.consents?.sensitiveHealthFields) {
      delete payload.pregnancyOrNursing;
    }

    if (markOnboardingComplete) {
      payload.onboardingCompletedAt = new Date();
    }

    const doc = await this.profileModel.findOneAndUpdate(
      { userId: oid },
      {
        $set: payload,
        $setOnInsert: { userId: oid, schemaVersion: 1 },
      },
      { upsert: true, new: true, runValidators: true },
    );

    if (markOnboardingComplete) {
      await this.userModel.updateOne(
        { _id: oid },
        {
          $set: {
            onboardingCompleted: true,
            ...(input.name ? { name: input.name } : {}),
          },
        },
      );
    }

    // Store deterministic calculation snapshot whenever full metrics exist
    if (
      doc.dateOfBirth &&
      doc.heightCm &&
      doc.currentWeightKg &&
      doc.targetWeightKg &&
      doc.biologicalSex &&
      doc.activityLevel
    ) {
      await this.computeAndStoreSnapshot(userId, doc);
    }

    await this.audit.record({
      actorUserId: userId,
      action: markOnboardingComplete
        ? 'health.onboarding_completed'
        : 'health.profile_updated',
      resourceType: 'HealthProfile',
      resourceId: doc._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return toProfileDto(doc);
  }

  async completeOnboarding(
    userId: string,
    input: OnboardingInput,
    meta: { ipPrefix: string; correlationId: string },
  ): Promise<HealthProfileDto> {
    if (input.consents) {
      const setObj: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(input.consents)) {
        if (typeof v === 'boolean') setObj[`consents.${k}`] = v;
      }
      if (Object.keys(setObj).length > 0) {
        await this.userModel.updateOne(
          { _id: new Types.ObjectId(userId) },
          { $set: setObj },
        );
      }
    }

    return this.upsertProfile(userId, input.profile, meta, true);
  }

  async getCalculations(
    userId: string,
    targetCaloriesOverride?: number | null,
    persistSnapshot = false,
  ): Promise<HealthCalculationResult | null> {
    const profile = await this.profileModel.findOne({
      userId: new Types.ObjectId(userId),
    });
    if (!profile) return null;

    if (persistSnapshot) {
      return this.computeAndStoreSnapshot(userId, profile, targetCaloriesOverride);
    }

    const live = await this.getLatestBodyInputs(userId);
    return this.calcService.calculate({
      dateOfBirth: profile.dateOfBirth,
      biologicalSex: profile.biologicalSex,
      heightCm: profile.heightCm,
      currentWeightKg: live.latestWeightKg ?? profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goals: profile.goals,
      pregnancyOrNursing: profile.pregnancyOrNursing,
      healthConsiderations: profile.healthConsiderations,
      targetCaloriesOverride,
      measurements: live.measurements,
    });
  }

  async getCalculationHistory(
    userId: string,
    limit = 30,
  ): Promise<HealthCalculationHistoryEntry[]> {
    const docs = await this.snapshotModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ calculatedAt: -1 })
      .limit(Math.min(Math.max(1, limit), 100))
      .lean();

    return docs.map((d) => ({
      id: d._id.toString(),
      version: d.version,
      bmi: d.bmi,
      bmiCategory: d.bmiCategory,
      bmrKcal: d.bmrKcal,
      tdeeKcal: d.tdeeKcal,
      targetKcal: d.targetKcal,
      weightKg: d.weightKg,
      heightCm: d.heightCm,
      calculatedAt: d.calculatedAt.toISOString(),
    }));
  }

  private async computeAndStoreSnapshot(
    userId: string,
    profile: HealthProfileDocument,
    targetCaloriesOverride?: number | null,
  ): Promise<HealthCalculationResult> {
    const live = await this.getLatestBodyInputs(userId);
    const result = this.calcService.calculate({
      dateOfBirth: profile.dateOfBirth,
      biologicalSex: profile.biologicalSex,
      heightCm: profile.heightCm,
      currentWeightKg: live.latestWeightKg ?? profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goals: profile.goals,
      pregnancyOrNursing: profile.pregnancyOrNursing,
      healthConsiderations: profile.healthConsiderations,
      targetCaloriesOverride,
      measurements: live.measurements,
    });

    await this.snapshotModel.create({
      userId: new Types.ObjectId(userId),
      version: result.version,
      bmi: result.bmi.value,
      bmiCategory: result.bmi.category,
      bmrKcal: result.bmr.valueKcal,
      tdeeKcal: result.tdee.valueKcal,
      targetKcal: result.calories.targetKcal,
      weightKg: result.inputs.weightKg,
      heightCm: result.inputs.heightCm,
      inputsSnapshot: result.inputs,
      calculatedAt: new Date(result.calculatedAt),
      schemaVersion: 1,
    });

    return result;
  }
}

@ApiTags('Health Profile & Calculations')
@ApiBearerAuth()
@Controller('api/v1/health')
export class HealthProfileController {
  constructor(private readonly service: HealthProfileService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated user health profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getProfile(user.id);
  }

  @Put('profile')
  @ApiOperation({ summary: 'Create or replace health profile' })
  putProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(healthProfileSchema)) body: HealthProfileInput,
    @Req() req: RequestWithContext,
  ) {
    return this.service.upsertProfile(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Partially update health profile' })
  patchProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateHealthProfileSchema))
    body: UpdateHealthProfileInput,
    @Req() req: RequestWithContext,
  ) {
    return this.service.upsertProfile(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Post('onboarding')
  @ApiOperation({ summary: 'Complete initial health onboarding' })
  onboarding(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(onboardingSchema)) body: OnboardingInput,
    @Req() req: RequestWithContext,
  ) {
    return this.service.completeOnboarding(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Get('calculations')
  @ApiOperation({ summary: 'Get deterministic BMI, BMR, TDEE, calorie/macro targets & safety flags' })
  getCalculations(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getCalculations(user.id);
  }

  @Post('calculations/recalculate')
  @ApiOperation({ summary: 'Recalculate and persist a versioned calculation snapshot' })
  recalculate(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(customCalorieAdjustmentSchema))
    body: CustomCalorieAdjustmentInput,
  ) {
    return this.service.getCalculations(user.id, body.targetCaloriesOverride, true);
  }

  @Get('calculations/history')
  @ApiOperation({ summary: 'Get historical BMI/BMR/TDEE calculation snapshots' })
  history(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    const n = limit ? Number(limit) : 30;
    return this.service.getCalculationHistory(user.id, Number.isFinite(n) ? n : 30);
  }
}
