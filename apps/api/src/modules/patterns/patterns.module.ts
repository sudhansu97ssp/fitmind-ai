import { Controller, Get, Inject, Injectable, Post, Module } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import type { HealthPatternInsightDto } from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { User, UserDocument } from '../users/schemas/user.schema';

@Schema({ collection: 'health_pattern_insights', timestamps: true })
export class HealthPatternInsight {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) patternKey: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) metricA: string;
  @Prop({ required: true }) metricB: string;
  @Prop({ type: Number, default: null }) correlationR: number | null;
  @Prop({ type: String, required: true }) strength: HealthPatternInsightDto['strength'];
  @Prop({ type: String, required: true }) direction: HealthPatternInsightDto['direction'];
  @Prop({ required: true }) sampleSizeDays: number;
  @Prop({ required: true }) observationDays: number;
  @Prop({ type: String, required: true }) confidence: HealthPatternInsightDto['confidence'];
  @Prop({ required: true }) deterministicFinding: string;
  @Prop({ type: String, default: undefined }) aiExplanation?: string;
  @Prop({ required: true }) limitations: string;
  @Prop({ required: true }) computedAt: Date;
}

export type HealthPatternInsightDocument = HydratedDocument<HealthPatternInsight>;
export const HealthPatternInsightSchema = SchemaFactory.createForClass(HealthPatternInsight);
HealthPatternInsightSchema.index({ userId: 1, patternKey: 1 }, { unique: true });

function pearsonR(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 5 || n !== ys.length) return null;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i += 1) {
    const a = xs[i] - meanX;
    const b = ys[i] - meanY;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) return null;
  return Math.round((num / denom) * 100) / 100;
}

function toDto(d: HealthPatternInsightDocument): HealthPatternInsightDto {
  return {
    id: d._id.toString(),
    patternKey: d.patternKey,
    title: d.title,
    metricA: d.metricA,
    metricB: d.metricB,
    correlationR: d.correlationR,
    strength: d.strength,
    direction: d.direction,
    sampleSizeDays: d.sampleSizeDays,
    observationDays: d.observationDays,
    confidence: d.confidence,
    deterministicFinding: d.deterministicFinding,
    aiExplanation: d.aiExplanation,
    limitations: d.limitations,
    computedAt: d.computedAt.toISOString(),
  };
}

const CORRELATION_LIMITATION =
  'Correlation does NOT imply causation. Results depend on logging consistency and exclude unmeasured factors like stress, illness, or hormonal shifts.';

@Injectable()
export class PatternsService {
  constructor(
    @InjectModel(HealthPatternInsight.name)
    private readonly model: Model<HealthPatternInsightDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async list(userId: string): Promise<HealthPatternInsightDto[]> {
    const docs = await this.model
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ sampleSizeDays: -1 });
    return docs.map(toDto);
  }

  async detect(userId: string): Promise<HealthPatternInsightDto[]> {
    const oid = new Types.ObjectId(userId);
    const observationDays = 60;
    const startDate = new Date(Date.now() - observationDays * 86400000).toISOString().slice(0, 10);

    const [weights, foods, waters, sleeps, activities, journals, user] = await Promise.all([
      this.connection.collection('weight_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('food_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('water_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('activity_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('health_journals').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.userModel.findById(oid).select('consents').lean(),
    ]);

    const toMap = (rows: Array<Record<string, unknown>>, val: (r: Record<string, unknown>) => number, sum = true) => {
      const m = new Map<string, number>();
      for (const r of rows) {
        const k = String(r.dateLocal);
        m.set(k, sum ? (m.get(k) ?? 0) + val(r) : val(r));
      }
      return m;
    };

    const mWeight = toMap(weights, (r) => Number(r.weightKg), false);
    const mCal = toMap(foods, (r) => Number(r.calories) * Number(r.servings ?? 1));
    const mPro = toMap(foods, (r) => Number(r.proteinG) * Number(r.servings ?? 1));
    const mWater = toMap(waters, (r) => Number(r.amountMl));
    const mSleep = toMap(sleeps, (r) => Number(r.durationMin) / 60);
    const mSteps = toMap(activities, (r) => Number(r.steps));
    const mEnergy = toMap(journals, (r) => Number(r.energy), false);

    const pairs = [
      { key: 'protein_vs_weight', title: 'Protein Intake vs. Weight', aName: 'Protein (g)', bName: 'Weight (kg)', a: mPro, b: mWeight },
      { key: 'calories_vs_weight', title: 'Calories vs. Weight', aName: 'Calories (kcal)', bName: 'Weight (kg)', a: mCal, b: mWeight },
      { key: 'hydration_vs_energy', title: 'Hydration vs. Reported Energy', aName: 'Water (ml)', bName: 'Energy (1–5)', a: mWater, b: mEnergy },
      { key: 'sleep_vs_steps', title: 'Sleep Duration vs. Daily Steps', aName: 'Sleep (hrs)', bName: 'Steps', a: mSleep, b: mSteps },
      { key: 'sleep_vs_energy', title: 'Sleep Duration vs. Reported Energy', aName: 'Sleep (hrs)', bName: 'Energy (1–5)', a: mSleep, b: mEnergy },
    ];

    for (const p of pairs) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [d, av] of p.a.entries()) {
        if (p.b.has(d)) {
          xs.push(av);
          ys.push(p.b.get(d)!);
        }
      }

      const r = pearsonR(xs, ys);
      let strength: HealthPatternInsightDto['strength'] = 'insufficient_data';
      let direction: HealthPatternInsightDto['direction'] = 'none';
      let confidence: HealthPatternInsightDto['confidence'] = 'low';
      let finding = `Need at least 5 overlapping days of both ${p.aName} and ${p.bName} (currently ${xs.length} paired day(s)).`;

      if (r !== null) {
        const abs = Math.abs(r);
        strength = abs >= 0.6 ? 'strong' : abs >= 0.35 ? 'moderate' : 'weak';
        direction = abs < 0.15 ? 'neutral' : r > 0 ? 'positive' : 'negative';
        confidence = xs.length >= 20 ? 'high' : xs.length >= 10 ? 'moderate' : 'low';
        finding = `Across ${xs.length} paired day(s), Pearson r = ${r} (${strength} ${direction} association between ${p.aName} and ${p.bName}).`;
      }

      let aiExplanation: string | undefined;
      if (r !== null && xs.length >= 5 && user?.consents?.aiProcessing && this.aiProvider.isConfigured()) {
        try {
          const aiRes = await this.aiProvider.generateStructured({
            userId,
            feature: 'pattern_explanation',
            promptVersion: 'pattern.v1',
            systemInstruction:
              'Explain this statistical correlation neutrally in 1-2 sentences JSON { "explanation": string }. NEVER claim causation.',
            userPrompt: finding,
            schema: z.object({ explanation: z.string().min(10).max(400) }),
            tier: 'fast',
            temperature: 0.25,
          });
          aiExplanation = aiRes.data.explanation;
        } catch {
          // optional narrative
        }
      }

      await this.model.updateOne(
        { userId: oid, patternKey: p.key },
        {
          $set: {
            title: p.title,
            metricA: p.aName,
            metricB: p.bName,
            correlationR: r,
            strength,
            direction,
            sampleSizeDays: xs.length,
            observationDays,
            confidence,
            deterministicFinding: finding,
            aiExplanation,
            limitations: CORRELATION_LIMITATION,
            computedAt: new Date(),
          },
        },
        { upsert: true },
      );
    }

    return this.list(userId);
  }
}

@ApiTags('Health Pattern Detection')
@ApiBearerAuth()
@Controller('api/v1/patterns')
export class PatternsController {
  constructor(private readonly service: PatternsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('detect')
  @ApiOperation({ summary: 'Run statistical Pearson correlation detection across existing health logs' })
  detect(@CurrentUser() user: AuthenticatedUser) {
    return this.service.detect(user.id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: HealthPatternInsight.name, schema: HealthPatternInsightSchema },
    ]),
  ],
  controllers: [PatternsController],
  providers: [PatternsService],
  exports: [PatternsService, MongooseModule],
})
export class PatternsModule {}
