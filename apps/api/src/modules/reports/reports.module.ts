import { Controller, Get, Injectable, Query, Res, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { type Connection, Types } from 'mongoose';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { FitMindPdfBuilder } from './simple-pdf.util';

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

function formatLocalTimestamp(date: Date, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  }
}

function titleCase(raw: unknown, fallback = 'Not set'): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function computeAgeYears(dob: unknown): number | null {
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const birth = new Date(`${dob}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age >= 0 && age < 130 ? age : null;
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
      {
        dateLocal: string;
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        waterMl: number;
        steps: number;
        sleepMin: number;
        weightKg: number | null;
      }
    >();

    for (let i = safeDays - 1; i >= 0; i -= 1) {
      const d = formatLocalDate(new Date(Date.now() - i * 86400000), tz);
      byDate.set(d, {
        dateLocal: d,
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        waterMl: 0,
        steps: 0,
        sleepMin: 0,
        weightKg: null,
      });
    }

    for (const f of foods) {
      const row = byDate.get(String(f.dateLocal));
      if (row) {
        const srv = Number(f.servings ?? 1);
        row.calories += Math.round(Number(f.calories) * srv);
        row.proteinG = Math.round((row.proteinG + Number(f.proteinG) * srv) * 10) / 10;
        row.carbsG = Math.round((row.carbsG + Number(f.carbsG ?? 0) * srv) * 10) / 10;
        row.fatG = Math.round((row.fatG + Number(f.fatG ?? 0) * srv) * 10) / 10;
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
    const loggedWaterDays = daily.filter((d) => d.waterMl > 0);
    const loggedWeightDays = daily.filter((d) => d.weightKg !== null);
    const loggedSleepDays = daily.filter((d) => d.sleepMin > 0);

    return {
      rangeDays: safeDays,
      startDate,
      timezone: tz,
      summary: {
        avgCalories: loggedFoodDays.length
          ? Math.round(loggedFoodDays.reduce((s, d) => s + d.calories, 0) / loggedFoodDays.length)
          : 0,
        avgProteinG: loggedFoodDays.length
          ? Math.round((loggedFoodDays.reduce((s, d) => s + d.proteinG, 0) / loggedFoodDays.length) * 10) / 10
          : 0,
        avgCarbsG: loggedFoodDays.length
          ? Math.round((loggedFoodDays.reduce((s, d) => s + d.carbsG, 0) / loggedFoodDays.length) * 10) / 10
          : 0,
        avgFatG: loggedFoodDays.length
          ? Math.round((loggedFoodDays.reduce((s, d) => s + d.fatG, 0) / loggedFoodDays.length) * 10) / 10
          : 0,
        avgWaterMl: loggedWaterDays.length
          ? Math.round(loggedWaterDays.reduce((s, d) => s + d.waterMl, 0) / loggedWaterDays.length)
          : 0,
        avgWeightKg: loggedWeightDays.length
          ? Math.round((loggedWeightDays.reduce((s, d) => s + (d.weightKg ?? 0), 0) / loggedWeightDays.length) * 10) / 10
          : null,
        totalSteps: daily.reduce((s, d) => s + d.steps, 0),
        avgSleepHours: loggedSleepDays.length
          ? Math.round((loggedSleepDays.reduce((s, d) => s + d.sleepMin, 0) / loggedSleepDays.length / 60) * 10) / 10
          : 0,
        workoutsCount: workouts.length,
        daysWithFoodLogged: loggedFoodDays.length,
        daysWithWaterLogged: loggedWaterDays.length,
        daysWithSleepLogged: loggedSleepDays.length,
        daysWithWeightLogged: loggedWeightDays.length,
      },
      daily,
    };
  }

  async exportCsv(userId: string, days = 30): Promise<string> {
    const data = await this.getRangeAnalytics(userId, days);
    const header = [
      'date',
      'calories_kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'water_ml',
      'steps',
      'sleep_min',
      'weight_kg',
    ].join(',');
    const rows = data.daily.map((d) =>
      [d.dateLocal, d.calories, d.proteinG, d.carbsG, d.fatG, d.waterMl, d.steps, d.sleepMin, d.weightKg ?? '']
        .map(csvCell)
        .join(','),
    );
    return [header, ...rows].join('\n');
  }

  async exportPdf(userId: string, days = 7): Promise<Buffer> {
    const safeDays = Math.min(90, Math.max(1, days));
    const oid = new Types.ObjectId(userId);
    const analytics = await this.getRangeAnalytics(userId, safeDays);
    const tz = analytics.timezone;
    const endDate = analytics.daily[analytics.daily.length - 1]?.dateLocal ?? formatLocalDate(new Date(), tz);

    const [
      user,
      profile,
      latestCalc,
      workouts,
      measurements,
      habits,
      habitLogs,
      journals,
      recovery,
    ] = await Promise.all([
      this.connection.collection('users').findOne({ _id: oid }, { projection: { name: 1, email: 1 } }),
      this.connection.collection('health_profiles').findOne({ userId: oid }),
      this.connection
        .collection('health_calculation_snapshots')
        .find({ userId: oid })
        .sort({ calculatedAt: -1 })
        .limit(1)
        .toArray(),
      this.connection
        .collection('workouts')
        .find({ userId: oid, dateLocal: { $gte: analytics.startDate } })
        .sort({ dateLocal: -1, createdAt: -1 })
        .limit(20)
        .toArray(),
      this.connection
        .collection('body_measurements')
        .find({ userId: oid })
        .sort({ recordedAt: -1 })
        .limit(3)
        .toArray(),
      this.connection.collection('habits').find({ userId: oid }).sort({ createdAt: 1 }).limit(15).toArray(),
      this.connection
        .collection('habit_logs')
        .find({ userId: oid, dateLocal: { $gte: analytics.startDate } })
        .toArray(),
      this.connection
        .collection('health_journals')
        .find({ userId: oid, dateLocal: { $gte: analytics.startDate } })
        .sort({ dateLocal: -1 })
        .limit(10)
        .toArray(),
      this.connection
        .collection('recovery_assessments')
        .find({ userId: oid })
        .sort({ generatedAt: -1 })
        .limit(1)
        .toArray(),
    ]);

    const calc = latestCalc[0] as Record<string, any> | undefined;
    const rec = recovery[0] as Record<string, any> | undefined;
    const memberName = String(profile?.name ?? user?.name ?? 'FitMind Member');
    const generatedAt = formatLocalTimestamp(new Date(), tz);

    const pdf = new FitMindPdfBuilder(
      `FitMind AI  -  ${safeDays}-Day Health Report (${memberName})`,
      `Generated ${generatedAt} (${tz})  |  Not a medical diagnosis`,
    );

    // ==================== PAGE 1: EXECUTIVE SUMMARY ====================
    pdf.drawHeroBanner(
      `Personal Health & Wellness Report (${safeDays}-Day)`,
      `Prepared for ${memberName}  |  Observation window: ${analytics.startDate} to ${endDate}`,
      generatedAt,
      `Timezone: ${tz}`,
    );

    // Member Profile & Goals
    pdf.drawSectionTitle('Member Profile & Goals');
    const age = computeAgeYears(profile?.dateOfBirth);
    const weightValues = analytics.daily.filter((d) => d.weightKg !== null);
    const latestWeight =
      weightValues.length > 0
        ? weightValues[weightValues.length - 1].weightKg
        : profile?.currentWeightKg != null
          ? Number(profile.currentWeightKg)
          : null;
    const firstWeight = weightValues.length > 0 ? weightValues[0].weightKg : null;
    const weightDelta =
      firstWeight !== null && latestWeight !== null && weightValues.length >= 2
        ? Number((latestWeight - firstWeight).toFixed(1))
        : null;

    pdf.drawInfoCard(
      [
        { label: 'Member Name', value: memberName },
        { label: 'Account Email', value: String(user?.email ?? '-') },
        {
          label: 'Age / Sex',
          value: `${age != null ? `${age} yrs` : '-'} / ${titleCase(profile?.biologicalSex, '-')}`,
        },
        { label: 'Height', value: profile?.heightCm ? `${profile.heightCm} cm` : 'Not set' },
        {
          label: 'Current / Target Wt',
          value: `${latestWeight != null ? `${latestWeight} kg` : '-'} -> ${profile?.targetWeightKg ? `${profile.targetWeightKg} kg` : '-'}`,
        },
        { label: 'Activity Level', value: titleCase(profile?.activityLevel, 'Not set') },
        { label: 'Dietary Preference', value: titleCase(profile?.dietaryPreference, 'Not set') },
        {
          label: 'Primary Goals',
          value: Array.isArray(profile?.goals) && profile.goals.length
            ? profile.goals.map((g: unknown) => titleCase(g, '')).filter(Boolean).join(', ')
            : 'Not set',
        },
        {
          label: 'Allergies / Notes',
          value: Array.isArray(profile?.foodAllergies) && profile.foodAllergies.length
            ? profile.foodAllergies.join(', ')
            : 'None reported',
        },
      ],
      3,
    );

    // Health Calculation Baseline
    pdf.drawSectionTitle('Deterministic Baseline Metrics', 'Mifflin-St Jeor & Reference Ranges');
    const bmiVal = calc?.bmi;
    const bmiCat = calc?.bmiCategory ?? '';
    const bmrVal = calc?.bmrKcal;
    const tdeeVal = calc?.tdeeKcal;
    const targetKcal = calc?.targetKcal;
    const targetProtein =
      calc?.macros?.proteinG ??
      calc?.targets?.proteinG ??
      (profile?.targetWeightKg
        ? Math.round(Number(profile.targetWeightKg) * 1.4)
        : null);

    pdf.drawKpiGrid(
      [
        {
          label: 'BMI Score',
          value: bmiVal != null ? `${Number(bmiVal).toFixed(1)}` : '-',
          hint: bmiCat ? titleCase(bmiCat) : 'Complete profile to compute',
          accent: 'slate',
        },
        {
          label: 'BMR (Resting)',
          value: bmrVal != null ? `${Math.round(Number(bmrVal))} kcal` : '-',
          hint: 'Mifflin-St Jeor formula',
          accent: 'slate',
        },
        {
          label: 'TDEE (Maintenance)',
          value: tdeeVal != null ? `${Math.round(Number(tdeeVal))} kcal` : '-',
          hint: 'Activity-adjusted estimate',
          accent: 'teal',
        },
        {
          label: 'Daily Target',
          value: targetKcal != null ? `${Math.round(Number(targetKcal))} kcal` : '-',
          hint: targetProtein != null ? `Protein target: ${Math.round(Number(targetProtein))} g` : 'Safe floor protected',
          accent: 'emerald',
        },
      ],
      4,
    );

    // Period Summary KPIs
    pdf.drawSectionTitle(`${safeDays}-Day Period Summary`, 'Missing days are excluded from averages (never treated as zero)');
    const s = analytics.summary;
    pdf.drawKpiGrid(
      [
        {
          label: 'Avg Calories',
          value: s.daysWithFoodLogged ? `${s.avgCalories} kcal` : 'No data',
          hint: `${s.daysWithFoodLogged}/${safeDays} days logged`,
          accent: 'emerald',
        },
        {
          label: 'Avg Protein',
          value: s.daysWithFoodLogged ? `${s.avgProteinG} g` : 'No data',
          hint: `C: ${s.avgCarbsG}g  |  F: ${s.avgFatG}g`,
          accent: 'emerald',
        },
        {
          label: 'Avg Hydration',
          value: s.daysWithWaterLogged ? `${s.avgWaterMl} ml` : 'No data',
          hint: `${s.daysWithWaterLogged}/${safeDays} days logged`,
          accent: 'teal',
        },
        {
          label: 'Avg Weight',
          value: s.avgWeightKg != null ? `${s.avgWeightKg} kg` : 'No data',
          hint:
            weightDelta != null
              ? `Period change: ${weightDelta > 0 ? '+' : ''}${weightDelta} kg`
              : `${s.daysWithWeightLogged} weigh-in(s)`,
          accent: 'slate',
        },
        {
          label: 'Total Steps',
          value: s.totalSteps.toLocaleString(),
          hint: `Avg ${Math.round(s.totalSteps / safeDays).toLocaleString()} / day`,
          accent: 'teal',
        },
        {
          label: 'Avg Sleep',
          value: s.daysWithSleepLogged ? `${s.avgSleepHours} hrs` : 'No data',
          hint: `${s.daysWithSleepLogged}/${safeDays} nights logged`,
          accent: 'slate',
        },
        {
          label: 'Workouts',
          value: `${s.workoutsCount}`,
          hint: `${workouts.filter((w) => w.status === 'completed').length} completed`,
          accent: 'emerald',
        },
        {
          label: 'Habits Logged',
          value: `${habitLogs.length}`,
          hint: `${habits.length} active habit(s)`,
          accent: 'slate',
        },
      ],
      4,
    );

    // Vector Calorie Chart
    pdf.drawBarChart(
      `Daily Calorie Intake (${analytics.startDate} to ${endDate})`,
      analytics.daily.map((d) => ({ label: d.dateLocal.slice(5), value: d.calories })),
      targetKcal != null ? Math.round(Number(targetKcal)) : null,
      'kcal',
    );

    // Highlights & Key Observations
    const observations: string[] = [];
    observations.push(
      `Nutrition tracking coverage: ${s.daysWithFoodLogged} of ${safeDays} days (${Math.round((s.daysWithFoodLogged / safeDays) * 100)}%).`,
    );
    if (s.daysWithFoodLogged > 0 && targetKcal) {
      const diff = s.avgCalories - Math.round(Number(targetKcal));
      observations.push(
        `Average logged intake (${s.avgCalories} kcal) is ${Math.abs(diff)} kcal ${diff >= 0 ? 'above' : 'below'} your daily target (${Math.round(Number(targetKcal))} kcal).`,
      );
    }
    if (s.daysWithSleepLogged > 0) {
      observations.push(
        `Sleep averaged ${s.avgSleepHours} hours across ${s.daysWithSleepLogged} logged night(s).`,
      );
    }
    if (rec) {
      observations.push(
        `Latest recovery check (${rec.dateLocal}): ${titleCase(rec.trainingBalanceLabel)} - ${String(rec.recommendation ?? '')}`,
      );
    }
    if (observations.length < 2) {
      observations.push('Log meals, water, sleep, and weight regularly to unlock richer trend comparisons.');
    }
    pdf.drawCallout('Key Highlights & Observations', observations, 'emerald');

    // ==================== PAGE 2+: DETAILED TABLES ====================
    pdf.newPage();

    pdf.drawSectionTitle('Daily Health Log Breakdown', `${analytics.daily.length} day(s) in report window`);
    pdf.drawTable(
      [
        { header: 'Date', width: 66 },
        { header: 'Calories', width: 58, align: 'right' },
        { header: 'Protein', width: 54, align: 'right' },
        { header: 'Carbs', width: 52, align: 'right' },
        { header: 'Fat', width: 46, align: 'right' },
        { header: 'Water', width: 62, align: 'right' },
        { header: 'Steps', width: 58, align: 'right' },
        { header: 'Sleep', width: 66, align: 'right' },
        { header: 'Weight', width: 74, align: 'right' },
      ],
      analytics.daily.map((d) => [
        d.dateLocal,
        d.calories > 0 ? `${d.calories}` : '-',
        d.proteinG > 0 ? `${d.proteinG} g` : '-',
        d.carbsG > 0 ? `${d.carbsG} g` : '-',
        d.fatG > 0 ? `${d.fatG} g` : '-',
        d.waterMl > 0 ? `${d.waterMl} ml` : '-',
        d.steps > 0 ? d.steps.toLocaleString() : '-',
        d.sleepMin > 0 ? `${(d.sleepMin / 60).toFixed(1)} hrs` : '-',
        d.weightKg != null ? `${d.weightKg} kg` : '-',
      ]),
      'No daily health logs found in this date range.',
    );

    // Workouts Section
    pdf.drawSectionTitle('Workouts & Training Sessions', `${workouts.length} recorded`);
    pdf.drawTable(
      [
        { header: 'Date', width: 74 },
        { header: 'Workout Title', width: 204 },
        { header: 'Category', width: 92 },
        { header: 'Duration', width: 76, align: 'right' },
        { header: 'Status', width: 90, align: 'center' },
      ],
      workouts.map((w) => [
        String(w.dateLocal ?? '-'),
        String(w.title ?? 'Workout'),
        titleCase(w.category, 'General'),
        w.durationMin ? `${w.durationMin} min` : '-',
        titleCase(w.status, 'Planned'),
      ]),
      'No workouts logged during this period.',
    );

    // Body Measurements & Habits
    if (measurements.length > 0) {
      pdf.drawSectionTitle('Recent Body Measurements', 'Most recent 3 records');
      pdf.drawTable(
        [
          { header: 'Date', width: 88 },
          { header: 'Waist', width: 90, align: 'right' },
          { header: 'Hip', width: 90, align: 'right' },
          { header: 'Chest', width: 90, align: 'right' },
          { header: 'Neck', width: 90, align: 'right' },
          { header: 'Arm', width: 88, align: 'right' },
        ],
        measurements.map((m) => [
          m.recordedAt ? formatLocalDate(new Date(m.recordedAt), tz) : '-',
          m.waistCm ? `${m.waistCm} cm` : '-',
          m.hipCm ? `${m.hipCm} cm` : '-',
          m.chestCm ? `${m.chestCm} cm` : '-',
          m.neckCm ? `${m.neckCm} cm` : '-',
          m.armCm ? `${m.armCm} cm` : '-',
        ]),
      );
    }

    // Habits Consistency
    pdf.drawSectionTitle('Habits Consistency', `${habits.length} active habit(s)`);
    const habitCounts = new Map<string, number>();
    for (const hl of habitLogs) {
      const k = String(hl.habitId);
      habitCounts.set(k, (habitCounts.get(k) ?? 0) + 1);
    }
    pdf.drawTable(
      [
        { header: 'Habit', width: 256 },
        { header: 'Category', width: 110 },
        { header: 'Completed', width: 85, align: 'right' },
        { header: 'Adherence', width: 85, align: 'right' },
      ],
      habits.map((h) => {
        const count = habitCounts.get(h._id.toString()) ?? 0;
        return [
          String(h.title ?? 'Habit'),
          titleCase(h.category, 'Wellness'),
          `${count} / ${safeDays}`,
          `${Math.min(100, Math.round((count / safeDays) * 100))}%`,
        ];
      }),
      'No habits created yet.',
    );

    // Health Journal Check-ins
    pdf.drawSectionTitle('Well-being & Journal Check-ins', 'Self-reported (1-5 scale)');
    pdf.drawTable(
      [
        { header: 'Date', width: 72 },
        { header: 'Mood', width: 52, align: 'center' },
        { header: 'Energy', width: 52, align: 'center' },
        { header: 'Stress', width: 52, align: 'center' },
        { header: 'Hunger', width: 52, align: 'center' },
        { header: 'Notes', width: 256 },
      ],
      journals.map((j) => [
        String(j.dateLocal ?? '-'),
        j.mood != null ? `${j.mood}/5` : '-',
        j.energy != null ? `${j.energy}/5` : '-',
        j.stress != null ? `${j.stress}/5` : '-',
        j.hunger != null ? `${j.hunger}/5` : '-',
        String(j.notes ?? '-').replace(/\s+/g, ' '),
      ]),
      'No journal check-ins logged during this period.',
    );

    // Data Integrity & Medical Disclaimer Box
    pdf.drawCallout(
      'Data Integrity & Medical Disclaimer',
      [
        'All figures in this report are compiled strictly from your logged records and deterministic health calculations (Mifflin-St Jeor / BMI).',
        'Days without logged entries are shown as "-" and excluded from logged-day averages so missing data is never misrepresented as zero.',
        'Estimated restaurant or image-based nutrition values are approximate. FitMind AI does not diagnose, treat, or prevent any medical condition. Always consult a qualified physician or registered dietitian for medical advice.',
      ],
      'amber',
    );

    return pdf.finalize();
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
  @ApiOperation({ summary: 'Download structured multi-page PDF health report' })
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
