import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Param,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  createHealthObservationSchema,
  type CreateHealthObservationInput,
  type HealthMetricDefinitionDto,
  type HealthObservationDto,
  type HealthReferenceRangeDto,
  type InterpretationFlag,
  type MetricDomain,
  type ReferencePopulation,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { User, UserDocument } from '../users/schemas/user.schema';

// ---------------------------------------------------------------------------
// Mongoose Schemas
// ---------------------------------------------------------------------------

@Schema({ collection: 'health_metric_definitions', timestamps: true })
export class HealthMetricDefinition {
  _id: Types.ObjectId;
  @Prop({ required: true, unique: true, index: true }) key: string;
  @Prop({ required: true }) label: string;
  @Prop({ type: String, required: true, index: true }) domain: MetricDomain;
  @Prop({ required: true }) unit: string;
  @Prop({ type: String, required: true, default: 'number' }) valueType: 'number' | 'text';
  @Prop({ default: false }) sensitiveConsentRequired: boolean;
  @Prop({ default: false }) isLabMeasured: boolean;
  @Prop({ required: true }) description: string;
}
export type HealthMetricDefinitionDocument = HydratedDocument<HealthMetricDefinition>;
export const HealthMetricDefinitionSchema = SchemaFactory.createForClass(HealthMetricDefinition);

@Schema({ collection: 'health_reference_ranges', timestamps: true })
export class HealthReferenceRange {
  _id: Types.ObjectId;
  @Prop({ required: true, index: true }) metricKey: string;
  @Prop({ type: String, required: true }) population: ReferencePopulation;
  @Prop({ required: true }) unit: string;
  @Prop({ type: Number, default: null }) lowNormal: number | null;
  @Prop({ type: Number, default: null }) highNormal: number | null;
  @Prop({ type: Number, default: null }) borderlineHigh: number | null;
  @Prop({ required: true }) guidelineSource: string;
  @Prop({ required: true }) guidelineVersion: string;
  @Prop({ required: true }) effectiveDate: string;
  @Prop({ required: true }) limitations: string;
}
export type HealthReferenceRangeDocument = HydratedDocument<HealthReferenceRange>;
export const HealthReferenceRangeSchema = SchemaFactory.createForClass(HealthReferenceRange);
HealthReferenceRangeSchema.index({ metricKey: 1, population: 1, guidelineVersion: 1 }, { unique: true });

@Schema({ collection: 'health_observations', timestamps: true })
export class HealthObservation {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true, index: true }) metricKey: string;
  @Prop({ required: true }) label: string;
  @Prop({ type: String, required: true, index: true }) domain: MetricDomain;
  @Prop({ type: Number, default: null }) valueNumeric: number | null;
  @Prop({ type: String, default: null }) valueText: string | null;
  @Prop({ required: true }) unit: string;
  @Prop({ type: Date, required: true, index: true }) observedAt: Date;
  @Prop({ required: true }) dateLocal: string;
  @Prop({ type: String, required: true, default: 'manual' })
  source: HealthObservationDto['source'];
  @Prop({ type: String, default: '' }) note: string;
  @Prop({ type: String, required: true, default: 'not_applicable' })
  interpretation: InterpretationFlag;
  @Prop({ type: SchemaTypes.Mixed, default: null })
  referenceSnapshot: HealthObservationDto['referenceSnapshot'];
  @Prop({ default: 1 }) schemaVersion: number;
  createdAt: Date;
}
export type HealthObservationDocument = HydratedDocument<HealthObservation>;
export const HealthObservationSchema = SchemaFactory.createForClass(HealthObservation);
HealthObservationSchema.index({ userId: 1, metricKey: 1, observedAt: -1 });

// ---------------------------------------------------------------------------
// Authoritative Seed Catalog (WHO, South Asian BMI, ADA, AHA, KDIGO, ICMR-NIN)
// ---------------------------------------------------------------------------

const SEED_METRICS: HealthMetricDefinitionDto[] = [
  // Body Composition
  { key: 'bmi', label: 'BMI (WHO General)', domain: 'body_composition', unit: 'kg/m2', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Body Mass Index screening score (height/weight ratio).' },
  { key: 'bmi_south_asian', label: 'BMI (Asian / South Asian Threshold)', domain: 'body_composition', unit: 'kg/m2', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Lower cardio-metabolic risk cutoffs for Asian/South Asian adults.' },
  { key: 'waist_to_height_ratio', label: 'Waist-to-Height Ratio', domain: 'body_composition', unit: 'ratio', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Central adiposity screening indicator (< 0.5 general adult target).' },
  { key: 'waist_to_hip_ratio', label: 'Waist-to-Hip Ratio', domain: 'body_composition', unit: 'ratio', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Distribution of abdominal vs hip circumference.' },
  { key: 'body_fat_pct', label: 'Body Fat % (Measured / Scan)', domain: 'body_composition', unit: '%', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Measured body fat percentage from DEXA/BIA/calipers (not inferred from weight).' },
  { key: 'visceral_fat_est', label: 'Visceral Fat Level', domain: 'body_composition', unit: 'score', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Smart-scale or scan visceral fat index.' },
  // Cardiovascular
  { key: 'systolic_bp', label: 'Systolic Blood Pressure', domain: 'cardiovascular', unit: 'mmHg', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Top blood pressure reading at rest.' },
  { key: 'diastolic_bp', label: 'Diastolic Blood Pressure', domain: 'cardiovascular', unit: 'mmHg', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Bottom blood pressure reading at rest.' },
  { key: 'resting_hr', label: 'Resting Heart Rate', domain: 'cardiovascular', unit: 'bpm', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Resting heart beats per minute.' },
  { key: 'hrv_ms', label: 'Heart Rate Variability (HRV)', domain: 'cardiovascular', unit: 'ms', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Wearable RMSSD heart-rate variability measurement.' },
  { key: 'spo2_pct', label: 'Oxygen Saturation (SpO2)', domain: 'cardiovascular', unit: '%', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Blood oxygen saturation percentage.' },
  { key: 'vo2_max', label: 'VO2 Max Estimate', domain: 'cardiovascular', unit: 'ml/kg/min', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: false, description: 'Cardiorespiratory fitness estimate.' },
  // Metabolic
  { key: 'fasting_glucose', label: 'Fasting Blood Glucose', domain: 'metabolic', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Blood glucose after 8-12 hours fasting.' },
  { key: 'post_meal_glucose', label: 'Post-Meal Blood Glucose (2h)', domain: 'metabolic', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Blood glucose 2 hours after a meal.' },
  { key: 'hba1c', label: 'HbA1c', domain: 'metabolic', unit: '%', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Average blood glucose over ~2-3 months.' },
  { key: 'fasting_insulin', label: 'Fasting Insulin', domain: 'metabolic', unit: 'uIU/mL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Laboratory fasting serum insulin level.' },
  { key: 'uric_acid', label: 'Serum Uric Acid', domain: 'metabolic', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Blood uric acid level.' },
  // Lipid Profile
  { key: 'total_cholesterol', label: 'Total Cholesterol', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Combined serum cholesterol.' },
  { key: 'ldl_cholesterol', label: 'LDL Cholesterol', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Low-density lipoprotein cholesterol.' },
  { key: 'hdl_cholesterol', label: 'HDL Cholesterol', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'High-density lipoprotein cholesterol.' },
  { key: 'triglycerides', label: 'Triglycerides', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Fasting serum triglycerides.' },
  { key: 'non_hdl_cholesterol', label: 'Non-HDL Cholesterol', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Total cholesterol minus HDL cholesterol.' },
  { key: 'apob', label: 'ApoB', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Apolipoprotein B atherogenic particle marker.' },
  { key: 'lipoprotein_a', label: 'Lipoprotein(a)', domain: 'lipid_profile', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Genetically influenced cardiovascular lipid marker.' },
  // Kidney
  { key: 'creatinine', label: 'Serum Creatinine', domain: 'kidney', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Kidney filtration marker.' },
  { key: 'egfr', label: 'eGFR', domain: 'kidney', unit: 'mL/min/1.73m2', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Estimated glomerular filtration rate.' },
  { key: 'bun', label: 'Blood Urea Nitrogen (BUN)', domain: 'kidney', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Kidney/protein metabolism marker.' },
  { key: 'uacr', label: 'Urine Albumin-to-Creatinine Ratio', domain: 'kidney', unit: 'mg/g', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Early kidney screening indicator.' },
  { key: 'sodium', label: 'Serum Sodium', domain: 'kidney', unit: 'mEq/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Blood electrolyte sodium.' },
  { key: 'potassium', label: 'Serum Potassium', domain: 'kidney', unit: 'mEq/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Blood electrolyte potassium.' },
  // Liver
  { key: 'alt', label: 'ALT (SGPT)', domain: 'liver', unit: 'U/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Liver enzyme alanine aminotransferase.' },
  { key: 'ast', label: 'AST (SGOT)', domain: 'liver', unit: 'U/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Liver enzyme aspartate aminotransferase.' },
  { key: 'alp', label: 'ALP', domain: 'liver', unit: 'U/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Alkaline phosphatase enzyme.' },
  { key: 'ggt', label: 'GGT', domain: 'liver', unit: 'U/L', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Gamma-glutamyl transferase.' },
  { key: 'bilirubin_total', label: 'Total Bilirubin', domain: 'liver', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Total serum bilirubin.' },
  { key: 'albumin', label: 'Serum Albumin', domain: 'liver', unit: 'g/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Primary blood protein made by the liver.' },
  // Micronutrients (lab status)
  { key: 'vitamin_d', label: 'Vitamin D (25-OH)', domain: 'nutrition_micronutrient', unit: 'ng/mL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Lab-measured vitamin D status (distinct from dietary intake).' },
  { key: 'vitamin_b12', label: 'Vitamin B12', domain: 'nutrition_micronutrient', unit: 'pg/mL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Lab-measured serum vitamin B12.' },
  { key: 'iron_ferritin', label: 'Serum Ferritin', domain: 'nutrition_micronutrient', unit: 'ng/mL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Iron storage biomarker.' },
  { key: 'folate', label: 'Serum Folate', domain: 'nutrition_micronutrient', unit: 'ng/mL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Lab-measured folate level.' },
  { key: 'calcium', label: 'Serum Calcium', domain: 'nutrition_micronutrient', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Lab-measured blood calcium.' },
  { key: 'magnesium', label: 'Serum Magnesium', domain: 'nutrition_micronutrient', unit: 'mg/dL', valueType: 'number', sensitiveConsentRequired: false, isLabMeasured: true, description: 'Lab-measured blood magnesium.' },
  // Optional Sensitive: Reproductive Health & Health Records
  { key: 'cycle_length_days', label: 'Menstrual Cycle Length', domain: 'reproductive_health', unit: 'days', valueType: 'number', sensitiveConsentRequired: true, isLabMeasured: false, description: 'Optional private cycle length tracking (requires sensitive consent).' },
  { key: 'period_duration_days', label: 'Period Duration', domain: 'reproductive_health', unit: 'days', valueType: 'number', sensitiveConsentRequired: true, isLabMeasured: false, description: 'Optional private period duration tracking (requires sensitive consent).' },
  { key: 'medication_note', label: 'Medication Record', domain: 'health_records', unit: 'text', valueType: 'text', sensitiveConsentRequired: true, isLabMeasured: false, description: 'Optional private medication log (requires sensitive consent).' },
  { key: 'supplement_note', label: 'Supplement Record', domain: 'health_records', unit: 'text', valueType: 'text', sensitiveConsentRequired: true, isLabMeasured: false, description: 'Optional private supplement log (requires sensitive consent).' },
  { key: 'vaccination_note', label: 'Vaccination Record', domain: 'health_records', unit: 'text', valueType: 'text', sensitiveConsentRequired: true, isLabMeasured: false, description: 'Optional vaccination record (requires sensitive consent).' },
];

const SEED_RANGES: Array<Omit<HealthReferenceRangeDto, 'id'>> = [
  { metricKey: 'bmi', population: 'general_adult', unit: 'kg/m2', lowNormal: 18.5, highNormal: 24.9, borderlineHigh: 29.9, guidelineSource: 'WHO Adult BMI', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Does not distinguish lean muscle from fat mass.' },
  { metricKey: 'bmi_south_asian', population: 'south_asian_adult', unit: 'kg/m2', lowNormal: 18.5, highNormal: 22.9, borderlineHigh: 27.4, guidelineSource: 'WHO Asia-Pacific / ICMR-NIN', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Screening threshold only; interpret alongside waist circumference and labs.' },
  { metricKey: 'waist_to_height_ratio', population: 'general_adult', unit: 'ratio', lowNormal: null, highNormal: 0.49, borderlineHigh: 0.59, guidelineSource: 'NICE Screening Guidance', guidelineVersion: '2022', effectiveDate: '2022-01-01', limitations: 'General adult screening indicator, not a diagnosis.' },
  { metricKey: 'waist_to_hip_ratio', population: 'male_adult', unit: 'ratio', lowNormal: null, highNormal: 0.9, borderlineHigh: 0.95, guidelineSource: 'WHO Abdominal Obesity', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Population cutoff varies by ethnicity.' },
  { metricKey: 'waist_to_hip_ratio', population: 'female_adult', unit: 'ratio', lowNormal: null, highNormal: 0.85, borderlineHigh: 0.9, guidelineSource: 'WHO Abdominal Obesity', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Population cutoff varies by ethnicity.' },
  { metricKey: 'systolic_bp', population: 'general_adult', unit: 'mmHg', lowNormal: 90, highNormal: 119, borderlineHigh: 129, guidelineSource: 'AHA/ACC Blood Pressure', guidelineVersion: '2023', effectiveDate: '2023-01-01', limitations: 'Single readings fluctuate; confirm trends with a physician.' },
  { metricKey: 'diastolic_bp', population: 'general_adult', unit: 'mmHg', lowNormal: 60, highNormal: 79, borderlineHigh: 89, guidelineSource: 'AHA/ACC Blood Pressure', guidelineVersion: '2023', effectiveDate: '2023-01-01', limitations: 'Single readings fluctuate; confirm trends with a physician.' },
  { metricKey: 'resting_hr', population: 'general_adult', unit: 'bpm', lowNormal: 55, highNormal: 90, borderlineHigh: 100, guidelineSource: 'AHA Resting HR Reference', guidelineVersion: '2023', effectiveDate: '2023-01-01', limitations: 'Athletes may naturally sit lower than 55 bpm.' },
  { metricKey: 'spo2_pct', population: 'general_adult', unit: '%', lowNormal: 95, highNormal: 100, borderlineHigh: null, guidelineSource: 'General Adult Clinical Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Consumer pulse oximeters have measurement variance.' },
  { metricKey: 'fasting_glucose', population: 'general_adult', unit: 'mg/dL', lowNormal: 70, highNormal: 99, borderlineHigh: 125, guidelineSource: 'ADA Standards of Care', guidelineVersion: '2025', effectiveDate: '2025-01-01', limitations: 'Diagnostic interpretation requires a clinician and repeat testing.' },
  { metricKey: 'post_meal_glucose', population: 'general_adult', unit: 'mg/dL', lowNormal: 70, highNormal: 139, borderlineHigh: 199, guidelineSource: 'ADA Standards of Care', guidelineVersion: '2025', effectiveDate: '2025-01-01', limitations: 'Depends on meal composition and timing.' },
  { metricKey: 'hba1c', population: 'general_adult', unit: '%', lowNormal: 4.0, highNormal: 5.6, borderlineHigh: 6.4, guidelineSource: 'ADA Standards of Care', guidelineVersion: '2025', effectiveDate: '2025-01-01', limitations: 'Anemia or hemoglobin variants can affect HbA1c.' },
  { metricKey: 'total_cholesterol', population: 'general_adult', unit: 'mg/dL', lowNormal: null, highNormal: 199, borderlineHigh: 239, guidelineSource: 'AHA/NCEP Adult Lipid Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Interpret alongside HDL, LDL, TG, and overall risk.' },
  { metricKey: 'ldl_cholesterol', population: 'general_adult', unit: 'mg/dL', lowNormal: null, highNormal: 99, borderlineHigh: 129, guidelineSource: 'AHA/ACC Lipid Guidance', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Clinician targets may be lower for higher-risk individuals.' },
  { metricKey: 'hdl_cholesterol', population: 'general_adult', unit: 'mg/dL', lowNormal: 40, highNormal: 100, borderlineHigh: null, guidelineSource: 'AHA/NCEP Adult Lipid Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Optimal HDL varies by sex and metabolic profile.' },
  { metricKey: 'triglycerides', population: 'general_adult', unit: 'mg/dL', lowNormal: null, highNormal: 149, borderlineHigh: 199, guidelineSource: 'AHA/NCEP Adult Lipid Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Non-fasting meals significantly elevate triglycerides.' },
  { metricKey: 'egfr', population: 'general_adult', unit: 'mL/min/1.73m2', lowNormal: 90, highNormal: null, borderlineHigh: null, guidelineSource: 'KDIGO Kidney Guidance', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Age and muscle mass influence creatinine-based eGFR.' },
  { metricKey: 'creatinine', population: 'general_adult', unit: 'mg/dL', lowNormal: 0.6, highNormal: 1.3, borderlineHigh: 1.5, guidelineSource: 'KDIGO Adult Reference', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Varies with sex, hydration, and muscle mass.' },
  { metricKey: 'alt', population: 'general_adult', unit: 'U/L', lowNormal: 7, highNormal: 40, borderlineHigh: 56, guidelineSource: 'General Adult Lab Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Lab assay ranges vary — prefer your report range.' },
  { metricKey: 'ast', population: 'general_adult', unit: 'U/L', lowNormal: 8, highNormal: 40, borderlineHigh: 55, guidelineSource: 'General Adult Lab Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Intense exercise prior to testing can raise AST.' },
  { metricKey: 'vitamin_d', population: 'general_adult', unit: 'ng/mL', lowNormal: 30, highNormal: 100, borderlineHigh: null, guidelineSource: 'Endocrine Society / ICMR Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Optimal cutoffs vary across guidelines; consult physician.' },
  { metricKey: 'vitamin_b12', population: 'general_adult', unit: 'pg/mL', lowNormal: 200, highNormal: 900, borderlineHigh: null, guidelineSource: 'General Adult Lab Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Lab methods vary; borderline values may need clinical review.' },
  { metricKey: 'cycle_length_days', population: 'female_adult', unit: 'days', lowNormal: 21, highNormal: 35, borderlineHigh: null, guidelineSource: 'ACOG General Adult Ref', guidelineVersion: '2024', effectiveDate: '2024-01-01', limitations: 'Individual cycle variation is common; consult OB-GYN for concerns.' },
];

function interpretValue(
  value: number,
  range: Pick<HealthReferenceRangeDto, 'lowNormal' | 'highNormal' | 'borderlineHigh'>,
): InterpretationFlag {
  if (range.lowNormal !== null && value < range.lowNormal) return 'low';
  if (range.highNormal !== null && value > range.highNormal) {
    if (range.borderlineHigh !== null && value <= range.borderlineHigh) return 'borderline';
    return 'high';
  }
  return 'normal';
}

function formatLocalDate(date: Date, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function toRangeDto(d: HealthReferenceRangeDocument): HealthReferenceRangeDto {
  return {
    id: d._id.toString(),
    metricKey: d.metricKey,
    population: d.population,
    unit: d.unit,
    lowNormal: d.lowNormal,
    highNormal: d.highNormal,
    borderlineHigh: d.borderlineHigh,
    guidelineSource: d.guidelineSource,
    guidelineVersion: d.guidelineVersion,
    effectiveDate: d.effectiveDate,
    limitations: d.limitations,
  };
}

function toObsDto(d: HealthObservationDocument): HealthObservationDto {
  return {
    id: d._id.toString(),
    metricKey: d.metricKey,
    label: d.label,
    domain: d.domain,
    valueNumeric: d.valueNumeric,
    valueText: d.valueText,
    unit: d.unit,
    observedAt: d.observedAt.toISOString(),
    dateLocal: d.dateLocal,
    source: d.source,
    note: d.note,
    interpretation: d.interpretation,
    referenceSnapshot: d.referenceSnapshot ?? null,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class MetricsService implements OnModuleInit {
  constructor(
    @InjectModel(HealthMetricDefinition.name)
    private readonly defModel: Model<HealthMetricDefinitionDocument>,
    @InjectModel(HealthReferenceRange.name)
    private readonly rangeModel: Model<HealthReferenceRangeDocument>,
    @InjectModel(HealthObservation.name)
    private readonly obsModel: Model<HealthObservationDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async onModuleInit() {
    await Promise.all([
      ...SEED_METRICS.map((m) =>
        this.defModel.updateOne({ key: m.key }, { $setOnInsert: m }, { upsert: true }),
      ),
      ...SEED_RANGES.map((r) =>
        this.rangeModel.updateOne(
          { metricKey: r.metricKey, population: r.population, guidelineVersion: r.guidelineVersion },
          { $setOnInsert: r },
          { upsert: true },
        ),
      ),
    ]);
  }

  async listDefinitions(domain?: string): Promise<HealthMetricDefinitionDto[]> {
    const filter = domain ? { domain } : {};
    const docs = await this.defModel.find(filter).sort({ domain: 1, label: 1 }).lean();
    return docs.map((d) => ({
      key: d.key,
      label: d.label,
      domain: d.domain,
      unit: d.unit,
      valueType: d.valueType,
      sensitiveConsentRequired: d.sensitiveConsentRequired,
      isLabMeasured: d.isLabMeasured,
      description: d.description,
    }));
  }

  async listReferenceRanges(metricKey?: string, population?: string): Promise<HealthReferenceRangeDto[]> {
    const filter: Record<string, string> = {};
    if (metricKey) filter.metricKey = metricKey;
    if (population) filter.population = population;
    const docs = await this.rangeModel.find(filter).sort({ metricKey: 1, population: 1 });
    return docs.map(toRangeDto);
  }

  async listObservations(userId: string, domain?: string, metricKey?: string, limit = 50): Promise<HealthObservationDto[]> {
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
    if (domain) filter.domain = domain;
    if (metricKey) filter.metricKey = metricKey;
    const docs = await this.obsModel
      .find(filter)
      .sort({ observedAt: -1 })
      .limit(Math.min(200, Math.max(1, limit)));
    return docs.map(toObsDto);
  }

  async getLatestByMetric(userId: string): Promise<HealthObservationDto[]> {
    const oid = new Types.ObjectId(userId);
    const docs = await this.obsModel.aggregate<HealthObservationDocument>([
      { $match: { userId: oid } },
      { $sort: { observedAt: -1 } },
      { $group: { _id: '$metricKey', doc: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$doc' } },
      { $sort: { domain: 1, label: 1 } },
    ]);
    return docs.map((d) => ({
      id: d._id.toString(),
      metricKey: d.metricKey,
      label: d.label,
      domain: d.domain,
      valueNumeric: d.valueNumeric,
      valueText: d.valueText,
      unit: d.unit,
      observedAt: new Date(d.observedAt).toISOString(),
      dateLocal: d.dateLocal,
      source: d.source,
      note: d.note,
      interpretation: d.interpretation,
      referenceSnapshot: d.referenceSnapshot ?? null,
      createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
    }));
  }

  async createObservation(userId: string, input: CreateHealthObservationInput): Promise<HealthObservationDto> {
    const oid = new Types.ObjectId(userId);
    const def = await this.defModel.findOne({ key: input.metricKey }).lean();
    if (!def) {
      throw new NotFoundException(`Unknown metricKey "${input.metricKey}". Check /api/v1/metrics/definitions.`);
    }

    const [user, profile] = await Promise.all([
      this.userModel.findById(oid).select('consents').lean(),
      this.connection.collection('health_profiles').findOne({ userId: oid }, { projection: { biologicalSex: 1, timezone: 1 } }),
    ]);

    if (def.sensitiveConsentRequired && !user?.consents?.sensitiveHealthFields) {
      throw new ForbiddenException({
        code: 'SENSITIVE_CONSENT_REQUIRED',
        message: 'Enable Sensitive Health Fields consent in Settings to store reproductive or private medical records.',
      });
    }

    if (def.valueType === 'number' && typeof input.valueNumeric !== 'number') {
      throw new BadRequestException(`Metric "${def.label}" requires valueNumeric.`);
    }
    if (def.valueType === 'text' && !input.valueText?.trim()) {
      throw new BadRequestException(`Metric "${def.label}" requires valueText.`);
    }

    // Resolve authoritative reference range snapshot (retained permanently on observation)
    let referenceSnapshot: HealthObservationDto['referenceSnapshot'] = null;
    let interpretation: InterpretationFlag = 'not_applicable';

    if (def.valueType === 'number' && typeof input.valueNumeric === 'number') {
      if (input.labRefLow !== undefined || input.labRefHigh !== undefined) {
        referenceSnapshot = {
          population: 'lab_custom',
          lowNormal: input.labRefLow ?? null,
          highNormal: input.labRefHigh ?? null,
          borderlineHigh: null,
          guidelineSource: 'User-provided lab report range',
          guidelineVersion: 'lab-report',
          limitations: 'Always confirm laboratory results with your physician.',
        };
        interpretation = interpretValue(input.valueNumeric, referenceSnapshot);
      } else {
        const preferredPop: ReferencePopulation | null =
          input.populationOverride ??
          (profile?.biologicalSex === 'male'
            ? 'male_adult'
            : profile?.biologicalSex === 'female'
              ? 'female_adult'
              : null);

        let range = preferredPop
          ? await this.rangeModel.findOne({ metricKey: def.key, population: preferredPop }).lean()
          : null;
        if (!range) {
          range = await this.rangeModel.findOne({ metricKey: def.key }).lean();
        }
        if (range) {
          referenceSnapshot = {
            population: range.population,
            lowNormal: range.lowNormal,
            highNormal: range.highNormal,
            borderlineHigh: range.borderlineHigh,
            guidelineSource: range.guidelineSource,
            guidelineVersion: range.guidelineVersion,
            limitations: range.limitations,
          };
          interpretation = interpretValue(input.valueNumeric, referenceSnapshot);
        }
      }
    }

    const observedAt = input.observedAt ? new Date(input.observedAt) : new Date();
    const tz = (profile?.timezone as string) || 'Asia/Kolkata';

    const doc = await this.obsModel.create({
      userId: oid,
      metricKey: def.key,
      label: def.label,
      domain: def.domain,
      valueNumeric: def.valueType === 'number' ? input.valueNumeric ?? null : null,
      valueText: def.valueType === 'text' ? input.valueText?.trim() ?? null : null,
      unit: input.unit || def.unit,
      observedAt,
      dateLocal: formatLocalDate(observedAt, tz),
      source: input.source,
      note: input.note ?? '',
      interpretation,
      referenceSnapshot,
      schemaVersion: 1,
    });
    return toObsDto(doc);
  }

  async deleteObservation(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Observation not found');
    const res = await this.obsModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Observation not found');
    return { deleted: true };
  }
}

@ApiTags('Health Metric Registry & Observations')
@ApiBearerAuth()
@Controller('api/v1/metrics')
export class MetricsController {
  constructor(private readonly service: MetricsService) {}

  @Get('definitions')
  @ApiOperation({ summary: 'List centralized health metric definitions' })
  definitions(@Query('domain') domain?: string) {
    return this.service.listDefinitions(domain);
  }

  @Get('reference-ranges')
  @ApiOperation({ summary: 'List versioned reference ranges (WHO, South Asian BMI, ADA, AHA, KDIGO)' })
  ranges(@Query('metricKey') metricKey?: string, @Query('population') population?: string) {
    return this.service.listReferenceRanges(metricKey, population);
  }

  @Get('observations')
  @ApiOperation({ summary: 'List authenticated user health observations' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('domain') domain?: string,
    @Query('metricKey') metricKey?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listObservations(user.id, domain, metricKey, limit ? Number(limit) : 50);
  }

  @Get('latest')
  @ApiOperation({ summary: 'Get latest observation for each tracked metric' })
  latest(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getLatestByMetric(user.id);
  }

  @Post('observations')
  @ApiOperation({ summary: 'Record a health observation with retained reference range snapshot' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createHealthObservationSchema)) body: CreateHealthObservationInput,
  ) {
    return this.service.createObservation(user.id, body);
  }

  @Delete('observations/:id')
  @ApiOperation({ summary: 'Delete a health observation owned by current user' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteObservation(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: HealthMetricDefinition.name, schema: HealthMetricDefinitionSchema },
      { name: HealthReferenceRange.name, schema: HealthReferenceRangeSchema },
      { name: HealthObservation.name, schema: HealthObservationSchema },
    ]),
  ],
  controllers: [MetricsController],
  providers: [MetricsService],
  exports: [MetricsService, MongooseModule],
})
export class MetricsModule {}
