import { Controller, Get, Injectable, Query, Res, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { type Connection, Types } from 'mongoose';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { buildSimplePdfReport } from './simple-pdf.util';

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatLocalDate(date: Date, timeZone = 'Asia/Kolkata'): string {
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

@Injectable()
export class ReportsService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  private async getUserTimezone(oid: Types.ObjectId): Promise<string> {
    const profile = await this.connection
      .collection('health_profiles')
      .findOne({ userId: oid }, { projection: { timezone: 1 } });
    return typeof profile?.timezone === 'string' && profile.timezone
      ? profile.timezone
      : 'Asia/Kolkata';
  }

  async getDailyAnalytics(userId: string, dateParam?: string) {
    const oid = new Types.ObjectId(userId);
    const tz = await this.getUserTimezone(oid);
    const dateLocal =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : formatLocalDate(new Date(), tz);

    const [foods, waters, activities, workouts, sleeps, habits, habitLogs, weights] =
      await Promise.all([
        this.connection.collection('food_logs').find({ userId: oid, dateLocal }).toArray(),
        this.connection.collection('water_logs').find({ userId: oid, dateLocal }).toArray(),
        this.connection.collection('activity_logs').find({ userId: oid, dateLocal }).toArray(),
        this.connection.collection('workouts').find({ userId: oid, dateLocal }).toArray(),
        this.connection.collection('sleep_logs').find({ userId: oid, dateLocal }).toArray(),
        this.connection.collection('habits').countDocuments({ userId: oid }),
        this.connection.collection('habit_logs').countDocuments({ userId: oid, dateLocal }),
        this.connection.collection('weight_logs').find({ userId: oid, dateLocal }).sort({ loggedAt: -1 }).limit(1).toArray(),
      ]);

    return {
      dateLocal,
      calories: Math.round(foods.reduce((s, f) => s + Number(f.calories) * Number(f.servings ?? 1), 0)),
      proteinG: Math.round(foods.reduce((s, f) => s + Number(f.proteinG) * Number(f.servings ?? 1), 0) * 10) / 10,
      carbsG: Math.round(foods.reduce((s, f) => s + Number(f.carbsG) * Number(f.servings ?? 1), 0) * 10) / 10,
      fatG: Math.round(foods.reduce((s, f) => s + Number(f.fatG) * Number(f.servings ?? 1), 0) * 10) / 10,
      waterMl: waters.reduce((s, w) => s + Number(w.amountMl), 0),
      steps: activities.reduce((s, a) => s + Number(a.steps), 0),
      workoutsCompleted: workouts.filter((w) => w.status === 'completed').length,
      sleepMin: sleeps.reduce((s, sl) => s + Number(sl.durationMin), 0),
      habitsCompleted: habitLogs,
      habitsTotal: habits,
      weightKg: weights[0] ? Number(weights[0].weightKg) : null,
    };
  }

  async getRangeAnalytics(userId: string, days = 7) {
    const safeDays = Math.min(90, Math.max(1, days));
    const oid = new Types.ObjectId(userId);
    const tz = await this.getUserTimezone(oid);
    const startDate = formatLocalDate(
      new Date(Date.now() - (safeDays - 1) * 86400000),
      tz,
    );

    const [foods, waters, weights, activities, sleeps, workouts] = await Promise.all([
      this.connection.collection('food_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('water_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('weight_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).sort({ loggedAt: 1 }).toArray(),
      this.connection.collection('activity_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('workouts').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
    ]);

    const byDate = new Map<
      string,
      { dateLocal: string; calories: number; proteinG: number; waterMl: number; steps: number; sleepMin: number; weightKg: number | null }
    >();

    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = formatLocalDate(new Date(Date.now() - i * 86400000), tz);
      byDate.set(d, { dateLocal: d, calories: 0, proteinG: 0, waterMl: 0, steps: 0, sleepMin: 0, weightKg: null });
    }

    for (const f of foods) {
      const row = byDate.get(String(f.dateLocal));
      if (row) {
        row.calories += Math.round(Number(f.calories) * Number(f.servings ?? 1));
        row.proteinG = Math.round((row.proteinG + Number(f.proteinG) * Number(f.servings ?? 1)) * 10) / 10;
      }
    }
    for (const w of waters) {
      const row = byDate.get(String(w.dateLocal));
      if (row) row.waterMl += Number(w.amountMl);
    }
    for (const a of activities) {
      const row = byDate.get(String(a.dateLocal));
      if (row) row.steps += Number(a.steps);
    }
    for (const s of sleeps) {
      const row = byDate.get(String(s.dateLocal));
      if (row) row.sleepMin += Number(s.durationMin);
    }
    for (const wt of weights) {
      const row = byDate.get(String(wt.dateLocal));
      if (row) row.weightKg = Number(wt.weightKg);
    }

    const daily = Array.from(byDate.values());
    const loggedFoodDays = daily.filter((d) => d.calories > 0);
    const loggedWeightDays = daily.filter((d) => d.weightKg !== null);
    const loggedSleepDays = daily.filter((d) => d.sleepMin > 0);

    return {
      rangeDays: safeDays,
      startDate,
      summary: {
        avgCalories: loggedFoodDays.length
          ? Math.round(loggedFoodDays.reduce((s, d) => s + d.calories, 0) / loggedFoodDays.length)
          : 0,
        avgProteinG: loggedFoodDays.length
          ? Math.round((loggedFoodDays.reduce((s, d) => s + d.proteinG, 0) / loggedFoodDays.length) * 10) / 10
          : 0,
        avgWaterMl: Math.round(daily.reduce((s, d) => s + d.waterMl, 0) / safeDays),
        avgWeightKg: loggedWeightDays.length
          ? Math.round((loggedWeightDays.reduce((s, d) => s + (d.weightKg ?? 0), 0) / loggedWeightDays.length) * 10) / 10
          : null,
        totalSteps: daily.reduce((s, d) => s + d.steps, 0),
        avgSleepHours: loggedSleepDays.length
          ? Math.round((loggedSleepDays.reduce((s, d) => s + d.sleepMin, 0) / loggedSleepDays.length / 60) * 10) / 10
          : 0,
        workoutsCount: workouts.length,
        daysWithFoodLogged: loggedFoodDays.length,
      },
      daily,
    };
  }

  async exportCsv(userId: string, days = 30): Promise<string> {
    const data = await this.getRangeAnalytics(userId, days);
    const header = ['date', 'calories_kcal', 'protein_g', 'water_ml', 'steps', 'sleep_min', 'weight_kg'].join(',');
    const rows = data.daily.map((d) =>
      [d.dateLocal, d.calories, d.proteinG, d.waterMl, d.steps, d.sleepMin, d.weightKg ?? '']
        .map(csvCell)
        .join(','),
    );
    return [header, ...rows].join('\n');
  }

  async exportPdf(userId: string, days = 7): Promise<Buffer> {
    const data = await this.getRangeAnalytics(userId, days);
    const lines = [
      `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      `Window: Last ${data.rangeDays} days (from ${data.startDate})`,
      '',
      '--- Summary ---',
      `Avg Calories (logged days): ${data.summary.avgCalories} kcal`,
      `Avg Protein (logged days):  ${data.summary.avgProteinG} g`,
      `Avg Water (all days):       ${data.summary.avgWaterMl} ml`,
      `Avg Weight:                 ${data.summary.avgWeightKg ?? 'No entries'} kg`,
      `Avg Sleep:                  ${data.summary.avgSleepHours} hrs`,
      `Total Steps:                ${data.summary.totalSteps}`,
      `Workouts Recorded:          ${data.summary.workoutsCount}`,
      '',
      '--- Daily Breakdown ---',
      'Date       | Kcal | Prot(g) | Water(ml) | Steps | Sleep(m) | Weight(kg)',
      ...data.daily.slice(-20).map((d) =>
        `${d.dateLocal} | ${String(d.calories).padStart(4)} | ${String(d.proteinG).padStart(7)} | ${String(d.waterMl).padStart(9)} | ${String(d.steps).padStart(5)} | ${String(d.sleepMin).padStart(8)} | ${d.weightKg ?? '-'}`,
      ),
      '',
      'Disclaimer: FitMind AI reports summarize logged wellness data and are not medical diagnoses.',
    ];
    return buildSimplePdfReport('FitMind AI — Personal Health Report', lines);
  }
}

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@Controller('api/v1')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('analytics/daily')
  @ApiOperation({ summary: 'Daily health analytics rollup' })
  daily(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.service.getDailyAnalytics(user.id, date);
  }

  @Get('analytics/weekly')
  @ApiOperation({ summary: 'Weekly (7-day) health analytics rollup' })
  weekly(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getRangeAnalytics(user.id, 7);
  }

  @Get('analytics/monthly')
  @ApiOperation({ summary: 'Monthly (30-day) health analytics rollup' })
  monthly(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getRangeAnalytics(user.id, 30);
  }

  @Get('reports/export/csv')
  @ApiOperation({ summary: 'Download real CSV health report' })
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days: string | undefined,
    @Res() res: Response,
  ) {
    const csv = await this.service.exportCsv(user.id, days ? Number(days) : 30);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fitmind-report.csv"');
    res.send(csv);
  }

  @Get('reports/export/pdf')
  @ApiOperation({ summary: 'Download real PDF health report' })
  async exportPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days: string | undefined,
    @Res() res: Response,
  ) {
    const pdf = await this.service.exportPdf(user.id, days ? Number(days) : 7);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="fitmind-report.pdf"');
    res.send(pdf);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
