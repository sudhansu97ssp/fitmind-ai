import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import { z } from 'zod';
import {
  createScenarioSchema,
  type CreateScenarioInput,
  type HealthScenarioDto,
  type HealthScenarioProjectionPoint,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import { HealthProfile, HealthProfileDocument } from '../health/schemas/health-profile.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

@Schema({ collection: 'health_scenarios', timestamps: true })
export class HealthScenario {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ type: SchemaTypes.Mixed, required: true }) inputs: CreateScenarioInput;
  @Prop({ type: SchemaTypes.Mixed, required: true }) baseline: HealthScenarioDto['baseline'];
  @Prop({ type: SchemaTypes.Mixed, required: true }) simulated: HealthScenarioDto['simulated'];
  @Prop({ type: SchemaTypes.Mixed, required: true }) projection: HealthScenarioProjectionPoint[];
  @Prop({ type: String, default: undefined }) aiExplanation?: string;
  @Prop({ type: [String], default: [] }) assumptions: string[];
  createdAt: Date;
}

export type HealthScenarioDocument = HydratedDocument<HealthScenario>;
export const HealthScenarioSchema = SchemaFactory.createForClass(HealthScenario);
HealthScenarioSchema.index({ userId: 1, createdAt: -1 });

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toDto(d: HealthScenarioDocument): HealthScenarioDto {
  return {
    id: d._id.toString(),
    title: d.title,
    inputs: d.inputs,
    baseline: d.baseline,
    simulated: d.simulated,
    projection: d.projection,
    aiExplanation: d.aiExplanation,
    assumptions: d.assumptions,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class SimulationsService {
  constructor(
    @InjectModel(HealthScenario.name) private readonly model: Model<HealthScenarioDocument>,
    @InjectModel(HealthProfile.name) private readonly profileModel: Model<HealthProfileDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly calcService: HealthCalculationService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async list(userId: string): Promise<HealthScenarioDto[]> {
    const docs = await this.model.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(30);
    return docs.map(toDto);
  }

  async simulate(userId: string, input: CreateScenarioInput): Promise<HealthScenarioDto> {
    const oid = new Types.ObjectId(userId);
    const [profile, user] = await Promise.all([
      this.profileModel.findOne({ userId: oid }).lean(),
      this.userModel.findById(oid).select('consents').lean(),
    ]);
    if (!profile) {
      throw new BadRequestException({
        code: 'PROFILE_REQUIRED',
        message: 'Complete your Health Profile onboarding before running What-if simulations.',
      });
    }

    const baseCalc = this.calcService.calculate({
      dateOfBirth: profile.dateOfBirth,
      biologicalSex: profile.biologicalSex,
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goals: profile.goals,
      pregnancyOrNursing: profile.pregnancyOrNursing,
      healthConsiderations: profile.healthConsiderations,
    });

    // Deterministic physics/nutrition approximation:
    // ~0.04 kcal per step * weight factor, ~300 kcal per average 45m workout spread daily, ~7700 kcal per kg fat tissue (w/ metabolic adaptation dampening)
    const stepsKcal = Math.round(input.additionalStepsPerDay * 0.04 * (profile.currentWeightKg / 70));
    const workoutDeltaDays = input.workoutsPerWeek - (profile.workoutSchedule?.daysPerWeek ?? 3);
    const workoutKcalPerDay = Math.round((workoutDeltaDays * 280) / 7);
    const dailyActivityDeltaKcal = stepsKcal + workoutKcalPerDay;

    const minFloor = profile.biologicalSex === 'male' ? 1500 : profile.biologicalSex === 'female' ? 1200 : 1350;
    const rawIntake = baseCalc.calories.targetKcal + input.calorieAdjustmentKcal;
    const safetyFloorApplied = rawIntake < minFloor;
    const effectiveIntake = Math.max(minFloor, rawIntake);

    // Effective energy balance relative to maintenance (negative = deficit)
    const effectiveDailyBalance = effectiveIntake - (baseCalc.tdee.valueKcal + dailyActivityDeltaKcal);

    // Apply conservative 0.85 dampening for real-world metabolic adaptation
    const rawWeeklyKg = (effectiveDailyBalance * 7) / 7700;
    const estimatedWeeklyChangeKg = round1(Math.max(-0.9, Math.min(0.6, rawWeeklyKg * 0.85)));

    const warnings: string[] = [];
    if (safetyFloorApplied) {
      warnings.push(`Intake clamped to conservative clinical floor (${minFloor} kcal/day).`);
    }
    if (input.additionalSleepHours > 0) {
      warnings.push('Extra sleep does not directly burn fixed calories, but supports recovery, appetite hormones, and adherence.');
    }
    if (Math.abs(estimatedWeeklyChangeKg) >= 0.75) {
      warnings.push('Aggressive projected pace may increase fatigue or lean-mass loss; moderate adjustments are more sustainable.');
    }

    const projection: HealthScenarioProjectionPoint[] = [];
    const now = Date.now();
    for (let w = 0; w <= input.horizonWeeks; w += 1) {
      const mid = round1(Math.max(35, profile.currentWeightKg + estimatedWeeklyChangeKg * w));
      const uncertaintyBand = round1(Math.abs(estimatedWeeklyChangeKg * w) * 0.28 + 0.3);
      projection.push({
        week: w,
        dateLocal: new Date(now + w * 7 * 86400000).toISOString().slice(0, 10),
        projectedWeightKg: mid,
        rangeLowKg: round1(mid - uncertaintyBand),
        rangeHighKg: round1(mid + uncertaintyBand),
      });
    }

    const projectedEndWeightKg = projection[projection.length - 1].projectedWeightKg;
    const diffToGoal = profile.targetWeightKg - profile.currentWeightKg;
    let estimatedWeeksToGoal: number | null = null;
    if (Math.abs(diffToGoal) >= 0.5 && estimatedWeeklyChangeKg !== 0 && Math.sign(diffToGoal) === Math.sign(estimatedWeeklyChangeKg)) {
      estimatedWeeksToGoal = Math.min(104, Math.ceil(Math.abs(diffToGoal / estimatedWeeklyChangeKg)));
    }

    const baseline = {
      weightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      tdeeKcal: baseCalc.tdee.valueKcal,
      targetCaloriesKcal: baseCalc.calories.targetKcal,
      proteinG: baseCalc.macros.proteinG,
      bmi: baseCalc.bmi.value,
    };

    const simulated = {
      dailyActivityDeltaKcal,
      effectiveDailyEnergyBalanceKcal: Math.round(effectiveDailyBalance),
      estimatedWeeklyChangeKg,
      projectedEndWeightKg,
      estimatedWeeksToGoal,
      newProteinG: Math.round(baseCalc.macros.proteinG + input.additionalProteinG),
      safetyFloorApplied,
      warnings,
    };

    const assumptions = [
      'Uses Mifflin-St Jeor TDEE baseline with ~7,700 kcal/kg approximation and 15% metabolic adaptation dampening.',
      'Step energy estimate scales linearly with body weight (~0.04 kcal/step at 70 kg).',
      'Uncertainty range widens by ±28% over time to reflect real-world adherence, water retention, and metabolism.',
      'Estimates are educational projections, NOT guaranteed outcomes.',
    ];

    let aiExplanation: string | undefined;
    if (user?.consents?.aiProcessing && this.aiProvider.isConfigured()) {
      try {
        const aiRes = await this.aiProvider.generateStructured({
          userId,
          feature: 'what_if_explanation',
          promptVersion: 'what-if.v1',
          systemInstruction:
            'Explain this ALREADY-CALCULATED deterministic simulation in clear, supportive plain English JSON { "explanation": string }. Do NOT change any numbers or claim guaranteed weight loss.',
          userPrompt: JSON.stringify({ title: input.title, inputs: input, baseline, simulated }),
          schema: z.object({ explanation: z.string().min(10).max(700) }),
          tier: 'fast',
          temperature: 0.3,
        });
        aiExplanation = aiRes.data.explanation;
      } catch {
        // Simulation stays fully functional without AI narrative
      }
    }

    const doc = await this.model.create({
      userId: oid,
      title: input.title,
      inputs: input,
      baseline,
      simulated,
      projection,
      aiExplanation,
      assumptions,
    });

    return toDto(doc);
  }

  async remove(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Scenario not found');
    const res = await this.model.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Scenario not found');
    return { deleted: true };
  }
}

@ApiTags('What-if Health Simulator')
@ApiBearerAuth()
@Controller('api/v1/simulations')
export class SimulationsController {
  constructor(private readonly service: SimulationsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post()
  simulate(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createScenarioSchema)) body: CreateScenarioInput,
  ) {
    return this.service.simulate(user.id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.remove(user.id, id);
  }
}

@Module({
  imports: [
    HealthModule,
    MongooseModule.forFeature([{ name: HealthScenario.name, schema: HealthScenarioSchema }]),
  ],
  controllers: [SimulationsController],
  providers: [SimulationsService],
  exports: [SimulationsService, MongooseModule],
})
export class SimulationsModule {}
