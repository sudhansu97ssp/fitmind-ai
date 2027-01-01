import { z } from 'zod';
import { ProvenanceSourceEnum } from './enums';

// ---------------------------------------------------------------------------
// Activity & Wearables
// ---------------------------------------------------------------------------

export const createActivityLogSchema = z.object({
  steps: z.number().int().min(0).max(200000).default(0),
  distanceKm: z.number().min(0).max(300).default(0),
  activeMinutes: z.number().int().min(0).max(1440).default(0),
  caloriesBurnedEst: z.number().min(0).max(15000).default(0),
  loggedAt: z.string().datetime({ offset: true }).optional(),
  externalProvider: z.string().trim().max(40).optional(),
  externalRecordId: z.string().trim().max(120).optional(),
  source: ProvenanceSourceEnum.default('manual'),
});
export type CreateActivityLogInput = z.infer<typeof createActivityLogSchema>;

export interface ActivityLogDto {
  id: string;
  dateLocal: string;
  steps: number;
  distanceKm: number;
  activeMinutes: number;
  caloriesBurnedEst: number;
  externalProvider?: string;
  source: string;
  loggedAt: string;
}

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export const WorkoutCategoryEnum = z.enum(['gym', 'strength', 'cardio', 'yoga', 'walk', 'sport']);
export const WorkoutStatusEnum = z.enum(['scheduled', 'completed', 'skipped']);

export const createWorkoutSchema = z.object({
  title: z.string().trim().min(2).max(120),
  category: WorkoutCategoryEnum.default('strength'),
  status: WorkoutStatusEnum.default('completed'),
  durationMin: z.number().int().min(1).max(600).default(45),
  caloriesBurnedEst: z.number().min(0).max(5000).default(0),
  exercises: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        sets: z.number().int().min(1).max(30).default(3),
        reps: z.number().int().min(1).max(200).default(10),
        weightKg: z.number().min(0).max(500).default(0),
      }),
    )
    .default([]),
  scheduledFor: z.string().datetime({ offset: true }).optional(),
  notes: z.string().trim().max(400).default(''),
});
export type CreateWorkoutInput = z.infer<typeof createWorkoutSchema>;

export interface WorkoutDto extends CreateWorkoutInput {
  id: string;
  dateLocal: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Sleep
// ---------------------------------------------------------------------------

export const createSleepLogSchema = z.object({
  sleepStart: z.string().datetime({ offset: true }),
  wakeTime: z.string().datetime({ offset: true }),
  qualityScore: z.number().int().min(1).max(5).default(3),
  notes: z.string().trim().max(300).default(''),
});
export type CreateSleepLogInput = z.infer<typeof createSleepLogSchema>;

export interface SleepLogDto {
  id: string;
  sleepStart: string;
  wakeTime: string;
  durationMin: number;
  qualityScore: number;
  dateLocal: string;
  notes: string;
}

// ---------------------------------------------------------------------------
// Habits & Streaks
// ---------------------------------------------------------------------------

export const createHabitSchema = z.object({
  title: z.string().trim().min(2).max(100),
  category: z.enum(['fitness', 'nutrition', 'hydration', 'sleep', 'mindfulness', 'other']).default('nutrition'),
  targetPerWeek: z.number().int().min(1).max(7).default(7),
});
export type CreateHabitInput = z.infer<typeof createHabitSchema>;

export interface HabitDto {
  id: string;
  title: string;
  category: string;
  targetPerWeek: number;
  completedToday: boolean;
  currentStreak: number;
  longestStreak: number;
  completedLast7d: number;
}

// ---------------------------------------------------------------------------
// Health Journal
// ---------------------------------------------------------------------------

export const createJournalEntrySchema = z.object({
  mood: z.number().int().min(1).max(5),
  energy: z.number().int().min(1).max(5),
  stress: z.number().int().min(1).max(5),
  hunger: z.number().int().min(1).max(5),
  notes: z.string().trim().max(1500).default(''),
  achievements: z.array(z.string().trim().max(120)).max(10).default([]),
});
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;

export interface JournalEntryDto extends CreateJournalEntryInput {
  id: string;
  dateLocal: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Grocery & Recipes
// ---------------------------------------------------------------------------

export const createGroceryItemSchema = z.object({
  item: z.string().trim().min(1).max(100),
  quantity: z.string().trim().min(1).max(60).default('1'),
  category: z.string().trim().min(1).max(50).default('General'),
  estimatedCostInr: z.number().min(0).max(50000).optional(),
  inInventory: z.boolean().default(false),
});
export type CreateGroceryItemInput = z.infer<typeof createGroceryItemSchema>;

export interface GroceryItemDto extends CreateGroceryItemInput {
  id: string;
  checked: boolean;
  createdAt: string;
}

export const createRecipeSchema = z.object({
  title: z.string().trim().min(2).max(120),
  cuisine: z.string().trim().max(50).default('Odisha'),
  ingredients: z.array(z.string().trim().min(1).max(120)).min(1),
  instructions: z.string().trim().min(3).max(2000),
  caloriesPerServing: z.number().min(0).max(3000),
  proteinGPerServing: z.number().min(0).max(200),
});
export type CreateRecipeInput = z.infer<typeof createRecipeSchema>;

export interface RecipeDto extends CreateRecipeInput {
  id: string;
  isFavorite: boolean;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Health Documents & AI Lab Extraction
// ---------------------------------------------------------------------------

export const analyzeDocumentSchema = z.object({
  title: z.string().trim().min(2).max(140),
  docType: z.enum(['lab_report', 'prescription', 'other']).default('lab_report'),
  reportText: z.string().trim().min(10, 'Paste extracted report text').max(12000),
});
export type AnalyzeDocumentInput = z.infer<typeof analyzeDocumentSchema>;

export const documentExtractAiSchema = z.object({
  summary: z.string().min(5).max(800),
  results: z
    .array(
      z.object({
        marker: z.string().min(1).max(100),
        value: z.string().min(1).max(60),
        unit: z.string().max(40).default(''),
        referenceRange: z.string().max(80).default(''),
        flag: z.enum(['normal', 'high', 'low', 'borderline', 'unknown']).default('unknown'),
      }),
    )
    .max(40),
  doctorQuestions: z.array(z.string().min(3).max(240)).max(6).default([]),
});
export type DocumentExtractAi = z.infer<typeof documentExtractAiSchema>;

export interface HealthDocumentDto {
  id: string;
  title: string;
  docType: 'lab_report' | 'prescription' | 'other';
  summary: string;
  results: Array<{
    marker: string;
    value: string;
    unit: string;
    referenceRange: string;
    flag: 'normal' | 'high' | 'low' | 'borderline' | 'unknown';
  }>;
  doctorQuestions: string[];
  disclaimer: string;
  fileStored: boolean;
  modelVersion: string;
  createdAt: string;
}
