import { z } from 'zod';
import { ProvenanceSourceEnum, type ActivityLevel, type BiologicalSex, type HealthGoal } from './enums';

// ---------------------------------------------------------------------------
// Health Calculations (Deterministic Engine)
// ---------------------------------------------------------------------------

export const HEALTH_CALC_VERSION = 'v1.0.0';

export type BmiCategory =
  | 'underweight'
  | 'normal'
  | 'overweight'
  | 'obesity_class_1'
  | 'obesity_class_2'
  | 'obesity_class_3';

export interface SafetyFlag {
  code:
    | 'UNDERAGE_GUIDANCE'
    | 'PREGNANCY_OR_NURSING'
    | 'LOW_BMI_CAUTION'
    | 'HIGH_BMI_MEDICAL_CHECK'
    | 'DEFICIT_FLOOR_APPLIED'
    | 'EXTREME_TARGET_BLOCKED'
    | 'MEDICAL_CONSIDERATIONS'
    | 'SEX_NEUTRAL_BMR_ESTIMATE';
  severity: 'info' | 'warning' | 'caution';
  message: string;
}

export interface MacroTargets {
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

export interface BodyCompositionEstimate {
  bodyFatPct: number;
  bodyFatMethod: 'user_reported' | 'us_navy_tape' | 'deurenberg_bmi';
  fatMassKg: number;
  leanBodyMassKg: number;
  estimatedSkeletalMuscleKg: number;
  muscleToFatRatio: number | null;
  estimatedBoneMassKg: number;
  estimatedMetabolicAgeYears: number;
  waistToHeightRatio: number | null;
  waistToHeightLabel: string | null;
  waistToHipRatio: number | null;
  waistToHipLabel: string | null;
  uncertaintyNote: string;
  disclaimer: string;
}

export interface AsianBmiScreening {
  value: number;
  category: 'underweight' | 'normal' | 'overweight' | 'obese';
  label: string;
  healthyRangeMinKg: number;
  healthyRangeMaxKg: number;
  guidelineSource: string;
}

export interface HealthCalculationResult {
  version: string;
  calculatedAt: string;
  inputs: {
    ageYears: number;
    biologicalSex: BiologicalSex;
    heightCm: number;
    weightKg: number;
    targetWeightKg: number;
    activityLevel: ActivityLevel;
    primaryGoal: HealthGoal;
    pregnancyOrNursing: boolean;
    healthConsiderations: string[];
  };
  bmi: {
    value: number;
    category: BmiCategory;
    label: string;
    healthyRangeMinKg: number;
    healthyRangeMaxKg: number;
    limitations: string;
  };
  asianBmi?: AsianBmiScreening;
  bmr: {
    valueKcal: number;
    formula: string;
  };
  tdee: {
    valueKcal: number;
    activityMultiplier: number;
  };
  calories: {
    maintenanceKcal: number;
    targetKcal: number;
    dailyAdjustmentKcal: number;
    safetyFloorApplied: boolean;
    guidanceNote: string;
  };
  macros: MacroTargets;
  bodyComposition?: BodyCompositionEstimate;
  safetyFlags: SafetyFlag[];
}

export interface HealthCalculationHistoryEntry {
  id: string;
  version: string;
  bmi: number;
  bmiCategory: BmiCategory;
  bmrKcal: number;
  tdeeKcal: number;
  targetKcal: number;
  weightKg: number;
  heightCm: number;
  calculatedAt: string;
}

export const customCalorieAdjustmentSchema = z.object({
  targetCaloriesOverride: z.number().int().min(1200).max(5500).nullable().optional(),
});
export type CustomCalorieAdjustmentInput = z.infer<typeof customCalorieAdjustmentSchema>;

// ---------------------------------------------------------------------------
// Weight Logs & Body Measurements
// ---------------------------------------------------------------------------

export const createWeightLogSchema = z.object({
  weightKg: z.number().min(25, 'Minimum 25 kg').max(350, 'Maximum 350 kg'),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  note: z.string().trim().max(300).optional(),
  source: ProvenanceSourceEnum.default('manual'),
});
export type CreateWeightLogInput = z.infer<typeof createWeightLogSchema>;

export const updateWeightLogSchema = z.object({
  weightKg: z.number().min(25).max(350).optional(),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  note: z.string().trim().max(300).optional(),
});
export type UpdateWeightLogInput = z.infer<typeof updateWeightLogSchema>;

export interface WeightLogDto {
  id: string;
  userId: string;
  weightKg: number;
  bmiAtEntry?: number;
  loggedAt: string;
  dateLocal: string;
  note: string;
  source: z.infer<typeof ProvenanceSourceEnum>;
  createdAt: string;
  updatedAt: string;
}

export interface WeightTrendPoint {
  dateLocal: string;
  weightKg: number;
  movingAvg7d: number;
  bmi?: number;
}

export interface WeightPeriodAverage {
  period: string;
  avgWeightKg: number;
  minWeightKg: number;
  maxWeightKg: number;
  entriesCount: number;
}

export interface PlateauAnalysis {
  status: 'insufficient_data' | 'on_track' | 'plateau_possible' | 'moving_away';
  message: string;
  recentAvgKg?: number;
  previousAvgKg?: number;
  deltaKg?: number;
  windowDays: number;
}

export interface WeightProgressScenario {
  label: string;
  weeklyChangeKg: number;
  estimatedWeeks: number;
  estimatedDateIso: string;
  rangeNote: string;
}

export interface WeightSummaryDto {
  startingWeightKg: number | null;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  totalChangeKg: number | null;
  remainingKg: number | null;
  goalCompletionPct: number | null;
  entriesCount: number;
  trend: WeightTrendPoint[];
  weeklyAverages: WeightPeriodAverage[];
  monthlyAverages: WeightPeriodAverage[];
  plateau: PlateauAnalysis;
  scenarios: WeightProgressScenario[];
  disclaimer: string;
}

export const createBodyMeasurementSchema = z.object({
  waistCm: z.number().min(40).max(220).optional(),
  chestCm: z.number().min(45).max(220).optional(),
  hipCm: z.number().min(50).max(220).optional(),
  armCm: z.number().min(15).max(90).optional(),
  thighCm: z.number().min(25).max(120).optional(),
  neckCm: z.number().min(20).max(70).optional(),
  bodyFatPct: z.number().min(3).max(65).optional(),
  note: z.string().trim().max(300).optional(),
  recordedAt: z.string().datetime({ offset: true }).optional(),
  source: ProvenanceSourceEnum.default('manual'),
});
export type CreateBodyMeasurementInput = z.infer<typeof createBodyMeasurementSchema>;

export interface BodyMeasurementDto {
  id: string;
  userId: string;
  waistCm?: number;
  chestCm?: number;
  hipCm?: number;
  armCm?: number;
  thighCm?: number;
  neckCm?: number;
  bodyFatPct?: number;
  note: string;
  recordedAt: string;
  dateLocal: string;
  source: z.infer<typeof ProvenanceSourceEnum>;
  createdAt: string;
}
