import { z } from 'zod';

// ---------------------------------------------------------------------------
// FEATURE 01: Personal Health Digital Twin
// ---------------------------------------------------------------------------

export const TwinPeriodEnum = z.enum(['7d', '30d', '90d', '365d']);
export type TwinPeriod = z.infer<typeof TwinPeriodEnum>;

export interface TwinMetricSummary {
  average: number | null;
  min: number | null;
  max: number | null;
  deltaFromPrevious: number | null;
  daysLogged: number;
  coveragePct: number; // missing days NEVER treated as zero
}

export interface DigitalTwinSnapshotDto {
  id: string;
  period: TwinPeriod;
  startDate: string;
  endDate: string;
  calculationVersion: string;
  dataQuality: 'high' | 'moderate' | 'limited' | 'insufficient';
  overallCoveragePct: number;
  metrics: {
    weightKg: TwinMetricSummary;
    caloriesKcal: TwinMetricSummary;
    proteinG: TwinMetricSummary;
    waterMl: TwinMetricSummary;
    steps: TwinMetricSummary;
    sleepHours: TwinMetricSummary;
    workoutsCompleted: number;
    habitsCompleted: number;
    moodAvg: number | null;
  };
  goalProgress: {
    currentWeightKg: number | null;
    targetWeightKg: number | null;
    completionPct: number | null;
    bmi: number | null;
    targetCaloriesKcal: number | null;
    targetProteinG: number | null;
  };
  highlights: string[];
  dataGaps: string[];
  aiSummary?: string;
  modelVersion?: string;
  sourceCollections: string[];
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// FEATURE 02: What-if Health Simulator
// ---------------------------------------------------------------------------

export const createScenarioSchema = z.object({
  title: z.string().trim().min(2).max(120),
  additionalStepsPerDay: z.number().int().min(-10000).max(25000).default(0),
  calorieAdjustmentKcal: z.number().int().min(-800).max(1000).default(0),
  additionalProteinG: z.number().min(-50).max(150).default(0),
  additionalSleepHours: z.number().min(-3).max(4).default(0),
  workoutsPerWeek: z.number().int().min(0).max(7).default(3),
  targetWaterMl: z.number().int().min(1000).max(6000).default(2500),
  horizonWeeks: z.number().int().min(4).max(52).default(12),
});
export type CreateScenarioInput = z.infer<typeof createScenarioSchema>;

export interface HealthScenarioProjectionPoint {
  week: number;
  dateLocal: string;
  projectedWeightKg: number;
  rangeLowKg: number;
  rangeHighKg: number;
}

export interface HealthScenarioDto {
  id: string;
  title: string;
  inputs: CreateScenarioInput;
  baseline: {
    weightKg: number;
    targetWeightKg: number;
    tdeeKcal: number;
    targetCaloriesKcal: number;
    proteinG: number;
    bmi: number;
  };
  simulated: {
    dailyActivityDeltaKcal: number;
    effectiveDailyEnergyBalanceKcal: number;
    estimatedWeeklyChangeKg: number;
    projectedEndWeightKg: number;
    estimatedWeeksToGoal: number | null;
    newProteinG: number;
    safetyFloorApplied: boolean;
    warnings: string[];
  };
  projection: HealthScenarioProjectionPoint[];
  aiExplanation?: string;
  assumptions: string[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// FEATURE 03: Proactive AI Assistant
// ---------------------------------------------------------------------------

export interface ProactiveAlertDto {
  id: string;
  category:
    | 'nutrition'
    | 'hydration'
    | 'workout'
    | 'sleep'
    | 'recovery'
    | 'habit'
    | 'milestone'
    | 'missing_data';
  severity: 'info' | 'positive' | 'warning';
  title: string;
  reason: string;
  suggestedAction: string;
  dedupKey: string;
  status: 'active' | 'dismissed' | 'snoozed';
  feedback: 'up' | 'down' | null;
  snoozedUntil?: string;
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// FEATURE 04: Health Pattern Detection
// ---------------------------------------------------------------------------

export interface HealthPatternInsightDto {
  id: string;
  patternKey: string;
  title: string;
  metricA: string;
  metricB: string;
  correlationR: number | null; // Pearson r (-1..1) when sufficient paired data exists
  strength: 'strong' | 'moderate' | 'weak' | 'insufficient_data';
  direction: 'positive' | 'negative' | 'neutral' | 'none';
  sampleSizeDays: number;
  observationDays: number;
  confidence: 'high' | 'moderate' | 'low';
  deterministicFinding: string;
  aiExplanation?: string;
  limitations: string;
  computedAt: string;
}
