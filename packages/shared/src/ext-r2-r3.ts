import { z } from 'zod';
import { MealTypeEnum } from './m3';

// ---------------------------------------------------------------------------
// R2 — FEATURE 05: Smart Pantry
// ---------------------------------------------------------------------------

export const createPantryItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().min(0).max(100000),
  unit: z.string().trim().min(1).max(30).default('g'),
  category: z.string().trim().min(1).max(50).default('Staples'),
  lowStockThreshold: z.number().min(0).max(10000).default(1),
  purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type CreatePantryItemInput = z.infer<typeof createPantryItemSchema>;

export const adjustPantryQtySchema = z.object({
  delta: z.number().min(-100000).max(100000),
  reason: z.enum(['purchase', 'consumed', 'adjustment', 'expired']).default('adjustment'),
  note: z.string().trim().max(200).optional(),
});
export type AdjustPantryQtyInput = z.infer<typeof adjustPantryQtySchema>;

export interface PantryItemDto extends CreatePantryItemInput {
  id: string;
  isLowStock: boolean;
  isExpiringSoon: boolean;
  isExpired: boolean;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// R2 — FEATURE 06: Restaurant Meal Assistant
// ---------------------------------------------------------------------------

export const analyzeRestaurantMealSchema = z.object({
  restaurantName: z.string().trim().max(120).optional(),
  dishName: z.string().trim().min(2).max(160),
  notes: z.string().trim().max(300).optional(),
});
export type AnalyzeRestaurantMealInput = z.infer<typeof analyzeRestaurantMealSchema>;

export interface RestaurantMealDto {
  id: string;
  restaurantName: string;
  dishName: string;
  estimatedCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  likelyIngredients: string[];
  portionEstimate: string;
  healthierAlternatives: string[];
  disclaimer: string;
  saved: boolean;
  loggedFoodId?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// R2 — FEATURE 07: Recovery Intelligence
// ---------------------------------------------------------------------------

export interface RecoveryAssessmentDto {
  id: string;
  dateLocal: string;
  sleepAvgHours7d: number | null;
  sleepConsistencyStatus: 'consistent' | 'variable' | 'insufficient_data';
  workoutsLast7d: number;
  restDaysLast7d: number;
  reportedEnergyAvg: number | null;
  reportedStressAvg: number | null;
  reportedMoodAvg: number | null;
  trainingBalanceLabel: 'well_balanced' | 'high_load' | 'light_load' | 'insufficient_data';
  recommendation: string;
  dataDistinctionNote: string;
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// R3 — FEATURE 08: Smart Calendar Integration
// ---------------------------------------------------------------------------

export const createCalendarEventSchema = z.object({
  title: z.string().trim().min(2).max(120),
  eventType: z.enum(['workout', 'meal_prep', 'hydration', 'check_in', 'rest_day']),
  startsAt: z.string().datetime({ offset: true }),
  durationMin: z.number().int().min(5).max(480).default(45),
  recurrence: z.enum(['none', 'daily', 'weekly']).default('none'),
  timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
});
export type CreateCalendarEventInput = z.infer<typeof createCalendarEventSchema>;

export interface CalendarEventDto extends CreateCalendarEventInput {
  id: string;
  completed: boolean;
  externalSyncStatus: 'local_only' | 'pending_oauth' | 'synced';
}

// ---------------------------------------------------------------------------
// R3 — FEATURE 09: Friends & Couple Challenges
// ---------------------------------------------------------------------------

export const createSocialGroupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(['couple', 'friends', 'family']).default('friends'),
});
export type CreateSocialGroupInput = z.infer<typeof createSocialGroupSchema>;

export const createChallengeSchema = z.object({
  groupId: z.string().optional(),
  title: z.string().trim().min(3).max(120),
  metricType: z.enum(['steps', 'water_ml', 'workouts', 'habits']),
  targetValue: z.number().min(1).max(500000),
  durationDays: z.number().int().min(1).max(90).default(7),
});
export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;

export const logChallengeProgressSchema = z.object({
  valueDelta: z.number().min(1).max(100000),
  note: z.string().trim().max(160).optional(),
});

// ---------------------------------------------------------------------------
// R3 — FEATURE 10: AI Workout Form Assistant
// ---------------------------------------------------------------------------

export const SUPPORTED_FORM_EXERCISES = [
  'squat',
  'push_up',
  'plank',
  'lunge',
  'bicep_curl',
  'shoulder_press',
] as const;

export const analyzeWorkoutFormSchema = z.object({
  exercise: z.enum(SUPPORTED_FORM_EXERCISES),
  notes: z.string().trim().min(5, 'Describe your form observation or video notes').max(1500),
  mealContext: MealTypeEnum.optional(),
});
export type AnalyzeWorkoutFormInput = z.infer<typeof analyzeWorkoutFormSchema>;

export interface WorkoutFormAnalysisDto {
  id: string;
  exercise: string;
  provider: 'coaching_heuristics_ai' | 'pose_pipeline_pending';
  confidenceLabel: string;
  cues: string[];
  potentialIssues: string[];
  correctiveSuggestions: string[];
  limitations: string;
  videoStored: boolean;
  createdAt: string;
}
