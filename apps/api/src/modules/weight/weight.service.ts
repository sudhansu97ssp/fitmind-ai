import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type {
  BodyMeasurementDto,
  CreateBodyMeasurementInput,
  CreateWeightLogInput,
  PlateauAnalysis,
  UpdateWeightLogInput,
  WeightLogDto,
  WeightPeriodAverage,
  WeightProgressScenario,
  WeightSummaryDto,
  WeightTrendPoint,
} from '@fitmind/shared';
import { AuditService } from '../audit/audit.module';
import { HealthCalculationService } from '../health/health-calculation.service';
import {
  HealthProfile,
  HealthProfileDocument,
} from '../health/schemas/health-profile.schema';
import {
  BodyMeasurement,
  BodyMeasurementDocument,
} from './schemas/body-measurement.schema';
import { WeightLog, WeightLogDocument } from './schemas/weight-log.schema';

function formatDateLocal(date: Date, timeZone = 'Asia/Kolkata'): string {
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

function getIsoWeekKey(dateLocal: string): string {
  const d = new Date(`${dateLocal}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((d.getTime() - firstThursday.getTime()) / 86400000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toWeightDto(doc: WeightLogDocument): WeightLogDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    weightKg: doc.weightKg,
    bmiAtEntry: doc.bmiAtEntry,
    loggedAt: doc.loggedAt.toISOString(),
    dateLocal: doc.dateLocal,
    note: doc.note ?? '',
    source: doc.source,
    createdAt: doc.createdAt?.toISOString() ?? doc.loggedAt.toISOString(),
    updatedAt: doc.updatedAt?.toISOString() ?? doc.loggedAt.toISOString(),
  };
}

function toMeasurementDto(doc: BodyMeasurementDocument): BodyMeasurementDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    waistCm: doc.waistCm,
    chestCm: doc.chestCm,
    hipCm: doc.hipCm,
    armCm: doc.armCm,
    thighCm: doc.thighCm,
    neckCm: doc.neckCm,
    bodyFatPct: doc.bodyFatPct,
    note: doc.note ?? '',
    recordedAt: doc.recordedAt.toISOString(),
    dateLocal: doc.dateLocal,
    source: doc.source,
    createdAt: doc.createdAt?.toISOString() ?? doc.recordedAt.toISOString(),
  };
}

@Injectable()
export class WeightService {
  constructor(
    @InjectModel(WeightLog.name)
    private readonly weightModel: Model<WeightLogDocument>,
    @InjectModel(BodyMeasurement.name)
    private readonly measurementModel: Model<BodyMeasurementDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    private readonly calcService: HealthCalculationService,
    private readonly audit: AuditService,
  ) {}

  async listLogs(userId: string, limit = 120): Promise<WeightLogDto[]> {
    const safeLimit = Math.min(Math.max(1, limit), 365);
    const docs = await this.weightModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ loggedAt: -1 })
      .limit(safeLimit);
    return docs.map(toWeightDto);
  }

  async createLog(
    userId: string,
    input: CreateWeightLogInput,
    meta: { ipPrefix: string; correlationId: string },
  ): Promise<WeightLogDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid });
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : new Date();
    const dateLocal = formatDateLocal(loggedAt, profile?.timezone ?? 'Asia/Kolkata');
    const bmiAtEntry = profile
      ? this.calcService.calculateBmi(input.weightKg, profile.heightCm).value
      : undefined;

    const doc = await this.weightModel.create({
      userId: oid,
      weightKg: round1(input.weightKg),
      bmiAtEntry,
      loggedAt,
      dateLocal,
      note: input.note ?? '',
      source: input.source ?? 'manual',
      schemaVersion: 1,
    });

    await this.syncLatestWeightToProfile(userId);

    await this.audit.record({
      actorUserId: userId,
      action: 'weight.log_created',
      resourceType: 'WeightLog',
      resourceId: doc._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return toWeightDto(doc);
  }

  async updateLog(
    userId: string,
    id: string,
    input: UpdateWeightLogInput,
  ): Promise<WeightLogDto> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Weight log not found');
    }
    const oid = new Types.ObjectId(userId);
    const doc = await this.weightModel.findOne({ _id: id, userId: oid });
    if (!doc) throw new NotFoundException('Weight log not found');

    const profile = await this.profileModel.findOne({ userId: oid });

    if (typeof input.weightKg === 'number') {
      doc.weightKg = round1(input.weightKg);
      if (profile) {
        doc.bmiAtEntry = this.calcService.calculateBmi(
          doc.weightKg,
          profile.heightCm,
        ).value;
      }
    }
    if (input.loggedAt) {
      doc.loggedAt = new Date(input.loggedAt);
      doc.dateLocal = formatDateLocal(doc.loggedAt, profile?.timezone ?? 'Asia/Kolkata');
    }
    if (typeof input.note === 'string') {
      doc.note = input.note;
    }

    await doc.save();
    await this.syncLatestWeightToProfile(userId);
    return toWeightDto(doc);
  }

  async deleteLog(userId: string, id: string): Promise<{ deleted: true }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Weight log not found');
    }
    const res = await this.weightModel.deleteOne({
      _id: id,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Weight log not found');
    await this.syncLatestWeightToProfile(userId);
    return { deleted: true };
  }

  async getSummary(userId: string): Promise<WeightSummaryDto> {
    const oid = new Types.ObjectId(userId);
    const [profile, logsAsc] = await Promise.all([
      this.profileModel.findOne({ userId: oid }).lean(),
      this.weightModel.find({ userId: oid }).sort({ loggedAt: 1 }).lean(),
    ]);

    const targetWeightKg = profile?.targetWeightKg ?? null;

    if (logsAsc.length === 0) {
      return {
        startingWeightKg: null,
        currentWeightKg: profile?.currentWeightKg ?? null,
        targetWeightKg,
        totalChangeKg: null,
        remainingKg:
          profile?.currentWeightKg && targetWeightKg
            ? round1(profile.currentWeightKg - targetWeightKg)
            : null,
        goalCompletionPct: null,
        entriesCount: 0,
        trend: [],
        weeklyAverages: [],
        monthlyAverages: [],
        plateau: {
          status: 'insufficient_data',
          message: 'Log at least 10 days of weights across 2+ weeks to analyze trends and plateaus.',
          windowDays: 14,
        },
        scenarios: [],
        disclaimer:
          'Daily weight naturally fluctuates with water, glycogen, sodium, and digestion. Focus on 7-day rolling averages rather than single readings.',
      };
    }

    const startingWeightKg = logsAsc[0].weightKg;
    const currentWeightKg = logsAsc[logsAsc.length - 1].weightKg;
    const totalChangeKg = round1(currentWeightKg - startingWeightKg);
    const remainingKg =
      targetWeightKg !== null ? round1(currentWeightKg - targetWeightKg) : null;

    let goalCompletionPct: number | null = null;
    if (targetWeightKg !== null && Math.abs(startingWeightKg - targetWeightKg) >= 0.1) {
      const totalToMove = startingWeightKg - targetWeightKg;
      const moved = startingWeightKg - currentWeightKg;
      goalCompletionPct = Math.max(0, Math.min(100, Math.round((moved / totalToMove) * 100)));
    }

    // Build daily series (last entry per day) + 7-day rolling average
    const byDate = new Map<string, { weightKg: number; bmi?: number }>();
    for (const log of logsAsc) {
      byDate.set(log.dateLocal, { weightKg: log.weightKg, bmi: log.bmiAtEntry });
    }
    const dailyEntries = Array.from(byDate.entries()).sort(([a], [b]) => a.localeCompare(b));
    const trend: WeightTrendPoint[] = dailyEntries.map(([dateLocal, val], idx) => {
      const windowSlice = dailyEntries.slice(Math.max(0, idx - 6), idx + 1);
      const avg =
        windowSlice.reduce((sum, [, item]) => sum + item.weightKg, 0) / windowSlice.length;
      return {
        dateLocal,
        weightKg: val.weightKg,
        movingAvg7d: round1(avg),
        bmi: val.bmi,
      };
    });

    const weeklyAverages = this.computePeriodAverages(logsAsc, (d) => getIsoWeekKey(d));
    const monthlyAverages = this.computePeriodAverages(logsAsc, (d) => d.slice(0, 7));

    const plateau = this.computePlateau(trend, targetWeightKg);
    const scenarios = this.computeScenarios(currentWeightKg, targetWeightKg);

    return {
      startingWeightKg,
      currentWeightKg,
      targetWeightKg,
      totalChangeKg,
      remainingKg,
      goalCompletionPct,
      entriesCount: logsAsc.length,
      trend,
      weeklyAverages,
      monthlyAverages,
      plateau,
      scenarios,
      disclaimer:
        'Scenarios are conservative estimates with natural physiological uncertainty — not guaranteed timelines.',
    };
  }

  // Body Measurements
  async listMeasurements(userId: string): Promise<BodyMeasurementDto[]> {
    const docs = await this.measurementModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ recordedAt: -1 })
      .limit(100);
    return docs.map(toMeasurementDto);
  }

  async createMeasurement(
    userId: string,
    input: CreateBodyMeasurementInput,
  ): Promise<BodyMeasurementDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const recordedAt = input.recordedAt ? new Date(input.recordedAt) : new Date();
    const dateLocal = formatDateLocal(recordedAt, profile?.timezone ?? 'Asia/Kolkata');

    const doc = await this.measurementModel.create({
      userId: oid,
      ...input,
      recordedAt,
      dateLocal,
      note: input.note ?? '',
      source: input.source ?? 'manual',
      schemaVersion: 1,
    });
    return toMeasurementDto(doc);
  }

  async deleteMeasurement(userId: string, id: string): Promise<{ deleted: true }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Measurement record not found');
    }
    const res = await this.measurementModel.deleteOne({
      _id: id,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Measurement record not found');
    return { deleted: true };
  }

  getPhotoUploadStatus(): never {
    throw new ServiceUnavailableException({
      code: 'STORAGE_NOT_CONFIGURED',
      message:
        'Private object storage (S3/R2 or authenticated Cloudinary) is not configured yet. No progress photo was uploaded.',
    });
  }

  private async syncLatestWeightToProfile(userId: string): Promise<void> {
    const oid = new Types.ObjectId(userId);
    const latest = await this.weightModel
      .findOne({ userId: oid })
      .sort({ loggedAt: -1 })
      .lean();
    if (latest) {
      await this.profileModel.updateOne(
        { userId: oid },
        { $set: { currentWeightKg: latest.weightKg } },
      );
    }
  }

  private computePeriodAverages(
    logs: Array<{ dateLocal: string; weightKg: number }>,
    keyFn: (dateLocal: string) => string,
  ): WeightPeriodAverage[] {
    const groups = new Map<string, number[]>();
    for (const log of logs) {
      const key = keyFn(log.dateLocal);
      const list = groups.get(key) ?? [];
      list.push(log.weightKg);
      groups.set(key, list);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 12)
      .map(([period, values]) => ({
        period,
        avgWeightKg: round1(values.reduce((s, v) => s + v, 0) / values.length),
        minWeightKg: round1(Math.min(...values)),
        maxWeightKg: round1(Math.max(...values)),
        entriesCount: values.length,
      }));
  }

  private computePlateau(
    trend: WeightTrendPoint[],
    targetWeightKg: number | null,
  ): PlateauAnalysis {
    if (trend.length < 10) {
      return {
        status: 'insufficient_data',
        message: 'Log at least 10 days of weights across 2+ weeks to evaluate trend vs. plateau.',
        windowDays: 14,
      };
    }

    const recent = trend.slice(-7);
    const previous = trend.slice(-14, -7);
    if (previous.length < 3) {
      return {
        status: 'insufficient_data',
        message: 'Need a few more prior-week entries to compare rolling averages.',
        windowDays: 14,
      };
    }

    const recentAvg = round1(recent.reduce((s, p) => s + p.weightKg, 0) / recent.length);
    const prevAvg = round1(previous.reduce((s, p) => s + p.weightKg, 0) / previous.length);
    const deltaKg = round1(recentAvg - prevAvg);

    const wantsLoss = targetWeightKg !== null && targetWeightKg < recentAvg - 0.5;
    const wantsGain = targetWeightKg !== null && targetWeightKg > recentAvg + 0.5;

    if (Math.abs(deltaKg) < 0.2) {
      return {
        status: 'plateau_possible',
        recentAvgKg: recentAvg,
        previousAvgKg: prevAvg,
        deltaKg,
        windowDays: 14,
        message:
          'Your 7-day average has held within ±0.2 kg over the past 2 weeks. This is common — review consistency, protein, sleep, and steps before changing calories.',
      };
    }

    if ((wantsLoss && deltaKg > 0.2) || (wantsGain && deltaKg < -0.2)) {
      return {
        status: 'moving_away',
        recentAvgKg: recentAvg,
        previousAvgKg: prevAvg,
        deltaKg,
        windowDays: 14,
        message:
          'Your recent 7-day average shifted slightly away from your target. Check hydration, sodium, sleep, and weekly logging consistency before adjusting targets.',
      };
    }

    return {
      status: 'on_track',
      recentAvgKg: recentAvg,
      previousAvgKg: prevAvg,
      deltaKg,
      windowDays: 14,
      message: `Your 7-day rolling average moved ${deltaKg > 0 ? '+' : ''}${deltaKg} kg vs. the previous window — steady trend.`,
    };
  }

  private computeScenarios(
    currentWeightKg: number,
    targetWeightKg: number | null,
  ): WeightProgressScenario[] {
    if (targetWeightKg === null) return [];
    const diff = targetWeightKg - currentWeightKg;
    if (Math.abs(diff) < 0.5) return [];

    const sign = diff > 0 ? 1 : -1;
    const absDiff = Math.abs(diff);

    const paces =
      sign < 0
        ? [
            { label: 'Gentle pace', rate: 0.25, note: 'Lowest fatigue & easiest adherence' },
            { label: 'Steady pace', rate: 0.4, note: 'Balanced, sustainable average' },
            { label: 'Active pace', rate: 0.55, note: 'Upper conservative range (high consistency)' },
          ]
        : [
            { label: 'Lean pace', rate: 0.15, note: 'Minimizes excess fat gain' },
            { label: 'Steady pace', rate: 0.25, note: 'Balanced healthy gain' },
          ];

    return paces.map((p) => {
      const weeks = Math.max(1, Math.ceil(absDiff / p.rate));
      const eta = new Date(Date.now() + weeks * 7 * 86400000);
      return {
        label: p.label,
        weeklyChangeKg: round1(sign * p.rate),
        estimatedWeeks: weeks,
        estimatedDateIso: eta.toISOString(),
        rangeNote: `${p.note} (±20–30% real-world variance)`,
      };
    });
  }
}
