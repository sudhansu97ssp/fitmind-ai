import { z } from 'zod';
import { CuisinePreferenceEnum, DietaryPreferenceEnum, ProvenanceSourceEnum } from './enums';

// ---------------------------------------------------------------------------
// Nutrition Provenance & Food Items
// ---------------------------------------------------------------------------

export const NutritionSourceEnum = z.enum([
  'ifct_2017',
  'usda_fdc',
  'user_custom',
  'ai_estimated',
]);
export type NutritionSource = z.infer<typeof NutritionSourceEnum>;

export const MealTypeEnum = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
export type MealType = z.infer<typeof MealTypeEnum>;

export const FoodRegionEnum = z.enum(['odisha', 'pan_india', 'global']);
export type FoodRegion = z.infer<typeof FoodRegionEnum>;

export const createCustomFoodSchema = z.object({
  name: z.string().trim().min(2).max(120),
  region: FoodRegionEnum.default('pan_india'),
  barcode: z.string().trim().max(48).optional(),
  servingSizeG: z.number().min(1).max(2000),
  servingLabel: z.string().trim().min(1).max(60),
  calories: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(500),
  fiberG: z.number().min(0).max(200).default(0),
});
export type CreateCustomFoodInput = z.infer<typeof createCustomFoodSchema>;

export interface FoodItemDto {
  id: string;
  name: string;
  aliases: string[];
  region: FoodRegion;
  barcode?: string;
  servingSizeG: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  nutritionSource: NutritionSource;
  isSystem: boolean;
  verified: boolean;
  isFavorite?: boolean;
}

// ---------------------------------------------------------------------------
// Food Logs & Daily Totals
// ---------------------------------------------------------------------------

export const createFoodLogSchema = z.object({
  foodItemId: z.string().optional(),
  name: z.string().trim().min(1).max(140),
  mealType: MealTypeEnum,
  servings: z.number().min(0.1).max(20).default(1),
  servingLabel: z.string().trim().max(60).default('1 serving'),
  calories: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(500),
  fiberG: z.number().min(0).max(200).default(0),
  nutritionSource: NutritionSourceEnum.default('user_custom'),
  source: ProvenanceSourceEnum.default('manual'),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  note: z.string().trim().max(300).optional(),
});
export type CreateFoodLogInput = z.infer<typeof createFoodLogSchema>;

export const updateFoodLogSchema = z.object({
  mealType: MealTypeEnum.optional(),
  servings: z.number().min(0.1).max(20).optional(),
  note: z.string().trim().max(300).optional(),
});
export type UpdateFoodLogInput = z.infer<typeof updateFoodLogSchema>;

export interface FoodLogDto {
  id: string;
  userId: string;
  foodItemId?: string;
  name: string;
  mealType: MealType;
  servings: number;
  servingLabel: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  nutritionSource: NutritionSource;
  source: z.infer<typeof ProvenanceSourceEnum>;
  dateLocal: string;
  loggedAt: string;
  note: string;
}

export interface DailyNutritionTotalsDto {
  dateLocal: string;
  totals: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
  };
  byMealType: Record<MealType, { calories: number; proteinG: number; count: number }>;
  logs: FoodLogDto[];
}

// ---------------------------------------------------------------------------
// Water Tracking
// ---------------------------------------------------------------------------

export const createWaterLogSchema = z.object({
  amountMl: z.number().int().min(10, 'Minimum 10 ml').max(5000, 'Maximum 5000 ml'),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  source: ProvenanceSourceEnum.default('manual'),
});
export type CreateWaterLogInput = z.infer<typeof createWaterLogSchema>;

export const updateWaterGoalSchema = z.object({
  dailyTargetMl: z.number().int().min(500).max(8000),
});
export type UpdateWaterGoalInput = z.infer<typeof updateWaterGoalSchema>;

export interface WaterLogDto {
  id: string;
  amountMl: number;
  dateLocal: string;
  loggedAt: string;
  source: z.infer<typeof ProvenanceSourceEnum>;
}

export interface WaterSummaryDto {
  dateLocal: string;
  dailyTargetMl: number;
  consumedMl: number;
  progressPct: number;
  logs: WaterLogDto[];
  history: Array<{ dateLocal: string; totalMl: number }>;
}

// ---------------------------------------------------------------------------
// AI Diet Planner & Structured Meal Output
// ---------------------------------------------------------------------------

export const BudgetLevelEnum = z.enum(['low', 'moderate', 'flexible']);
export type BudgetLevel = z.infer<typeof BudgetLevelEnum>;

export const DIET_DURATION_OPTIONS = [1, 7, 15, 30, 60, 90] as const;
export type DietDurationDays = (typeof DIET_DURATION_OPTIONS)[number];

export const generateMealPlanSchema = z.object({
  type: z.enum(['daily', 'weekly']).default('daily'),
  durationDays: z
    .number()
    .int()
    .refine((v) => (DIET_DURATION_OPTIONS as readonly number[]).includes(v), {
      message: 'Duration must be 1, 7, 15, 30, 60, or 90 days',
    })
    .optional(),
  dietaryPreference: DietaryPreferenceEnum.optional(),
  cuisines: z.array(CuisinePreferenceEnum).max(6).optional(),
  budgetLevel: BudgetLevelEnum.default('moderate'),
  highProteinFocus: z.boolean().default(true),
  availableIngredients: z.array(z.string().trim().max(60)).max(20).default([]),
  targetCaloriesOverride: z.number().int().min(1200).max(5000).optional(),
});
export type GenerateMealPlanInput = z.infer<typeof generateMealPlanSchema>;

export const mealPlanItemAiSchema = z.object({
  mealType: MealTypeEnum,
  name: z.string().min(2).max(160),
  servingSize: z.string().min(1).max(80),
  ingredients: z.array(z.string().min(1).max(120)).min(1).max(25),
  estimatedCalories: z.number().min(20).max(2500),
  proteinG: z.number().min(0).max(200),
  carbsG: z.number().min(0).max(400),
  fatG: z.number().min(0).max(200),
  fiberG: z.number().min(0).max(80).default(0),
  preparationInstructions: z.string().min(5).max(800),
  alternatives: z.array(z.string().min(2).max(160)).max(4).default([]),
});

export const mealPlanAiResponseSchema = z.object({
  title: z.string().min(3).max(160),
  summary: z.string().min(5).max(500),
  days: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1).max(7),
        dayLabel: z.string().min(2).max(40),
        meals: z.array(mealPlanItemAiSchema).min(3).max(6),
      }),
    )
    .min(1)
    .max(7),
  groceryList: z
    .array(
      z.object({
        item: z.string().min(1).max(100),
        quantity: z.string().min(1).max(60),
        category: z.string().min(1).max(60),
      }),
    )
    .default([]),
});
export type MealPlanAiResponse = z.infer<typeof mealPlanAiResponseSchema>;

export const regenerateMealSchema = z.object({
  dayNumber: z.number().int().min(1).max(90),
  mealIndex: z.number().int().min(0).max(8),
  preferenceNote: z.string().trim().max(240).optional(),
});
export type RegenerateMealInput = z.infer<typeof regenerateMealSchema>;

export interface PlannedMealDto extends z.infer<typeof mealPlanItemAiSchema> {
  id: string;
  servingsMultiplier: number;
  nutritionSource: NutritionSource;
  isEstimate: boolean;
}

export interface MealPlanDto {
  id: string;
  title: string;
  summary: string;
  type: 'daily' | 'weekly';
  durationDays: number;
  planHorizonLabel: string;
  targetCalories: number;
  dietaryPreference: string;
  cuisines: string[];
  budgetLevel: BudgetLevel;
  highProteinFocus: boolean;
  days: Array<{
    dayNumber: number;
    dayLabel: string;
    totalCalories: number;
    totalProteinG: number;
    meals: PlannedMealDto[];
  }>;
  groceryList: Array<{ item: string; quantity: string; category: string }>;
  modelVersion: string;
  promptVersion: string;
  nutritionDisclaimer: string;
  status: 'active' | 'saved' | 'archived';
  createdAt: string;
}

export interface PlannedVsActualDto {
  dateLocal: string;
  plannedCalories: number;
  actualCalories: number;
  plannedProteinG: number;
  actualProteinG: number;
  calorieDiff: number;
  proteinDiffG: number;
}
