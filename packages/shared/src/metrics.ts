import { z } from 'zod';
import { ProvenanceSourceEnum } from './enums';

// ---------------------------------------------------------------------------
// Phase 1 — Centralized Health Metric Registry & Reference Range Engine
// ---------------------------------------------------------------------------

export const MetricDomainEnum = z.enum([
  'body_composition',
  'cardiovascular',
  'metabolic',
  'lipid_profile',
  'kidney',
  'liver',
  'nutrition_micronutrient',
  'fitness_activity',
  'sleep_recovery',
  'mental_wellness',
  'reproductive_health',
  'health_records',
]);
export type MetricDomain = z.infer<typeof MetricDomainEnum>;

export const InterpretationFlagEnum = z.enum([
  'low',
  'normal',
  'borderline',
  'high',
  'not_applicable',
]);
export type InterpretationFlag = z.infer<typeof InterpretationFlagEnum>;

export const ReferencePopulationEnum = z.enum([
  'general_adult',
  'south_asian_adult',
  'male_adult',
  'female_adult',
  'lab_custom',
]);
export type ReferencePopulation = z.infer<typeof ReferencePopulationEnum>;

export interface HealthMetricDefinitionDto {
  key: string;
  label: string;
  domain: MetricDomain;
  unit: string;
  valueType: 'number' | 'text';
  sensitiveConsentRequired: boolean;
  isLabMeasured: boolean;
  description: string;
}

export interface HealthReferenceRangeDto {
  id: string;
  metricKey: string;
  population: ReferencePopulation;
  unit: string;
  lowNormal: number | null;
  highNormal: number | null;
  borderlineHigh: number | null;
  guidelineSource: string;
  guidelineVersion: string;
  effectiveDate: string;
  limitations: string;
}

export const createHealthObservationSchema = z.object({
  metricKey: z.string().trim().min(2).max(64),
  valueNumeric: z.number().finite().min(-1000).max(100000).optional(),
  valueText: z.string().trim().max(500).optional(),
  unit: z.string().trim().min(1).max(32),
  observedAt: z.string().datetime({ offset: true }).optional(),
  populationOverride: ReferencePopulationEnum.optional(),
  labRefLow: z.number().finite().optional(),
  labRefHigh: z.number().finite().optional(),
  source: ProvenanceSourceEnum.default('manual'),
  note: z.string().trim().max(300).optional(),
});
export type CreateHealthObservationInput = z.infer<typeof createHealthObservationSchema>;

export interface HealthObservationDto {
  id: string;
  metricKey: string;
  label: string;
  domain: MetricDomain;
  valueNumeric: number | null;
  valueText: string | null;
  unit: string;
  observedAt: string;
  dateLocal: string;
  source: z.infer<typeof ProvenanceSourceEnum>;
  note: string;
  interpretation: InterpretationFlag;
  referenceSnapshot: {
    population: ReferencePopulation;
    lowNormal: number | null;
    highNormal: number | null;
    borderlineHigh: number | null;
    guidelineSource: string;
    guidelineVersion: string;
    limitations: string;
  } | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Phase 1 — Centralized Prompt Registry & Controlled AI Tool Registry
// ---------------------------------------------------------------------------

export interface PromptEntryDto {
  key: string;
  version: string;
  agent: string;
  purpose: string;
  tier: 'fast' | 'pro' | 'vision';
  active: boolean;
}

export interface AiToolDefinitionDto {
  name: string;
  domain: string;
  description: string;
  mutation: boolean;
  requiresConfirmation: boolean;
}

export const aiToolInvokeSchema = z.object({
  input: z.record(z.unknown()).default({}),
  confirmed: z.boolean().default(false),
});
export type AiToolInvokeInput = z.infer<typeof aiToolInvokeSchema>;

export interface AiExecutionRecordDto {
  id: string;
  toolName: string;
  mutation: boolean;
  confirmed: boolean;
  status: 'ok' | 'blocked_confirmation' | 'error';
  latencyMs: number;
  errorMessage: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Phase 2 — Multi-Domain Health Scorecard (Never averages unrelated metrics!)
// ---------------------------------------------------------------------------

export type ScorecardStatus = 'on_track' | 'attention' | 'needs_review' | 'not_measured';
export type ScorecardFreshness = 'fresh' | 'aging' | 'stale' | 'none';
export type ScorecardMetricSource = 'measured' | 'logged' | 'calculated' | 'estimated';

export interface ScorecardMetricItemDto {
  label: string;
  valueDisplay: string;
  targetOrRange: string;
  status: ScorecardStatus;
  source: ScorecardMetricSource;
  recordedDate?: string;
}

export interface ScorecardDomainDto {
  domain: string;
  title: string;
  status: ScorecardStatus;
  completenessPct: number;
  freshness: ScorecardFreshness;
  metrics: ScorecardMetricItemDto[];
  nextActions: string[];
  note?: string;
}

export interface HealthScorecardDto {
  generatedAt: string;
  domainsMeasuredCount: number;
  domainsTotalCount: number;
  methodologyNote: string;
  domains: ScorecardDomainDto[];
}
