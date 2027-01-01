import { Body, Controller, Get, Patch, Post, Put, Req } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import {
  healthProfileSchema,
  onboardingSchema,
  updateHealthProfileSchema,
  type HealthProfileDto,
  type HealthProfileInput,
  type OnboardingInput,
  type UpdateHealthProfileInput,
} from '@fitmind/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { getIpPrefix } from '../../common/security.util';
import { User, UserDocument } from '../users/schemas/user.schema';
import { AuditService } from '../audit/audit.module';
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
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly audit: AuditService,
  ) {}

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
    // Never store separately-consented sensitive field unless user consented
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
}

@ApiTags('Health Profile')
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
}
