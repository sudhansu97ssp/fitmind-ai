import { z } from 'zod';
import {
  ActivityLevelEnum,
  BiologicalSexEnum,
  CuisinePreferenceEnum,
  DietaryPreferenceEnum,
  HealthGoalEnum,
  UnitSystemEnum,
  type PlanTier,
  type UserRole,
  type UserStatus,
} from './enums';

export * from './enums';

// ---------------------------------------------------------------------------
// API Response Envelopes
// ---------------------------------------------------------------------------

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  hasNext: boolean;
}

export interface ApiMeta {
  correlationId: string;
  timestamp: string;
  pagination?: PaginationMeta;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  meta: ApiMeta;
}

// ---------------------------------------------------------------------------
// Auth & Consent Schemas
// ---------------------------------------------------------------------------

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: passwordSchema,
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the terms and wellness disclaimer' }),
  }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Invalid reset token'),
  newPassword: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({
  token: z.string().min(10, 'Invalid verification token'),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const consentsSchema = z.object({
  aiProcessing: z.boolean().default(false),
  healthDocs: z.boolean().default(false),
  photoStorage: z.boolean().default(false),
  sensitiveHealthFields: z.boolean().default(false),
  marketing: z.boolean().default(false),
});
export type Consents = z.infer<typeof consentsSchema>;

export const updateConsentsSchema = consentsSchema.partial();
export type UpdateConsentsInput = z.infer<typeof updateConsentsSchema>;

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// ---------------------------------------------------------------------------
// Health Profile & Onboarding Schemas
// ---------------------------------------------------------------------------

export const workoutScheduleSchema = z.object({
  daysPerWeek: z.number().int().min(0).max(7).default(3),
  preferredTime: z.enum(['morning', 'afternoon', 'evening', 'flexible']).default('morning'),
  sessionMinutes: z.number().int().min(10).max(240).default(45),
});

export const sleepScheduleSchema = z.object({
  bedtimeLocal: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:MM format')
    .default('23:00'),
  wakeTimeLocal: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Use HH:MM format')
    .default('07:00'),
  targetHours: z.number().min(4).max(12).default(7.5),
});

export const healthProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  biologicalSex: BiologicalSexEnum,
  heightCm: z.number().min(100, 'Height must be at least 100 cm').max(250),
  currentWeightKg: z.number().min(25, 'Weight must be at least 25 kg').max(350),
  targetWeightKg: z.number().min(25).max(350),
  dietaryPreference: DietaryPreferenceEnum,
  foodAllergies: z.array(z.string().trim().max(60)).max(30).default([]),
  activityLevel: ActivityLevelEnum,
  workoutSchedule: workoutScheduleSchema.default({
    daysPerWeek: 3,
    preferredTime: 'morning',
    sessionMinutes: 45,
  }),
  preferredCuisines: z.array(CuisinePreferenceEnum).max(10).default(['odisha', 'north_indian']),
  dailyRoutine: z.string().trim().max(500).optional(),
  sleepSchedule: sleepScheduleSchema.default({
    bedtimeLocal: '23:00',
    wakeTimeLocal: '07:00',
    targetHours: 7.5,
  }),
  healthConsiderations: z.array(z.string().trim().max(100)).max(25).default([]),
  goals: z.array(HealthGoalEnum).min(1, 'Select at least one goal').max(5),
  pregnancyOrNursing: z.boolean().optional(),
  timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
  units: UnitSystemEnum.default('metric'),
});
export type HealthProfileInput = z.infer<typeof healthProfileSchema>;

export const updateHealthProfileSchema = healthProfileSchema.partial();
export type UpdateHealthProfileInput = z.infer<typeof updateHealthProfileSchema>;

export const onboardingSchema = z.object({
  profile: healthProfileSchema,
  consents: updateConsentsSchema.optional(),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

// ---------------------------------------------------------------------------
// Shared DTO Types
// ---------------------------------------------------------------------------

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  planTier: PlanTier;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  consents: Consents;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthSessionDto {
  id: string;
  deviceLabel: string;
  userAgent: string;
  ipPrefix: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface HealthProfileDto extends HealthProfileInput {
  id: string;
  userId: string;
  onboardingCompletedAt?: string;
  schemaVersion: number;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Navigation Registry (19 Main Items + Honest Milestone Metadata)
// ---------------------------------------------------------------------------

export interface AppNavItem {
  key: string;
  label: string;
  path: string;
  milestone: 'M1' | 'M2' | 'M3' | 'M4' | 'M5' | 'M6' | 'M7' | 'M8' | 'R1' | 'R2' | 'R3' | 'P1' | 'P2' | 'P5';
  implemented: boolean;
  group: 'core' | 'nutrition' | 'activity' | 'intelligence' | 'tracking' | 'system';
  description: string;
}

export const FITMIND_NAV_ITEMS: AppNavItem[] = [
  { key: 'dashboard', label: 'Dashboard', path: '/app', milestone: 'M1', implemented: true, group: 'core', description: 'Personal health workspace & readiness hub' },
  { key: 'profile', label: 'Health Profile', path: '/app/profile', milestone: 'M1', implemented: true, group: 'core', description: 'Profile, goals, cuisines, allergies & preferences' },
  { key: 'weight', label: 'Weight Tracker', path: '/app/weight', milestone: 'M2', implemented: true, group: 'core', description: 'Daily weight logs, trend charts, body measurements & plateau analysis' },
  { key: 'diet', label: 'AI Diet Planner', path: '/app/diet', milestone: 'M3', implemented: true, group: 'nutrition', description: 'Personalized Indian/Odisha & budget-aware meal plans' },
  { key: 'food', label: 'Food Tracker', path: '/app/food', milestone: 'M3', implemented: true, group: 'nutrition', description: 'Food search, calorie & macro logs, custom recipes & photo recognition' },
  { key: 'water', label: 'Water Tracker', path: '/app/water', milestone: 'M3', implemented: true, group: 'nutrition', description: 'Hydration targets, quick-add logging & weekly history' },
  { key: 'activity', label: 'Activity Tracker', path: '/app/activity', milestone: 'M7', implemented: true, group: 'activity', description: 'Steps, distance, active minutes & wearable adapter sync' },
  { key: 'workouts', label: 'Workout Planner', path: '/app/workouts', milestone: 'M7', implemented: true, group: 'activity', description: 'Strength, cardio, scheduling & workout history' },
  { key: 'sleep', label: 'Sleep Tracker', path: '/app/sleep', milestone: 'M7', implemented: true, group: 'activity', description: 'Sleep duration, consistency & weekly rest analysis' },
  { key: 'coach', label: 'AI Health Coach', path: '/app/coach', milestone: 'M4', implemented: true, group: 'intelligence', description: 'Context-aware Gemini health coach with history & guardrails' },
  { key: 'daily-plan', label: 'AI Daily Plan', path: '/app/daily-plan', milestone: 'M4', implemented: true, group: 'intelligence', description: 'DailyHealthOrchestrator personalized daily action plan' },
  { key: 'timeline', label: 'Health Timeline', path: '/app/timeline', milestone: 'M6', implemented: true, group: 'tracking', description: 'Unified chronological HealthEvents across all modules' },
  { key: 'habits', label: 'Habit Tracker', path: '/app/habits', milestone: 'M7', implemented: true, group: 'tracking', description: 'Daily habits, streaks & weekly consistency reports' },
  { key: 'journal', label: 'Health Journal', path: '/app/journal', milestone: 'M7', implemented: true, group: 'tracking', description: 'Mood, energy, stress, hunger & daily notes' },
  { key: 'grocery', label: 'Grocery Planner', path: '/app/grocery', milestone: 'M7', implemented: true, group: 'nutrition', description: 'Shopping lists, categories, recipes, inventory & budget' },
  { key: 'documents', label: 'Health Documents', path: '/app/documents', milestone: 'M7', implemented: true, group: 'tracking', description: 'Private medical PDFs, AI lab extraction & doctor questions' },
  { key: 'reports', label: 'Reports & Analytics', path: '/app/reports', milestone: 'M8', implemented: true, group: 'system', description: 'Daily, weekly & monthly reports with PDF/CSV export' },
  { key: 'notifications', label: 'Notifications', path: '/app/notifications', milestone: 'M6', implemented: true, group: 'system', description: 'FCM Web Push, quiet hours, timezone & reminder history' },
  { key: 'settings', label: 'Settings', path: '/app/settings', milestone: 'M1', implemented: true, group: 'system', description: 'Theme, active sessions, privacy consents, data export & deletion' },
  // Release 1 Extensions — Core Intelligence
  { key: 'digital-twin', label: 'Digital Twin', path: '/app/digital-twin', milestone: 'R1', implemented: true, group: 'intelligence', description: 'Longitudinal personal health representation (7d/30d/90d/1y)' },
  { key: 'simulator', label: 'What-if Simulator', path: '/app/simulator', milestone: 'R1', implemented: true, group: 'intelligence', description: 'Deterministic lifestyle scenario projections & comparisons' },
  { key: 'insights', label: 'Health Insights', path: '/app/insights', milestone: 'R1', implemented: true, group: 'intelligence', description: 'Statistical health pattern detection & correlation analysis' },
  // Release 2 & 3 Extensions
  { key: 'pantry', label: 'Smart Pantry', path: '/app/pantry', milestone: 'R2', implemented: true, group: 'nutrition', description: 'Household food inventory, expiry alerts & meal suggestions' },
  { key: 'restaurant', label: 'Restaurant Meals', path: '/app/restaurant', milestone: 'R2', implemented: true, group: 'nutrition', description: 'Indian restaurant dish estimates & healthier swaps' },
  { key: 'recovery', label: 'Recovery Intelligence', path: '/app/recovery', milestone: 'R2', implemented: true, group: 'activity', description: 'Sleep consistency, training load & rest-day guidance' },
  { key: 'calendar', label: 'Smart Calendar', path: '/app/calendar', milestone: 'R3', implemented: true, group: 'system', description: 'Health scheduling, recurring routines & calendar sync status' },
  { key: 'challenges', label: 'Challenges', path: '/app/challenges', milestone: 'R3', implemented: true, group: 'tracking', description: 'Opt-in friends & couple challenges with strict privacy' },
  { key: 'workout-form', label: 'Form Assistant', path: '/app/workout-form', milestone: 'R3', implemented: true, group: 'activity', description: 'Exercise technique cues & video pose pipeline readiness' },
  // Advanced Intelligence Phase 1
  { key: 'metrics', label: 'Health Metrics & Labs', path: '/app/metrics', milestone: 'P1', implemented: true, group: 'tracking', description: 'Vitals, lipids, metabolic, kidney, liver, micronutrients & reference ranges' },
  // Advanced Intelligence Phase 2
  { key: 'scorecard', label: 'Health Scorecard', path: '/app/scorecard', milestone: 'P2', implemented: true, group: 'intelligence', description: 'Domain-by-domain health status, completeness, freshness & next actions' },
  // Advanced Intelligence Phase 5
  { key: 'command-centre', label: 'Command Centre', path: '/app/command-centre', milestone: 'P5', implemented: true, group: 'intelligence', description: 'Preview, confirm & execute approved AI tools with audit trail' },
];

export * from './m2';
export * from './m3';
export * from './m4';
export * from './m5';
export * from './m6';
export * from './m7';
export * from './ext-r1';
export * from './ext-r2-r3';
export * from './metrics';
export * from './agents';
export * from './memory-rag';
