import { Injectable } from '@nestjs/common';
import {
  HEALTH_CALC_VERSION,
  type ActivityLevel,
  type AsianBmiScreening,
  type BiologicalSex,
  type BmiCategory,
  type BodyCompositionEstimate,
  type HealthCalculationResult,
  type HealthGoal,
  type SafetyFlag,
} from '@fitmind/shared';

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extremely_active: 1.9,
};

export const BMI_LIMITATIONS =
  'BMI is a population screening metric based only on height and weight. It does not directly measure body fat, muscle mass, bone density, fat distribution, or ethnic/regional variations.';

export interface CalculateHealthMetricsInput {
  dateOfBirth: string; // YYYY-MM-DD
  biologicalSex: BiologicalSex;
  heightCm: number;
  currentWeightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  goals: HealthGoal[];
  pregnancyOrNursing?: boolean;
  healthConsiderations?: string[];
  targetCaloriesOverride?: number | null;
  measurements?: {
    waistCm?: number;
    neckCm?: number;
    hipCm?: number;
    bodyFatPct?: number;
  };
  now?: Date;
}

@Injectable()
export class HealthCalculationService {
  calculateAgeYears(dateOfBirth: string, now: Date = new Date()): number {
    const [year, month, day] = dateOfBirth.split('-').map(Number);
    let age = now.getUTCFullYear() - year;
    const m = now.getUTCMonth() + 1 - month;
    if (m < 0 || (m === 0 && now.getUTCDate() < day)) {
      age -= 1;
    }
    return Math.max(0, age);
  }

  calculateBmi(weightKg: number, heightCm: number) {
    const heightM = heightCm / 100;
    const raw = weightKg / (heightM * heightM);
    const value = Math.round(raw * 10) / 10;

    let category: BmiCategory;
    let label: string;
    if (raw < 18.5) {
      category = 'underweight';
      label = 'Underweight';
    } else if (raw < 25) {
      category = 'normal';
      label = 'Healthy range';
    } else if (raw < 30) {
      category = 'overweight';
      label = 'Overweight';
    } else if (raw < 35) {
      category = 'obesity_class_1';
      label = 'Obesity (Class I)';
    } else if (raw < 40) {
      category = 'obesity_class_2';
      label = 'Obesity (Class II)';
    } else {
      category = 'obesity_class_3';
      label = 'Obesity (Class III)';
    }

    const healthyRangeMinKg = Math.round(18.5 * heightM * heightM * 10) / 10;
    const healthyRangeMaxKg = Math.round(24.9 * heightM * heightM * 10) / 10;

    return {
      value,
      category,
      label,
      healthyRangeMinKg,
      healthyRangeMaxKg,
      limitations: BMI_LIMITATIONS,
    };
  }

  calculateAsianBmi(weightKg: number, heightCm: number): AsianBmiScreening {
    const heightM = heightCm / 100;
    const raw = weightKg / (heightM * heightM);
    const value = Math.round(raw * 10) / 10;

    let category: AsianBmiScreening['category'];
    let label: string;
    if (raw < 18.5) {
      category = 'underweight';
      label = 'Underweight';
    } else if (raw < 23.0) {
      category = 'normal';
      label = 'Healthy (Asian cutoff)';
    } else if (raw < 27.5) {
      category = 'overweight';
      label = 'Increased risk / Overweight';
    } else {
      category = 'obese';
      label = 'High risk / Obese';
    }

    return {
      value,
      category,
      label,
      healthyRangeMinKg: Math.round(18.5 * heightM * heightM * 10) / 10,
      healthyRangeMaxKg: Math.round(22.9 * heightM * heightM * 10) / 10,
      guidelineSource: 'WHO Asia-Pacific / ICMR-NIN',
    };
  }

  calculateMifflinStJeorBmr(
    weightKg: number,
    heightCm: number,
    ageYears: number,
    sex: BiologicalSex,
  ): { valueKcal: number; formula: string } {
    const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
    if (sex === 'male') {
      return {
        valueKcal: Math.round(base + 5),
        formula: 'Mifflin-St Jeor (Male: 10W + 6.25H − 5A + 5)',
      };
    }
    if (sex === 'female') {
      return {
        valueKcal: Math.round(base - 161),
        formula: 'Mifflin-St Jeor (Female: 10W + 6.25H − 5A − 161)',
      };
    }
    // Midpoint estimate when biological sex is not provided
    return {
      valueKcal: Math.round(base - 78),
      formula: 'Mifflin-St Jeor (Neutral midpoint estimate)',
    };
  }

  /**
   * Deterministic body composition & metabolic age estimates.
   * Explicitly labeled as formula estimates (NOT clinical DEXA/BIA scans).
   */
  calculateBodyComposition(params: {
    weightKg: number;
    heightCm: number;
    ageYears: number;
    sex: BiologicalSex;
    bmiValue: number;
    bmrKcal: number;
    measurements?: CalculateHealthMetricsInput['measurements'];
  }): BodyCompositionEstimate {
    const { weightKg, heightCm, ageYears, sex, bmiValue, bmrKcal, measurements } = params;
    const isMale = sex === 'male';
    const isFemale = sex === 'female';

    let bodyFatPct: number;
    let bodyFatMethod: BodyCompositionEstimate['bodyFatMethod'];
    let uncertaintyNote: string;

    if (typeof measurements?.bodyFatPct === 'number' && measurements.bodyFatPct >= 3 && measurements.bodyFatPct <= 65) {
      bodyFatPct = Math.round(measurements.bodyFatPct * 10) / 10;
      bodyFatMethod = 'user_reported';
      uncertaintyNote = 'Using your logged body fat measurement directly.';
    } else if (
      typeof measurements?.waistCm === 'number' &&
      typeof measurements?.neckCm === 'number' &&
      isMale &&
      measurements.waistCm > measurements.neckCm
    ) {
      // US Navy circumference formula (Male, cm)
      const val =
        495 /
          (1.0324 -
            0.19077 * Math.log10(measurements.waistCm - measurements.neckCm) +
            0.15456 * Math.log10(heightCm)) -
        450;
      bodyFatPct = Math.round(Math.min(60, Math.max(4, val)) * 10) / 10;
      bodyFatMethod = 'us_navy_tape';
      uncertaintyNote = 'US Navy tape formula estimate (+/- 3-4% typical margin).';
    } else if (
      typeof measurements?.waistCm === 'number' &&
      typeof measurements?.neckCm === 'number' &&
      typeof measurements?.hipCm === 'number' &&
      isFemale &&
      measurements.waistCm + measurements.hipCm > measurements.neckCm
    ) {
      // US Navy circumference formula (Female, cm)
      const val =
        495 /
          (1.29579 -
            0.35004 * Math.log10(measurements.waistCm + measurements.hipCm - measurements.neckCm) +
            0.221 * Math.log10(heightCm)) -
        450;
      bodyFatPct = Math.round(Math.min(60, Math.max(10, val)) * 10) / 10;
      bodyFatMethod = 'us_navy_tape';
      uncertaintyNote = 'US Navy tape formula estimate (+/- 3-4% typical margin).';
    } else {
      // Deurenberg BMI-based population equation
      const sexFactor = isMale ? 1 : isFemale ? 0 : 0.5;
      const val = 1.2 * bmiValue + 0.23 * ageYears - 10.8 * sexFactor - 5.4;
      bodyFatPct = Math.round(Math.min(60, Math.max(6, val)) * 10) / 10;
      bodyFatMethod = 'deurenberg_bmi';
      uncertaintyNote = 'BMI-based Deurenberg estimate (+/- 4-5%). Log waist/neck/hip tape measurements for better accuracy.';
    }

    const fatMassKg = Math.round(((weightKg * bodyFatPct) / 100) * 10) / 10;
    const leanBodyMassKg = Math.round(Math.max(1, weightKg - fatMassKg) * 10) / 10;
    // Reference skeletal muscle share of fat-free mass (Janssen et al. broad adult reference range)
    const muscleShare = isMale ? 0.54 : isFemale ? 0.48 : 0.51;
    const estimatedSkeletalMuscleKg = Math.round(leanBodyMassKg * muscleShare * 10) / 10;
    const muscleToFatRatio = fatMassKg > 0.5 ? Math.round((estimatedSkeletalMuscleKg / fatMassKg) * 100) / 100 : null;
    // Broad adult reference bone mineral mass heuristic (~4.5% male / ~4.0% female of LBM — NOT bone density!)
    const boneShare = isMale ? 0.045 : isFemale ? 0.04 : 0.0425;
    const estimatedBoneMassKg = Math.round(leanBodyMassKg * boneShare * 10) / 10;

    // Metabolic age estimate: compare user's BMR vs reference Mifflin-St Jeor BMR adjusted for healthy BMI weight
    const heightM = heightCm / 100;
    const refHealthyWeight = 22.0 * heightM * heightM;
    const sexOffset = isMale ? 5 : isFemale ? -161 : -78;
    const expectedBmrAtSameAge = 10 * refHealthyWeight + 6.25 * heightCm - 5 * ageYears + sexOffset;
    const deltaBmr = expectedBmrAtSameAge - bmrKcal;
    // Approximate metabolic age offset (gentle wellness heuristic, clamped safely to [18, 90])
    const bodyFatNorm = isMale ? 19 : isFemale ? 27 : 23;
    const ageOffset = Math.round((bodyFatPct - bodyFatNorm) * 0.45 + deltaBmr / 140);
    const estimatedMetabolicAgeYears = Math.min(90, Math.max(18, Math.round(ageYears + ageOffset)));

    // Waist-to-Height Ratio (WHtR) & Waist-to-Hip Ratio (WHR) from logged tape measurements
    const waistToHeightRatio =
      typeof measurements?.waistCm === 'number' && heightCm > 0
        ? Math.round((measurements.waistCm / heightCm) * 100) / 100
        : null;
    const waistToHeightLabel =
      waistToHeightRatio == null
        ? null
        : waistToHeightRatio < 0.5
          ? 'Healthy (< 0.50)'
          : waistToHeightRatio < 0.6
            ? 'Increased central risk (0.50-0.59)'
            : 'Elevated central risk (>= 0.60)';

    const waistToHipRatio =
      typeof measurements?.waistCm === 'number' &&
      typeof measurements?.hipCm === 'number' &&
      measurements.hipCm > 0
        ? Math.round((measurements.waistCm / measurements.hipCm) * 100) / 100
        : null;
    const whrCutoff = isFemale ? 0.85 : 0.9;
    const waistToHipLabel =
      waistToHipRatio == null
        ? null
        : waistToHipRatio <= whrCutoff
          ? `Lower risk (<= ${whrCutoff})`
          : `Higher risk (> ${whrCutoff})`;

    return {
      bodyFatPct,
      bodyFatMethod,
      fatMassKg,
      leanBodyMassKg,
      estimatedSkeletalMuscleKg,
      muscleToFatRatio,
      estimatedBoneMassKg,
      estimatedMetabolicAgeYears,
      waistToHeightRatio,
      waistToHeightLabel,
      waistToHipRatio,
      waistToHipLabel,
      uncertaintyNote,
      disclaimer:
        'Body fat %, skeletal muscle, bone mass, and metabolic age are formula-based wellness estimates — not clinical DEXA, BIA, or bone-density scan measurements.',
    };
  }

  calculate(input: CalculateHealthMetricsInput): HealthCalculationResult {
    const now = input.now ?? new Date();
    const ageYears = this.calculateAgeYears(input.dateOfBirth, now);
    const primaryGoal: HealthGoal = input.goals[0] ?? 'maintain_weight';
    const pregnancyOrNursing = Boolean(input.pregnancyOrNursing);
    const healthConsiderations = input.healthConsiderations ?? [];
    const safetyFlags: SafetyFlag[] = [];

    const bmi = this.calculateBmi(input.currentWeightKg, input.heightCm);
    const asianBmi = this.calculateAsianBmi(input.currentWeightKg, input.heightCm);
    const bmr = this.calculateMifflinStJeorBmr(
      input.currentWeightKg,
      input.heightCm,
      ageYears,
      input.biologicalSex,
    );

    const activityMultiplier = ACTIVITY_MULTIPLIERS[input.activityLevel] ?? 1.2;
    const tdeeKcal = Math.round(bmr.valueKcal * activityMultiplier);
    const maintenanceKcal = tdeeKcal;

    if (input.biologicalSex === 'prefer_not_to_say') {
      safetyFlags.push({
        code: 'SEX_NEUTRAL_BMR_ESTIMATE',
        severity: 'info',
        message:
          'BMR uses a neutral midpoint constant because biological sex was not provided.',
      });
    }

    if (ageYears < 18) {
      safetyFlags.push({
        code: 'UNDERAGE_GUIDANCE',
        severity: 'caution',
        message:
          'Users under 18 should not follow automated calorie deficits. Focus on balanced nutrition and consult a pediatrician or dietitian.',
      });
    }

    if (pregnancyOrNursing) {
      safetyFlags.push({
        code: 'PREGNANCY_OR_NURSING',
        severity: 'caution',
        message:
          'Weight-loss deficits are disabled during pregnancy or nursing. Please work with your doctor or registered dietitian for personalized energy needs.',
      });
    }

    if (bmi.value < 18.5) {
      safetyFlags.push({
        code: 'LOW_BMI_CAUTION',
        severity: 'warning',
        message:
          'Your BMI is below the typical adult reference range (18.5–24.9). Automated weight-loss deficits are paused; consider consulting a healthcare professional.',
      });
    }

    if (bmi.value >= 35) {
      safetyFlags.push({
        code: 'HIGH_BMI_MEDICAL_CHECK',
        severity: 'info',
        message:
          'Consider periodic check-ins with a physician or registered dietitian alongside steady lifestyle changes.',
      });
    }

    if (healthConsiderations.length > 0) {
      safetyFlags.push({
        code: 'MEDICAL_CONSIDERATIONS',
        severity: 'warning',
        message: `You noted health considerations (${healthConsiderations.join(', ')}). Confirm calorie and macro targets with your clinician.`,
      });
    }

    // Determine safe clinical minimum calorie floor
    const minCalorieFloor =
      input.biologicalSex === 'male' ? 1500 : input.biologicalSex === 'female' ? 1200 : 1350;

    let dailyAdjustmentKcal = 0;
    let guidanceNote = 'Maintenance target to support energy balance and performance.';
    let safetyFloorApplied = false;

    const deficitBlocked = ageYears < 18 || pregnancyOrNursing || bmi.value < 18.5;

    if (input.goals.includes('weight_loss') || input.targetWeightKg < input.currentWeightKg - 0.5) {
      if (deficitBlocked) {
        dailyAdjustmentKcal = 0;
        guidanceNote = 'Automated calorie deficit paused for safety; showing estimated maintenance.';
        safetyFlags.push({
          code: 'EXTREME_TARGET_BLOCKED',
          severity: 'caution',
          message: 'Calorie deficit recommendations are safely held due to your profile flags.',
        });
      } else {
        // Conservative ~400–500 kcal deficit (~0.35–0.45 kg/week), capped at 22% of TDEE
        const desiredDeficit = Math.min(500, Math.round(tdeeKcal * 0.2));
        dailyAdjustmentKcal = -Math.max(250, desiredDeficit);
        guidanceNote =
          'Conservative sustainable deficit (~0.25–0.45 kg/week average) designed to protect lean mass and energy.';
      }
    } else if (
      input.goals.includes('weight_gain') ||
      input.goals.includes('muscle_gain') ||
      input.targetWeightKg > input.currentWeightKg + 0.5
    ) {
      dailyAdjustmentKcal = input.goals.includes('muscle_gain') ? 250 : 350;
      guidanceNote = 'Moderate surplus to support lean tissue gain with minimal excess fat gain.';
    }

    let targetKcal = maintenanceKcal + dailyAdjustmentKcal;

    // Optional manual override (still guarded against extreme deficits)
    if (typeof input.targetCaloriesOverride === 'number' && !deficitBlocked) {
      targetKcal = input.targetCaloriesOverride;
      dailyAdjustmentKcal = targetKcal - maintenanceKcal;
      guidanceNote = 'Using your customized calorie target (guarded by safety floors).';
    }

    if (targetKcal < minCalorieFloor) {
      targetKcal = minCalorieFloor;
      dailyAdjustmentKcal = targetKcal - maintenanceKcal;
      safetyFloorApplied = true;
      safetyFlags.push({
        code: 'DEFICIT_FLOOR_APPLIED',
        severity: 'warning',
        message: `Target was raised to the conservative safety floor (${minCalorieFloor} kcal/day) to avoid overly aggressive restriction.`,
      });
    }

    // Protein: ~1.6 g/kg of reference/target weight (clamped between 0.9–2.2 g/kg current)
    const refWeight = Math.min(
      input.currentWeightKg,
      Math.max(bmi.healthyRangeMinKg, input.targetWeightKg),
    );
    const proteinPerKg = input.goals.includes('muscle_gain') ? 1.8 : 1.5;
    const rawProteinG = Math.round(
      Math.max(input.currentWeightKg * 1.0, Math.min(refWeight * proteinPerKg, input.currentWeightKg * 2.0)),
    );
    const proteinG = Math.min(rawProteinG, Math.round((targetKcal * 0.35) / 4));

    // Fat: ~28% of target calories (minimum 0.6 g/kg floor)
    const fatG = Math.max(
      Math.round(input.currentWeightKg * 0.6),
      Math.round((targetKcal * 0.28) / 9),
    );

    const remainingKcal = Math.max(0, targetKcal - proteinG * 4 - fatG * 9);
    const carbsG = Math.round(remainingKcal / 4);
    const fiberG = Math.round(Math.max(25, (targetKcal / 1000) * 14));

    const totalMacroKcal = Math.max(1, proteinG * 4 + carbsG * 4 + fatG * 9);

    const bodyComposition = this.calculateBodyComposition({
      weightKg: input.currentWeightKg,
      heightCm: input.heightCm,
      ageYears,
      sex: input.biologicalSex,
      bmiValue: bmi.value,
      bmrKcal: bmr.valueKcal,
      measurements: input.measurements,
    });

    return {
      version: HEALTH_CALC_VERSION,
      calculatedAt: now.toISOString(),
      inputs: {
        ageYears,
        biologicalSex: input.biologicalSex,
        heightCm: input.heightCm,
        weightKg: input.currentWeightKg,
        targetWeightKg: input.targetWeightKg,
        activityLevel: input.activityLevel,
        primaryGoal,
        pregnancyOrNursing,
        healthConsiderations,
      },
      bmi,
      asianBmi,
      bmr,
      tdee: {
        valueKcal: tdeeKcal,
        activityMultiplier,
      },
      calories: {
        maintenanceKcal,
        targetKcal,
        dailyAdjustmentKcal,
        safetyFloorApplied,
        guidanceNote,
      },
      macros: {
        proteinG,
        carbsG,
        fatG,
        fiberG,
        proteinPct: Math.round(((proteinG * 4) / totalMacroKcal) * 100),
        carbsPct: Math.round(((carbsG * 4) / totalMacroKcal) * 100),
        fatPct: Math.round(((fatG * 9) / totalMacroKcal) * 100),
      },
      bodyComposition,
      safetyFlags,
    };
  }
}
