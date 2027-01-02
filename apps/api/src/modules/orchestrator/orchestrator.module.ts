import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createHash } from 'crypto';
import { type Connection, HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  orchestratorAiResponseSchema,
  recommendationFeedbackSchema,
  recommendationItemToggleSchema,
  type DailyRecommendationDto,
  type DailyRecommendationItemDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import { HealthProfile, HealthProfileDocument } from '../health/schemas/health-profile.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { WaterModule, WaterService } from '../water/water.module';
import { WeightModule } from '../weight/weight.module';
import { WeightService } from '../weight/weight.service';
import { AiCoreModule, PromptRegistryService } from '../ai-core/ai-core.module';

@Schema({ collection: 'ai_recommendations', timestamps: true })
export class AiRecommendation {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  dateLocal: string;

  @Prop({ type: String, enum: ['active', 'completed', 'dismissed'], default: 'active' })
  status: 'active' | 'completed' | 'dismissed';

  @Prop({ required: true })
  summary: string;

  @Prop({ type: SchemaTypes.Mixed, default: [] })
  items: DailyRecommendationItemDto[];

  @Prop({ default: '' })
  hydrationObservation: string;

  @Prop({ type: [String], default: [] })
  recoverySuggestions: string[];

  @Prop({ type: [String], default: [] })
  habitImprovements: string[];

  @Prop({ type: [String], default: [] })
  mealRecommendations: string[];

  @Prop({ type: [String], default: [] })
  reminderSuggestions: string[];

  @Prop({ type: [String], default: [] })
  safetyWarnings: string[];

  @Prop({ type: [String], default: [] })
  dataGaps: string[];

  @Prop({ type: String, enum: ['up', 'down'], default: null })
  feedback: 'up' | 'down' | null;

  @Prop({ required: true })
  modelVersion: string;

  @Prop({ required: true })
  promptVersion: string;

  @Prop({ required: true })
  inputFingerprint: string;

  @Prop({ required: true, default: () => new Date() })
  generatedAt: Date;
}

export type AiRecommendationDocument = HydratedDocument<AiRecommendation>;
export const AiRecommendationSchema = SchemaFactory.createForClass(AiRecommendation);
AiRecommendationSchema.index({ userId: 1, dateLocal: -1, generatedAt: -1 });

function localDate(date: Date, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function toDto(d: AiRecommendationDocument, fromCache: boolean): DailyRecommendationDto {
  return {
    id: d._id.toString(),
    dateLocal: d.dateLocal,
    status: d.status,
    summary: d.summary,
    items: d.items ?? [],
    hydrationObservation: d.hydrationObservation,
    recoverySuggestions: d.recoverySuggestions ?? [],
    habitImprovements: d.habitImprovements ?? [],
    mealRecommendations: d.mealRecommendations ?? [],
    reminderSuggestions: d.reminderSuggestions ?? [],
    safetyWarnings: d.safetyWarnings ?? [],
    dataGaps: d.dataGaps ?? [],
    feedback: d.feedback ?? null,
    modelVersion: d.modelVersion,
    promptVersion: d.promptVersion,
    generatedAt: d.generatedAt.toISOString(),
    fromCache,
  };
}

@Injectable()
export class DailyHealthOrchestratorService {
  constructor(
    @InjectModel(AiRecommendation.name)
    private readonly recModel: Model<AiRecommendationDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly calcService: HealthCalculationService,
    private readonly weightService: WeightService,
    private readonly foodService: FoodService,
    private readonly waterService: WaterService,
    private readonly promptRegistry: PromptRegistryService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  // Never regenerates on page load — returns cached daily plan or null
  async getDailyPlan(
    userId: string,
    dateParam?: string,
  ): Promise<DailyRecommendationDto | null> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const dateLocal =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : localDate(new Date(), profile?.timezone ?? 'Asia/Kolkata');

    const cached = await this.recModel
      .findOne({ userId: oid, dateLocal })
      .sort({ generatedAt: -1 });

    return cached ? toDto(cached, true) : null;
  }

  async generateOrRefreshDailyPlan(userId: string): Promise<DailyRecommendationDto> {
    const oid = new Types.ObjectId(userId);
    const [user, profile] = await Promise.all([
      this.userModel.findById(oid).select('consents').lean(),
      this.profileModel.findOne({ userId: oid }).lean(),
    ]);

    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to run the AI Daily Health Orchestrator.',
      });
    }
    if (!profile) {
      throw new BadRequestException({
        code: 'PROFILE_REQUIRED',
        message: 'Please complete your Health Profile before generating your Daily Plan.',
      });
    }

    const dateLocal = localDate(new Date(), profile.timezone ?? 'Asia/Kolkata');

    // Deterministic cross-module data fetch & gap detection (all live collections!)
    const start7d = localDate(new Date(Date.now() - 6 * 86400000), profile.timezone ?? 'Asia/Kolkata');
    const [
      weightSummary,
      foodDaily,
      waterSummary,
      activities,
      workouts,
      sleeps,
      habitLogsToday,
      totalHabits,
      latestRecovery,
      latestMetricsCount,
    ] = await Promise.all([
      this.weightService.getSummary(userId),
      this.foodService.getDailyLogs(userId, dateLocal),
      this.waterService.getSummary(userId, dateLocal),
      this.connection.collection('activity_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('workouts').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('habit_logs').countDocuments({ userId: oid, dateLocal }),
      this.connection.collection('habits').countDocuments({ userId: oid }),
      this.connection.collection('recovery_assessments').find({ userId: oid }).sort({ generatedAt: -1 }).limit(1).toArray(),
      this.connection.collection('health_observations').countDocuments({ userId: oid }),
    ]);

    const calc = this.calcService.calculate({
      dateOfBirth: profile.dateOfBirth,
      biologicalSex: profile.biologicalSex,
      heightCm: profile.heightCm,
      currentWeightKg: weightSummary.currentWeightKg ?? profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goals: profile.goals,
      pregnancyOrNursing: profile.pregnancyOrNursing,
      healthConsiderations: profile.healthConsiderations,
    });

    const todaySteps = activities
      .filter((a) => String(a.dateLocal) === dateLocal)
      .reduce((s, a) => s + Number(a.steps ?? 0), 0);
    const avgSleepHours7d = sleeps.length
      ? Math.round((sleeps.reduce((s, sl) => s + Number(sl.durationMin ?? 0), 0) / sleeps.length / 60) * 10) / 10
      : null;
    const completedWorkouts7d = workouts.filter((w) => w.status === 'completed').length;

    const dataGaps: string[] = [];
    if (weightSummary.entriesCount === 0) dataGaps.push('No weight logs recorded yet.');
    if (foodDaily.logs.length === 0) dataGaps.push('No food entries logged today.');
    if (waterSummary.consumedMl === 0) dataGaps.push('No water logged today.');
    if (activities.length === 0) dataGaps.push('No steps or activity logged in the past 7 days.');
    if (sleeps.length === 0) dataGaps.push('No sleep logs recorded in the past 7 days.');
    if (workouts.length === 0) dataGaps.push('No workouts recorded in the past 7 days.');

    const payloadSnapshot = {
      dateLocal,
      goal: calc.inputs.primaryGoal,
      diet: profile.dietaryPreference,
      cuisines: profile.preferredCuisines,
      allergies: profile.foodAllergies,
      caloriesTarget: calc.calories.targetKcal,
      proteinTargetG: calc.macros.proteinG,
      todayCalories: foodDaily.totals.calories,
      todayProteinG: foodDaily.totals.proteinG,
      todayWaterMl: waterSummary.consumedMl,
      waterTargetMl: waterSummary.dailyTargetMl,
      todaySteps: activities.some((a) => String(a.dateLocal) === dateLocal) ? todaySteps : null,
      avgSleepHours7d,
      completedWorkouts7d,
      habitsCompletedToday: totalHabits > 0 ? `${habitLogsToday}/${totalHabits}` : null,
      recoveryBalance: latestRecovery[0]?.trainingBalanceLabel ?? null,
      trackedHealthMetricsCount: latestMetricsCount,
      weightKg: weightSummary.currentWeightKg,
      targetWeightKg: weightSummary.targetWeightKg,
      plateauStatus: weightSummary.plateau.status,
      safetyFlags: calc.safetyFlags.map((f) => f.message),
      dataGaps,
    };

    const fingerprint = createHash('sha256')
      .update(JSON.stringify(payloadSnapshot))
      .digest('hex')
      .slice(0, 24);

    // If identical data already has a plan today, return cached without wasting tokens!
    const existingSame = await this.recModel.findOne({
      userId: oid,
      dateLocal,
      inputFingerprint: fingerprint,
    });
    if (existingSame) {
      return toDto(existingSame, true);
    }

    const prompt = this.promptRegistry.getSystemInstruction('orchestrator.daily');
    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'daily_orchestrator',
      promptVersion: prompt.version,
      systemInstruction: prompt.systemInstruction,
      userPrompt: `Build today's realistic, encouraging Daily Health Action Plan using this anonymized data:
${JSON.stringify(payloadSnapshot)}

Return JSON keys:
- dailySummary: string
- nutritionRecommendations: [{ id, category: "nutrition"|"meal", title, action, priority: "high"|"medium"|"low" }] (1–4 items)
- activityRecommendations: [{ id, category: "activity", title, action, priority }] (1–3 items)
- hydrationObservation: string
- recoverySuggestions: string[]
- habitImprovements: string[]
- mealRecommendations: string[]
- reminderSuggestions: string[]
- safetyWarnings: string[]`,
      schema: orchestratorAiResponseSchema,
      tier: 'fast',
      temperature: 0.35,
    });

    const items: DailyRecommendationItemDto[] = [
      ...aiRes.data.nutritionRecommendations,
      ...aiRes.data.activityRecommendations,
    ].map((item, idx) => ({
      ...item,
      id: item.id || `rec-${idx + 1}`,
      priority: item.priority ?? 'medium',
      completed: false,
    }));

    const deterministicWarnings = calc.safetyFlags.map((f) => f.message);
    const mergedWarnings = Array.from(
      new Set([...deterministicWarnings, ...(aiRes.data.safetyWarnings ?? [])]),
    );

    const doc = await this.recModel.create({
      userId: oid,
      dateLocal,
      status: 'active',
      summary: aiRes.data.dailySummary,
      items,
      hydrationObservation: aiRes.data.hydrationObservation,
      recoverySuggestions: aiRes.data.recoverySuggestions ?? [],
      habitImprovements: aiRes.data.habitImprovements ?? [],
      mealRecommendations: aiRes.data.mealRecommendations ?? [],
      reminderSuggestions: aiRes.data.reminderSuggestions ?? [],
      safetyWarnings: mergedWarnings,
      dataGaps,
      modelVersion: aiRes.model,
      promptVersion: aiRes.promptVersion,
      inputFingerprint: fingerprint,
      generatedAt: new Date(),
    });

    return toDto(doc, false);
  }

  async toggleItem(userId: string, recId: string, itemId: string, completed: boolean) {
    if (!Types.ObjectId.isValid(recId)) throw new NotFoundException('Recommendation not found');
    const doc = await this.recModel.findOne({ _id: recId, userId: new Types.ObjectId(userId) });
    if (!doc) throw new NotFoundException('Recommendation not found');

    doc.items = doc.items.map((item) =>
      item.id === itemId ? { ...item, completed } : item,
    );
    if (doc.items.length > 0 && doc.items.every((i) => i.completed)) {
      doc.status = 'completed';
    } else if (doc.status === 'completed') {
      doc.status = 'active';
    }
    doc.markModified('items');
    await doc.save();
    return toDto(doc, true);
  }

  async dismiss(userId: string, recId: string) {
    if (!Types.ObjectId.isValid(recId)) throw new NotFoundException('Recommendation not found');
    const doc = await this.recModel.findOneAndUpdate(
      { _id: recId, userId: new Types.ObjectId(userId) },
      { $set: { status: 'dismissed' } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Recommendation not found');
    return toDto(doc, true);
  }

  async submitFeedback(userId: string, recId: string, feedback: 'up' | 'down' | null) {
    if (!Types.ObjectId.isValid(recId)) throw new NotFoundException('Recommendation not found');
    const doc = await this.recModel.findOneAndUpdate(
      { _id: recId, userId: new Types.ObjectId(userId) },
      { $set: { feedback } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Recommendation not found');
    return toDto(doc, true);
  }

  async listHistory(userId: string): Promise<DailyRecommendationDto[]> {
    const docs = await this.recModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ generatedAt: -1 })
      .limit(14);
    return docs.map((d) => toDto(d, true));
  }
}

@ApiTags('AI Daily Health Orchestrator')
@ApiBearerAuth()
@Controller('api/v1/orchestrator')
export class OrchestratorController {
  constructor(private readonly service: DailyHealthOrchestratorService) {}

  @Get('daily')
  @ApiOperation({ summary: 'Get cached daily action plan (does not regenerate on load)' })
  daily(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.service.getDailyPlan(user.id, date);
  }

  @Post('daily/refresh')
  @ApiOperation({ summary: 'Generate or refresh today’s Daily Health Plan (cached by data fingerprint)' })
  refresh(@CurrentUser() user: AuthenticatedUser) {
    return this.service.generateOrRefreshDailyPlan(user.id);
  }

  @Patch('recommendations/:id/items/:itemId')
  @ApiOperation({ summary: 'Mark a daily action item complete or incomplete' })
  toggleItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body(new ZodValidationPipe(recommendationItemToggleSchema))
    body: { completed: boolean },
  ) {
    return this.service.toggleItem(user.id, id, itemId, body.completed);
  }

  @Post('recommendations/:id/dismiss')
  @ApiOperation({ summary: 'Dismiss a daily recommendation plan' })
  dismiss(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.dismiss(user.id, id);
  }

  @Post('recommendations/:id/feedback')
  @ApiOperation({ summary: 'Submit feedback on daily recommendation plan' })
  feedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(recommendationFeedbackSchema))
    body: { feedback: 'up' | 'down' | null },
  ) {
    return this.service.submitFeedback(user.id, id, body.feedback);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent recommendation history' })
  history(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listHistory(user.id);
  }
}

@Module({
  imports: [
    HealthModule,
    WeightModule,
    FoodModule,
    WaterModule,
    AiCoreModule,
    MongooseModule.forFeature([
      { name: AiRecommendation.name, schema: AiRecommendationSchema },
    ]),
  ],
  controllers: [OrchestratorController],
  providers: [DailyHealthOrchestratorService],
  exports: [DailyHealthOrchestratorService, MongooseModule],
})
export class OrchestratorModule {}
