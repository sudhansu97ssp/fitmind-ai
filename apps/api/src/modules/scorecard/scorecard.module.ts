import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, Types } from 'mongoose';
import type {
  HealthScorecardDto,
  ScorecardDomainDto,
  ScorecardFreshness,
  ScorecardMetricItemDto,
  ScorecardStatus,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';

function daysAgo(isoOrDate: Date | string | undefined): number {
  if (!isoOrDate) return 9999;
  const ms = Date.now() - new Date(isoOrDate).getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

function labFreshness(latestDate: Date | string | undefined): ScorecardFreshness {
  if (!latestDate) return 'none';
  const d = daysAgo(latestDate);
  if (d <= 180) return 'fresh';
  if (d <= 365) return 'aging';
  return 'stale';
}

function dailyFreshness(countLast7d: number): ScorecardFreshness {
  return countLast7d >= 3 ? 'fresh' : countLast7d >= 1 ? 'aging' : 'none';
}

function mapFlagToStatus(flag: string): ScorecardStatus {
  if (flag === 'normal') return 'on_track';
  if (flag === 'borderline' || flag === 'low') return 'attention';
  if (flag === 'high') return 'needs_review';
  return 'not_measured';
}

function worstStatus(items: ScorecardMetricItemDto[]): ScorecardStatus {
  const measured = items.filter((i) => i.status !== 'not_measured');
  if (measured.length === 0) return 'not_measured';
  if (measured.some((i) => i.status === 'needs_review')) return 'needs_review';
  if (measured.some((i) => i.status === 'attention')) return 'attention';
  return 'on_track';
}

function buildLabDomain(
  domain: string,
  title: string,
  expectedKeys: Array<{ key: string; label: string }>,
  obsByKey: Map<string, any>,
  fallbackAction: string,
): ScorecardDomainDto {
  const items: ScorecardMetricItemDto[] = [];
  let latestDate: Date | undefined;

  for (const exp of expectedKeys) {
    const obs = obsByKey.get(exp.key);
    if (obs) {
      const obsDate = new Date(obs.observedAt);
      if (!latestDate || obsDate > latestDate) latestDate = obsDate;
      const ref = obs.referenceSnapshot;
      items.push({
        label: exp.label,
        valueDisplay: obs.valueNumeric != null ? `${obs.valueNumeric} ${obs.unit}` : String(obs.valueText ?? '-'),
        targetOrRange: ref
          ? `${ref.lowNormal ?? '-'} to ${ref.highNormal ?? '-'} ${obs.unit} (${ref.guidelineSource})`
          : 'No range attached',
        status: mapFlagToStatus(String(obs.interpretation)),
        source: 'measured',
        recordedDate: String(obs.dateLocal),
      });
    } else {
      items.push({
        label: exp.label,
        valueDisplay: 'Not measured',
        targetOrRange: '-',
        status: 'not_measured',
        source: 'measured',
      });
    }
  }

  const measuredCount = items.filter((i) => i.status !== 'not_measured').length;
  const status = worstStatus(items);
  const nextActions: string[] = [];
  if (measuredCount === 0) nextActions.push(fallbackAction);
  else if (status === 'needs_review' || status === 'attention') {
    nextActions.push('Discuss out-of-range markers with your physician (not a medical diagnosis).');
  }
  if (measuredCount > 0 && measuredCount < expectedKeys.length) {
    nextActions.push(`Add remaining ${expectedKeys.length - measuredCount} marker(s) from your latest lab panel.`);
  }

  return {
    domain,
    title,
    status,
    completenessPct: Math.round((measuredCount / expectedKeys.length) * 100),
    freshness: labFreshness(latestDate),
    metrics: items,
    nextActions,
  };
}

@Injectable()
export class ScorecardService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly calcService: HealthCalculationService,
  ) {}

  async getScorecard(userId: string): Promise<HealthScorecardDto> {
    const oid = new Types.ObjectId(userId);
    const start7d = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

    const [
      user,
      profile,
      latestWeights,
      latestMeasurements,
      obsDocs,
      foods,
      waters,
      activities,
      workouts,
      sleeps,
      journals,
      recoveryDocs,
    ] = await Promise.all([
      this.connection.collection('users').findOne({ _id: oid }, { projection: { consents: 1 } }),
      this.connection.collection('health_profiles').findOne({ userId: oid }),
      this.connection.collection('weight_logs').find({ userId: oid }).sort({ loggedAt: -1 }).limit(1).toArray(),
      this.connection.collection('body_measurements').find({ userId: oid }).sort({ recordedAt: -1 }).limit(1).toArray(),
      this.connection.collection('health_observations').aggregate<any>([
        { $match: { userId: oid } },
        { $sort: { observedAt: -1 } },
        { $group: { _id: '$metricKey', doc: { $first: '$$ROOT' } } },
        { $replaceRoot: { newRoot: '$doc' } },
      ]).toArray(),
      this.connection.collection('food_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('water_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('activity_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('workouts').find({ userId: oid, dateLocal: { $gte: start7d }, status: 'completed' }).toArray(),
      this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('health_journals').find({ userId: oid, dateLocal: { $gte: start7d } }).toArray(),
      this.connection.collection('recovery_assessments').find({ userId: oid }).sort({ generatedAt: -1 }).limit(1).toArray(),
    ]);

    const obsByKey = new Map(obsDocs.map((d) => [String(d.metricKey), d]));
    const domains: ScorecardDomainDto[] = [];

    // 1. Body Composition Domain
    const weightKg = latestWeights[0] ? Number(latestWeights[0].weightKg) : profile?.currentWeightKg != null ? Number(profile.currentWeightKg) : null;
    const m = latestMeasurements[0];
    const calc =
      profile && weightKg != null
        ? this.calcService.calculate({
            dateOfBirth: String(profile.dateOfBirth),
            biologicalSex: profile.biologicalSex,
            heightCm: Number(profile.heightCm),
            currentWeightKg: weightKg,
            targetWeightKg: Number(profile.targetWeightKg),
            activityLevel: profile.activityLevel,
            goals: profile.goals ?? ['maintain_weight'],
            pregnancyOrNursing: Boolean(profile.pregnancyOrNursing),
            healthConsiderations: profile.healthConsiderations ?? [],
            measurements: m
              ? {
                  waistCm: m.waistCm != null ? Number(m.waistCm) : undefined,
                  neckCm: m.neckCm != null ? Number(m.neckCm) : undefined,
                  hipCm: m.hipCm != null ? Number(m.hipCm) : undefined,
                  bodyFatPct: m.bodyFatPct != null ? Number(m.bodyFatPct) : undefined,
                }
              : undefined,
          })
        : null;

    if (calc) {
      const bc = calc.bodyComposition!;
      const bodyItems: ScorecardMetricItemDto[] = [
        {
          label: 'BMI (WHO General)',
          valueDisplay: `${calc.bmi.value}`,
          targetOrRange: '18.5 - 24.9',
          status: calc.bmi.category === 'normal' ? 'on_track' : calc.bmi.category === 'overweight' || calc.bmi.category === 'underweight' ? 'attention' : 'needs_review',
          source: 'calculated',
        },
        {
          label: 'BMI (South Asian Threshold)',
          valueDisplay: `${calc.asianBmi!.value}`,
          targetOrRange: '18.5 - 22.9 (ICMR-NIN)',
          status: calc.asianBmi!.category === 'normal' ? 'on_track' : calc.asianBmi!.category === 'overweight' ? 'attention' : 'needs_review',
          source: 'calculated',
        },
        {
          label: 'Waist-to-Height Ratio',
          valueDisplay: bc.waistToHeightRatio != null ? `${bc.waistToHeightRatio}` : 'Not measured',
          targetOrRange: '< 0.50',
          status: bc.waistToHeightRatio == null ? 'not_measured' : bc.waistToHeightRatio < 0.5 ? 'on_track' : bc.waistToHeightRatio < 0.6 ? 'attention' : 'needs_review',
          source: 'calculated',
        },
        {
          label: 'Body Fat % (Est.)',
          valueDisplay: `${bc.bodyFatPct}%`,
          targetOrRange: bc.bodyFatMethod === 'us_navy_tape' ? 'US Navy Tape Est.' : 'BMI Formula Est.',
          status: 'on_track',
          source: bc.bodyFatMethod === 'user_reported' ? 'logged' : 'estimated',
        },
      ];
      const measuredBody = bodyItems.filter((i) => i.status !== 'not_measured').length;
      domains.push({
        domain: 'body_composition',
        title: 'Body Composition',
        status: worstStatus(bodyItems),
        completenessPct: Math.round((measuredBody / bodyItems.length) * 100),
        freshness: latestWeights[0] ? dailyFreshness(1) : 'aging',
        metrics: bodyItems,
        nextActions: bc.waistToHeightRatio == null
          ? ['Log waist, hip, and neck measurements in Weight Tracker to unlock WHtR, WHR, and US Navy body fat estimates.']
          : ['Continue logging weekly trend weights instead of reacting to daily shifts.'],
      });
    } else {
      domains.push({
        domain: 'body_composition',
        title: 'Body Composition',
        status: 'not_measured',
        completenessPct: 0,
        freshness: 'none',
        metrics: [],
        nextActions: ['Complete Health Profile onboarding to calculate BMI, Asian BMI cutoffs, and composition baselines.'],
      });
    }

    // 2. Lab & Vital Domains (Cardiovascular, Metabolic, Lipids)
    domains.push(
      buildLabDomain(
        'cardiovascular',
        'Cardiovascular',
        [
          { key: 'systolic_bp', label: 'Systolic BP' },
          { key: 'diastolic_bp', label: 'Diastolic BP' },
          { key: 'resting_hr', label: 'Resting HR' },
          { key: 'spo2_pct', label: 'SpO2' },
        ],
        obsByKey,
        'Log blood pressure or resting heart rate in Health Metrics & Labs.',
      ),
      buildLabDomain(
        'metabolic',
        'Metabolic Health',
        [
          { key: 'fasting_glucose', label: 'Fasting Glucose' },
          { key: 'post_meal_glucose', label: 'Post-Meal Glucose' },
          { key: 'hba1c', label: 'HbA1c' },
        ],
        obsByKey,
        'Record fasting glucose or HbA1c from your annual blood panel.',
      ),
      buildLabDomain(
        'lipid_profile',
        'Lipid Profile',
        [
          { key: 'total_cholesterol', label: 'Total Cholesterol' },
          { key: 'ldl_cholesterol', label: 'LDL' },
          { key: 'hdl_cholesterol', label: 'HDL' },
          { key: 'triglycerides', label: 'Triglycerides' },
        ],
        obsByKey,
        'Add lipid panel results in Health Metrics & Labs.',
      ),
    );

    // 3. Nutrition (7-day logged days only — never zero-fill missing!)
    const foodDays = new Set(foods.map((f) => String(f.dateLocal)));
    const avgKcal = foodDays.size ? Math.round(foods.reduce((s, f) => s + Number(f.calories) * Number(f.servings ?? 1), 0) / foodDays.size) : null;
    const avgProt = foodDays.size ? Math.round(foods.reduce((s, f) => s + Number(f.proteinG) * Number(f.servings ?? 1), 0) / foodDays.size) : null;
    const waterDays = new Set(waters.map((w) => String(w.dateLocal)));
    const avgWater = waterDays.size ? Math.round(waters.reduce((s, w) => s + Number(w.amountMl), 0) / waterDays.size) : null;
    const nutriItems: ScorecardMetricItemDto[] = [
      {
        label: 'Avg Calories (logged days)',
        valueDisplay: avgKcal != null ? `${avgKcal} kcal` : 'Not logged',
        targetOrRange: calc ? `${calc.calories.targetKcal} kcal target` : '-',
        status: avgKcal == null || !calc ? 'not_measured' : Math.abs(avgKcal - calc.calories.targetKcal) <= calc.calories.targetKcal * 0.15 ? 'on_track' : 'attention',
        source: 'logged',
      },
      {
        label: 'Avg Protein (logged days)',
        valueDisplay: avgProt != null ? `${avgProt} g` : 'Not logged',
        targetOrRange: calc ? `${calc.macros.proteinG} g target` : '-',
        status: avgProt == null || !calc ? 'not_measured' : avgProt >= calc.macros.proteinG * 0.85 ? 'on_track' : 'attention',
        source: 'logged',
      },
      {
        label: 'Avg Hydration (logged days)',
        valueDisplay: avgWater != null ? `${avgWater} ml` : 'Not logged',
        targetOrRange: '~2500 ml typical target',
        status: avgWater == null ? 'not_measured' : avgWater >= 2000 ? 'on_track' : 'attention',
        source: 'logged',
      },
    ];
    const nutriMeasured = nutriItems.filter((i) => i.status !== 'not_measured').length;
    domains.push({
      domain: 'nutrition',
      title: 'Nutrition & Hydration',
      status: worstStatus(nutriItems),
      completenessPct: Math.round((nutriMeasured / nutriItems.length) * 100),
      freshness: dailyFreshness(Math.max(foodDays.size, waterDays.size)),
      metrics: nutriItems,
      nextActions: nutriMeasured < 3 ? ['Log meals and water consistently to compare against your calorie & protein targets.'] : ['Keep tracking protein closely for lean-mass retention.'],
    });

    // 4. Fitness & Activity
    const actDays = new Set(activities.map((a) => String(a.dateLocal)));
    const avgSteps = actDays.size ? Math.round(activities.reduce((s, a) => s + Number(a.steps), 0) / actDays.size) : null;
    const fitItems: ScorecardMetricItemDto[] = [
      {
        label: 'Avg Daily Steps',
        valueDisplay: avgSteps != null ? avgSteps.toLocaleString() : 'Not logged',
        targetOrRange: '7,000 - 10,000 steps',
        status: avgSteps == null ? 'not_measured' : avgSteps >= 7000 ? 'on_track' : 'attention',
        source: 'logged',
      },
      {
        label: 'Completed Workouts (7d)',
        valueDisplay: `${workouts.length}`,
        targetOrRange: '3 - 5 / week',
        status: workouts.length === 0 && actDays.size === 0 ? 'not_measured' : workouts.length >= 3 ? 'on_track' : 'attention',
        source: 'logged',
      },
    ];
    domains.push({
      domain: 'fitness',
      title: 'Fitness & Activity',
      status: worstStatus(fitItems),
      completenessPct: Math.round((fitItems.filter((i) => i.status !== 'not_measured').length / fitItems.length) * 100),
      freshness: dailyFreshness(actDays.size + workouts.length),
      metrics: fitItems,
      nextActions: workouts.length < 3 ? ['Schedule 2-3 balanced sessions in Smart Calendar or Workout Planner.'] : ['Maintain steady recovery days between intense sessions.'],
    });

    // 5. Sleep & Recovery
    const sleepHrs = sleeps.length ? Math.round((sleeps.reduce((s, sl) => s + Number(sl.durationMin), 0) / sleeps.length / 60) * 10) / 10 : null;
    const rec = recoveryDocs[0];
    const sleepItems: ScorecardMetricItemDto[] = [
      {
        label: 'Avg Sleep (7d)',
        valueDisplay: sleepHrs != null ? `${sleepHrs} hrs` : 'Not logged',
        targetOrRange: '7 - 9 hrs',
        status: sleepHrs == null ? 'not_measured' : sleepHrs >= 7 ? 'on_track' : 'attention',
        source: 'logged',
      },
      {
        label: 'Recovery Balance',
        valueDisplay: rec ? String(rec.trainingBalanceLabel).replace('_', ' ') : 'Not assessed',
        targetOrRange: 'well balanced',
        status: !rec ? 'not_measured' : rec.trainingBalanceLabel === 'well_balanced' ? 'on_track' : 'attention',
        source: 'calculated',
      },
    ];
    domains.push({
      domain: 'sleep_recovery',
      title: 'Sleep & Recovery',
      status: worstStatus(sleepItems),
      completenessPct: Math.round((sleepItems.filter((i) => i.status !== 'not_measured').length / sleepItems.length) * 100),
      freshness: dailyFreshness(sleeps.length),
      metrics: sleepItems,
      nextActions: sleepHrs == null ? ['Log bedtime & wake-up times in Sleep Tracker.'] : ['Run Recovery Intelligence weekly to review training load vs rest.'],
    });

    // 6. Mental Wellness (self-reported only — non-diagnostic)
    const energyAvg = journals.length ? Math.round((journals.reduce((s, j) => s + Number(j.energy), 0) / journals.length) * 10) / 10 : null;
    const stressAvg = journals.length ? Math.round((journals.reduce((s, j) => s + Number(j.stress), 0) / journals.length) * 10) / 10 : null;
    domains.push({
      domain: 'mental_wellness',
      title: 'Mental Wellness',
      status: journals.length === 0 ? 'not_measured' : (stressAvg ?? 0) >= 4 ? 'attention' : 'on_track',
      completenessPct: journals.length > 0 ? 100 : 0,
      freshness: dailyFreshness(journals.length),
      metrics: [
        { label: 'Energy (self-reported)', valueDisplay: energyAvg != null ? `${energyAvg}/5` : 'Not logged', targetOrRange: '3 - 5 / 5', status: energyAvg == null ? 'not_measured' : energyAvg >= 3 ? 'on_track' : 'attention', source: 'logged' },
        { label: 'Stress (self-reported)', valueDisplay: stressAvg != null ? `${stressAvg}/5` : 'Not logged', targetOrRange: '1 - 3 / 5', status: stressAvg == null ? 'not_measured' : stressAvg <= 3 ? 'on_track' : 'attention', source: 'logged' },
      ],
      nextActions: journals.length === 0 ? ['Check in briefly in Health Journal to track energy and stress trends.'] : [],
      note: 'Optional self-reported tracking only — never used to diagnose mental health conditions.',
    });

    // 7. Optional Reproductive Health (only shown if sensitiveHealthFields consent enabled!)
    if (user?.consents?.sensitiveHealthFields) {
      domains.push(
        buildLabDomain(
          'reproductive_health',
          'Reproductive Health',
          [
            { key: 'cycle_length_days', label: 'Cycle Length' },
            { key: 'period_duration_days', label: 'Period Duration' },
          ],
          obsByKey,
          'Optional private tracking enabled. Add cycle observations in Health Metrics & Labs.',
        ),
      );
    }

    const measuredDomainsCount = domains.filter((d) => d.status !== 'not_measured').length;

    return {
      generatedAt: new Date().toISOString(),
      domainsMeasuredCount: measuredDomainsCount,
      domainsTotalCount: domains.length,
      methodologyNote:
        'FitMind AI intentionally avoids collapsing unrelated health domains into a single composite score. Missing metrics are labeled "Not measured" and never assumed normal.',
      domains,
    };
  }
}

@ApiTags('Health Scorecard')
@ApiBearerAuth()
@Controller('api/v1/scorecard')
export class ScorecardController {
  constructor(private readonly service: ScorecardService) {}

  @Get()
  @ApiOperation({ summary: 'Get domain-grouped Health Scorecard (no misleading single composite score)' })
  get(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getScorecard(user.id);
  }
}

@Module({
  imports: [HealthModule],
  controllers: [ScorecardController],
  providers: [ScorecardService],
  exports: [ScorecardService],
})
export class ScorecardModule {}
