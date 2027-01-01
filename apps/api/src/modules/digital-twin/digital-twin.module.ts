import {
  Controller,
  Get,
  Inject,
  Injectable,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import { z } from 'zod';
import {
  HEALTH_CALC_VERSION,
  type DigitalTwinSnapshotDto,
  type TwinMetricSummary,
  type TwinPeriod,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import { HealthProfile, HealthProfileDocument } from '../health/schemas/health-profile.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

@Schema({ collection: 'digital_twin_snapshots', timestamps: true })
export class DigitalTwinSnapshot {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true }) period: TwinPeriod;
  @Prop({ required: true }) startDate: string;
  @Prop({ required: true }) endDate: string;
  @Prop({ required: true }) calculationVersion: string;
  @Prop({ type: String, required: true }) dataQuality: 'high' | 'moderate' | 'limited' | 'insufficient';
  @Prop({ required: true }) overallCoveragePct: number;
  @Prop({ type: SchemaTypes.Mixed, required: true }) metrics: DigitalTwinSnapshotDto['metrics'];
  @Prop({ type: SchemaTypes.Mixed, required: true }) goalProgress: DigitalTwinSnapshotDto['goalProgress'];
  @Prop({ type: [String], default: [] }) highlights: string[];
  @Prop({ type: [String], default: [] }) dataGaps: string[];
  @Prop({ type: String, default: undefined }) aiSummary?: string;
  @Prop({ type: String, default: undefined }) modelVersion?: string;
  @Prop({ type: [String], default: [] }) sourceCollections: string[];
  @Prop({ required: true }) generatedAt: Date;
  @Prop({ default: 1 }) schemaVersion: number;
}

export type DigitalTwinSnapshotDocument = HydratedDocument<DigitalTwinSnapshot>;
export const DigitalTwinSnapshotSchema = SchemaFactory.createForClass(DigitalTwinSnapshot);
DigitalTwinSnapshotSchema.index({ userId: 1, period: 1, generatedAt: -1 });

const PERIOD_DAYS: Record<TwinPeriod, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '365d': 365,
};

function fmtLocal(date: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function summarize(
  currMap: Map<string, number>,
  prevMap: Map<string, number>,
  totalDays: number,
): TwinMetricSummary {
  const vals = Array.from(currMap.values());
  const prevVals = Array.from(prevMap.values());
  if (vals.length === 0) {
    return { average: null, min: null, max: null, deltaFromPrevious: null, daysLogged: 0, coveragePct: 0 };
  }
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
  const prevAvg = prevVals.length > 0 ? prevVals.reduce((s, v) => s + v, 0) / prevVals.length : null;
  return {
    average: round1(avg),
    min: round1(Math.min(...vals)),
    max: round1(Math.max(...vals)),
    deltaFromPrevious: prevAvg !== null ? round1(avg - prevAvg) : null,
    daysLogged: vals.length,
    coveragePct: Math.min(100, Math.round((vals.length / totalDays) * 100)),
  };
}

function toDto(d: DigitalTwinSnapshotDocument): DigitalTwinSnapshotDto {
  return {
    id: d._id.toString(),
    period: d.period,
    startDate: d.startDate,
    endDate: d.endDate,
    calculationVersion: d.calculationVersion,
    dataQuality: d.dataQuality,
    overallCoveragePct: d.overallCoveragePct,
    metrics: d.metrics,
    goalProgress: d.goalProgress,
    highlights: d.highlights,
    dataGaps: d.dataGaps,
    aiSummary: d.aiSummary,
    modelVersion: d.modelVersion,
    sourceCollections: d.sourceCollections,
    generatedAt: d.generatedAt.toISOString(),
  };
}

@Injectable()
export class DigitalTwinService {
  constructor(
    @InjectModel(DigitalTwinSnapshot.name)
    private readonly snapModel: Model<DigitalTwinSnapshotDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly calcService: HealthCalculationService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async computeSnapshot(
    userId: string,
    periodInput: string = '30d',
    withAi = false,
  ): Promise<DigitalTwinSnapshotDto> {
    const period: TwinPeriod = (['7d', '30d', '90d', '365d'] as const).includes(periodInput as TwinPeriod)
      ? (periodInput as TwinPeriod)
      : '30d';
    const days = PERIOD_DAYS[period];
    const oid = new Types.ObjectId(userId);
    const [profile, user] = await Promise.all([
      this.profileModel.findOne({ userId: oid }).lean(),
      this.userModel.findById(oid).select('consents').lean(),
    ]);

    const tz = profile?.timezone ?? 'Asia/Kolkata';
    const now = new Date();
    const endDate = fmtLocal(now, tz);
    const startDate = fmtLocal(new Date(now.getTime() - (days - 1) * 86400000), tz);
    const prevStart = fmtLocal(new Date(now.getTime() - (days * 2 - 1) * 86400000), tz);

    const [weights, foods, waters, activities, sleeps, workouts, habitLogs, journals] =
      await Promise.all([
        this.connection.collection('weight_logs').find({ userId: oid, dateLocal: { $gte: prevStart } }).toArray(),
        this.connection.collection('food_logs').find({ userId: oid, dateLocal: { $gte: prevStart } }).toArray(),
        this.connection.collection('water_logs').find({ userId: oid, dateLocal: { $gte: prevStart } }).toArray(),
        this.connection.collection('activity_logs').find({ userId: oid, dateLocal: { $gte: prevStart } }).toArray(),
        this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: prevStart } }).toArray(),
        this.connection.collection('workouts').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
        this.connection.collection('habit_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
        this.connection.collection('health_journals').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      ]);

    const bucket = (
      rows: Array<Record<string, unknown>>,
      valFn: (r: Record<string, unknown>) => number,
      mode: 'sum' | 'last',
    ) => {
      const curr = new Map<string, number>();
      const prev = new Map<string, number>();
      for (const r of rows) {
        const d = String(r.dateLocal);
        const target = d >= startDate ? curr : prev;
        const v = valFn(r);
        target.set(d, mode === 'sum' ? (target.get(d) ?? 0) + v : v);
      }
      return { curr, prev };
    };

    const wt = bucket(weights, (r) => Number(r.weightKg), 'last');
    const cal = bucket(foods, (r) => Number(r.calories) * Number(r.servings ?? 1), 'sum');
    const pro = bucket(foods, (r) => Number(r.proteinG) * Number(r.servings ?? 1), 'sum');
    const wat = bucket(waters, (r) => Number(r.amountMl), 'sum');
    const stp = bucket(activities, (r) => Number(r.steps), 'sum');
    const slp = bucket(sleeps, (r) => Number(r.durationMin) / 60, 'sum');

    const metrics: DigitalTwinSnapshotDto['metrics'] = {
      weightKg: summarize(wt.curr, wt.prev, days),
      caloriesKcal: summarize(cal.curr, cal.prev, days),
      proteinG: summarize(pro.curr, pro.prev, days),
      waterMl: summarize(wat.curr, wat.prev, days),
      steps: summarize(stp.curr, stp.prev, days),
      sleepHours: summarize(slp.curr, slp.prev, days),
      workoutsCompleted: workouts.filter((w) => w.status === 'completed').length,
      habitsCompleted: habitLogs.length,
      moodAvg: journals.length
        ? round1(journals.reduce((s, j) => s + Number(j.mood), 0) / journals.length)
        : null,
    };

    const coverages = [
      metrics.weightKg.coveragePct,
      metrics.caloriesKcal.coveragePct,
      metrics.waterMl.coveragePct,
      metrics.steps.coveragePct,
      metrics.sleepHours.coveragePct,
    ];
    const overallCoveragePct = Math.round(coverages.reduce((s, c) => s + c, 0) / coverages.length);
    const dataQuality: DigitalTwinSnapshotDto['dataQuality'] =
      overallCoveragePct >= 75
        ? 'high'
        : overallCoveragePct >= 45
          ? 'moderate'
          : overallCoveragePct >= 15
            ? 'limited'
            : 'insufficient';

    const calc = profile
      ? this.calcService.calculate({
          dateOfBirth: profile.dateOfBirth,
          biologicalSex: profile.biologicalSex,
          heightCm: profile.heightCm,
          currentWeightKg: profile.currentWeightKg,
          targetWeightKg: profile.targetWeightKg,
          activityLevel: profile.activityLevel,
          goals: profile.goals,
          pregnancyOrNursing: profile.pregnancyOrNursing,
          healthConsiderations: profile.healthConsiderations,
        })
      : null;

    const firstWeight = weights.filter((w) => String(w.dateLocal) >= startDate)[0];
    const latestWeight = weights.filter((w) => String(w.dateLocal) >= startDate).slice(-1)[0];
    let completionPct: number | null = null;
    if (profile && firstWeight && latestWeight && Math.abs(Number(firstWeight.weightKg) - profile.targetWeightKg) >= 0.1) {
      const moved = Number(firstWeight.weightKg) - Number(latestWeight.weightKg);
      const total = Number(firstWeight.weightKg) - profile.targetWeightKg;
      completionPct = Math.max(0, Math.min(100, Math.round((moved / total) * 100)));
    }

    const goalProgress: DigitalTwinSnapshotDto['goalProgress'] = {
      currentWeightKg: profile?.currentWeightKg ?? null,
      targetWeightKg: profile?.targetWeightKg ?? null,
      completionPct,
      bmi: calc?.bmi.value ?? null,
      targetCaloriesKcal: calc?.calories.targetKcal ?? null,
      targetProteinG: calc?.macros.proteinG ?? null,
    };

    const highlights: string[] = [];
    const dataGaps: string[] = [];
    if (metrics.weightKg.deltaFromPrevious !== null && Math.abs(metrics.weightKg.deltaFromPrevious) >= 0.2) {
      highlights.push(`Weight average shifted ${metrics.weightKg.deltaFromPrevious > 0 ? '+' : ''}${metrics.weightKg.deltaFromPrevious} kg vs prior ${period} window.`);
    }
    if (metrics.proteinG.average !== null && goalProgress.targetProteinG) {
      const pct = Math.round((metrics.proteinG.average / goalProgress.targetProteinG) * 100);
      highlights.push(`Protein intake averages ${metrics.proteinG.average} g/logged day (${pct}% of ${goalProgress.targetProteinG} g target).`);
    }
    if (metrics.workoutsCompleted > 0) {
      highlights.push(`Completed ${metrics.workoutsCompleted} workout(s) in the last ${days} days.`);
    }
    if (metrics.weightKg.daysLogged === 0) dataGaps.push('No weight entries in this period.');
    if (metrics.caloriesKcal.daysLogged === 0) dataGaps.push('No food entries logged in this period.');
    if (metrics.waterMl.daysLogged === 0) dataGaps.push('No water logs in this period.');
    if (metrics.sleepHours.daysLogged === 0) dataGaps.push('No sleep logs in this period.');
    if (metrics.steps.daysLogged === 0) dataGaps.push('No activity/step logs in this period.');

    let aiSummary: string | undefined;
    let modelVersion: string | undefined;

    if (withAi && user?.consents?.aiProcessing && this.aiProvider.isConfigured()) {
      try {
        const res = await this.aiProvider.generateStructured({
          userId,
          feature: 'digital_twin_summary',
          promptVersion: 'twin-summary.v1',
          systemInstruction:
            'Summarize this deterministic Digital Twin health snapshot warmly and concisely in JSON { "summary": string }. NEVER invent missing metrics, NEVER treat missing days as zero, and NEVER diagnose medical conditions.',
          userPrompt: JSON.stringify({ period, dataQuality, overallCoveragePct, metrics, goalProgress, highlights, dataGaps }),
          schema: z.object({ summary: z.string().min(10).max(900) }),
          tier: 'fast',
          temperature: 0.3,
        });
        aiSummary = res.data.summary;
        modelVersion = res.model;
      } catch {
        // Keep deterministic snapshot valid even if AI summary fails
      }
    }

    const doc = await this.snapModel.create({
      userId: oid,
      period,
      startDate,
      endDate,
      calculationVersion: HEALTH_CALC_VERSION,
      dataQuality,
      overallCoveragePct,
      metrics,
      goalProgress,
      highlights,
      dataGaps,
      aiSummary,
      modelVersion,
      sourceCollections: [
        'health_profiles',
        'weight_logs',
        'food_logs',
        'water_logs',
        'activity_logs',
        'workouts',
        'sleep_logs',
        'habit_logs',
        'health_journals',
      ],
      generatedAt: now,
      schemaVersion: 1,
    });

    return toDto(doc);
  }

  async getHistory(userId: string): Promise<DigitalTwinSnapshotDto[]> {
    const docs = await this.snapModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ generatedAt: -1 })
      .limit(12);
    return docs.map(toDto);
  }
}

@ApiTags('Digital Twin')
@ApiBearerAuth()
@Controller('api/v1/digital-twin')
export class DigitalTwinController {
  constructor(private readonly service: DigitalTwinService) {}

  @Get()
  @ApiOperation({ summary: 'Compute live longitudinal Digital Twin snapshot (missing days never treated as zero)' })
  getTwin(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period?: string,
    @Query('ai') ai?: string,
  ) {
    return this.service.computeSnapshot(user.id, period, ai === 'true');
  }

  @Post('snapshot')
  @ApiOperation({ summary: 'Persist a Digital Twin snapshot (optionally with Gemini explanation)' })
  saveSnapshot(
    @CurrentUser() user: AuthenticatedUser,
    @Query('period') period?: string,
    @Query('ai') ai?: string,
  ) {
    return this.service.computeSnapshot(user.id, period, ai !== 'false');
  }

  @Get('history')
  @ApiOperation({ summary: 'List historical Digital Twin snapshots' })
  history(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getHistory(user.id);
  }
}

@Module({
  imports: [
    HealthModule,
    MongooseModule.forFeature([
      { name: DigitalTwinSnapshot.name, schema: DigitalTwinSnapshotSchema },
    ]),
  ],
  controllers: [DigitalTwinController],
  providers: [DigitalTwinService],
  exports: [DigitalTwinService, MongooseModule],
})
export class DigitalTwinModule {}
