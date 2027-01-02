import { HealthCalculationService } from '../src/modules/health/health-calculation.service';

describe('HealthCalculationService (Deterministic Unit Tests)', () => {
  const service = new HealthCalculationService();
  const fixedNow = new Date('2027-01-01T00:00:00.000Z');

  it('computes accurate BMI and healthy adult reference range', () => {
    const bmi = service.calculateBmi(75, 175);
    expect(bmi.value).toBe(24.5);
    expect(bmi.category).toBe('normal');
    expect(bmi.healthyRangeMinKg).toBeCloseTo(56.7, 1);
    expect(bmi.healthyRangeMaxKg).toBeCloseTo(76.3, 1);
    expect(bmi.limitations).toContain('muscle mass');
  });

  it('computes Mifflin-St Jeor BMR accurately for male and female', () => {
    // Male: 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
    const male = service.calculateMifflinStJeorBmr(80, 180, 30, 'male');
    expect(male.valueKcal).toBe(1780);

    // Female: 10*60 + 6.25*165 - 5*28 - 161 = 600 + 1031.25 - 140 - 161 = 1330.25 -> 1330
    const female = service.calculateMifflinStJeorBmr(60, 165, 28, 'female');
    expect(female.valueKcal).toBe(1330);
  });

  it('applies conservative deficit and never drops below safety floor', () => {
    const result = service.calculate({
      dateOfBirth: '1997-01-01',
      biologicalSex: 'female',
      heightCm: 155,
      currentWeightKg: 54,
      targetWeightKg: 48,
      activityLevel: 'sedentary',
      goals: ['weight_loss'],
      now: fixedNow,
    });

    expect(result.calories.targetKcal).toBeGreaterThanOrEqual(1200);
    expect(result.version).toBe('v1.0.0');
    expect(result.macros.proteinG + result.macros.carbsG + result.macros.fatG).toBeGreaterThan(0);
  });

  it('blocks automated weight-loss deficits during pregnancy/nursing', () => {
    const result = service.calculate({
      dateOfBirth: '1995-06-15',
      biologicalSex: 'female',
      heightCm: 162,
      currentWeightKg: 72,
      targetWeightKg: 62,
      activityLevel: 'lightly_active',
      goals: ['weight_loss'],
      pregnancyOrNursing: true,
      now: fixedNow,
    });

    expect(result.calories.dailyAdjustmentKcal).toBe(0);
    expect(result.calories.targetKcal).toBe(result.calories.maintenanceKcal);
    expect(result.safetyFlags.some((f) => f.code === 'PREGNANCY_OR_NURSING')).toBe(true);
    expect(result.safetyFlags.some((f) => f.code === 'EXTREME_TARGET_BLOCKED')).toBe(true);
  });

  it('blocks deficits for underage users and low BMI', () => {
    const teen = service.calculate({
      dateOfBirth: '2012-05-01',
      biologicalSex: 'male',
      heightCm: 165,
      currentWeightKg: 70,
      targetWeightKg: 60,
      activityLevel: 'moderately_active',
      goals: ['weight_loss'],
      now: fixedNow,
    });
    expect(teen.safetyFlags.some((f) => f.code === 'UNDERAGE_GUIDANCE')).toBe(true);
    expect(teen.calories.dailyAdjustmentKcal).toBe(0);

    const lowBmi = service.calculate({
      dateOfBirth: '1995-01-01',
      biologicalSex: 'female',
      heightCm: 170,
      currentWeightKg: 50,
      targetWeightKg: 48,
      activityLevel: 'lightly_active',
      goals: ['weight_loss'],
      now: fixedNow,
    });
    expect(lowBmi.bmi.category).toBe('underweight');
    expect(lowBmi.safetyFlags.some((f) => f.code === 'LOW_BMI_CAUTION')).toBe(true);
    expect(lowBmi.calories.dailyAdjustmentKcal).toBe(0);
  });

  it('flags neutral BMR midpoint and medical considerations cleanly', () => {
    const result = service.calculate({
      dateOfBirth: '1992-03-10',
      biologicalSex: 'prefer_not_to_say',
      heightCm: 172,
      currentWeightKg: 82,
      targetWeightKg: 74,
      activityLevel: 'moderately_active',
      goals: ['weight_loss'],
      healthConsiderations: ['thyroid'],
      now: fixedNow,
    });

    expect(result.safetyFlags.some((f) => f.code === 'SEX_NEUTRAL_BMR_ESTIMATE')).toBe(true);
    expect(result.safetyFlags.some((f) => f.code === 'MEDICAL_CONSIDERATIONS')).toBe(true);
  });

  it('computes honest body composition estimates (Deurenberg BMI & US Navy tape upgrade)', () => {
    const bmiEst = service.calculate({
      dateOfBirth: '1995-01-01',
      biologicalSex: 'male',
      heightCm: 178,
      currentWeightKg: 82,
      targetWeightKg: 75,
      activityLevel: 'moderately_active',
      goals: ['weight_loss'],
      now: fixedNow,
    });
    expect(bmiEst.bodyComposition?.bodyFatMethod).toBe('deurenberg_bmi');
    expect(bmiEst.bodyComposition!.leanBodyMassKg + bmiEst.bodyComposition!.fatMassKg).toBeCloseTo(82, 0);
    expect(bmiEst.bodyComposition!.estimatedSkeletalMuscleKg).toBeGreaterThan(25);
    expect(bmiEst.bodyComposition!.estimatedBoneMassKg).toBeGreaterThan(2);
    expect(bmiEst.bodyComposition!.muscleToFatRatio).toBeGreaterThan(0);
    expect(bmiEst.bodyComposition!.estimatedMetabolicAgeYears).toBeGreaterThanOrEqual(18);
    expect(bmiEst.bodyComposition!.disclaimer).toMatch(/not clinical DEXA/i);

    const tapeEst = service.calculate({
      dateOfBirth: '1995-01-01',
      biologicalSex: 'male',
      heightCm: 178,
      currentWeightKg: 82,
      targetWeightKg: 75,
      activityLevel: 'moderately_active',
      goals: ['weight_loss'],
      measurements: { waistCm: 90, neckCm: 39 },
      now: fixedNow,
    });
    expect(tapeEst.bodyComposition?.bodyFatMethod).toBe('us_navy_tape');
    expect(tapeEst.bodyComposition!.bodyFatPct).toBeGreaterThan(8);
    expect(tapeEst.bodyComposition!.bodyFatPct).toBeLessThan(35);
  });
});
