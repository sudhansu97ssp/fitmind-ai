import { z } from 'zod';
import { MealTypeEnum } from './m3';

// ---------------------------------------------------------------------------
// Voice-Based Health Logging
// ---------------------------------------------------------------------------

export const VoiceIntentEnum = z.enum([
  'food',
  'water',
  'weight',
  'activity',
  'sleep',
  'journal',
  'unknown',
]);
export type VoiceIntent = z.infer<typeof VoiceIntentEnum>;

export const voiceParseSchema = z.object({
  transcript: z.string().trim().min(2, 'Transcript is too short').max(1000),
  language: z.string().trim().min(2).max(16).default('en-IN'),
  provider: z
    .enum(['browser_web_speech', 'manual_text', 'gemini_audio'])
    .default('browser_web_speech'),
});
export type VoiceParseInput = z.infer<typeof voiceParseSchema>;

export const voiceFoodPayloadSchema = z.object({
  name: z.string().min(1).max(140),
  mealType: MealTypeEnum.default('lunch'),
  servings: z.number().min(0.1).max(20).default(1),
  servingLabel: z.string().max(60).default('1 serving'),
  calories: z.number().min(0).max(4000),
  proteinG: z.number().min(0).max(300),
  carbsG: z.number().min(0).max(500),
  fatG: z.number().min(0).max(300),
  fiberG: z.number().min(0).max(100).default(0),
});

export const voiceParseAiResponseSchema = z.object({
  intent: VoiceIntentEnum,
  confidence: z.number().min(0).max(1),
  isAmbiguous: z.boolean().default(false),
  ambiguityNote: z.string().max(300).optional(),
  summaryLabel: z.string().min(2).max(180),
  food: voiceFoodPayloadSchema.optional(),
  waterMl: z.number().int().min(10).max(5000).optional(),
  weightKg: z.number().min(25).max(350).optional(),
  activitySteps: z.number().int().min(0).max(150000).optional(),
  sleepHours: z.number().min(0.5).max(20).optional(),
  journalNote: z.string().max(500).optional(),
});
export type VoiceParseAiResponse = z.infer<typeof voiceParseAiResponseSchema>;

export const voiceConfirmSchema = z.object({
  transcriptEdited: z.string().trim().max(1000).optional(),
  intent: VoiceIntentEnum,
  food: voiceFoodPayloadSchema.optional(),
  waterMl: z.number().int().min(10).max(5000).optional(),
  weightKg: z.number().min(25).max(350).optional(),
  journalNote: z.string().max(500).optional(),
});
export type VoiceConfirmInput = z.infer<typeof voiceConfirmSchema>;

export interface VoiceLogDto {
  id: string;
  provider: string;
  language: string;
  transcriptRaw: string;
  transcriptEdited?: string;
  intent: VoiceIntent;
  confidence: number;
  isAmbiguous: boolean;
  ambiguityNote?: string;
  summaryLabel: string;
  extractedPayload: Record<string, unknown>;
  status: 'needs_confirmation' | 'confirmed' | 'cancelled' | 'failed';
  committedMessage?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// AI Food Photo Recognition
// ---------------------------------------------------------------------------

export const detectedFoodItemAiSchema = z.object({
  name: z.string().min(1).max(140),
  portionEstimate: z.string().min(1).max(80),
  confidence: z.number().min(0).max(1),
  estimatedCalories: z.number().min(0).max(3000),
  proteinG: z.number().min(0).max(250),
  carbsG: z.number().min(0).max(400),
  fatG: z.number().min(0).max(250),
  fiberG: z.number().min(0).max(80).default(0),
});

export const foodRecognitionAiResponseSchema = z.object({
  dishSummary: z.string().min(2).max(240),
  items: z.array(detectedFoodItemAiSchema).min(1).max(12),
  portionUncertaintyNote: z.string().min(5).max(350),
});
export type FoodRecognitionAiResponse = z.infer<typeof foodRecognitionAiResponseSchema>;

export const confirmFoodRecognitionSchema = z.object({
  mealType: MealTypeEnum,
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(140),
        servings: z.number().min(0.1).max(20).default(1),
        servingLabel: z.string().trim().max(80).default('estimated portion'),
        calories: z.number().min(0).max(3000),
        proteinG: z.number().min(0).max(250),
        carbsG: z.number().min(0).max(400),
        fatG: z.number().min(0).max(250),
        fiberG: z.number().min(0).max(80).default(0),
      }),
    )
    .min(1)
    .max(12),
});
export type ConfirmFoodRecognitionInput = z.infer<typeof confirmFoodRecognitionSchema>;

export interface FoodRecognitionJobDto {
  id: string;
  status: 'needs_confirmation' | 'confirmed' | 'failed';
  dishSummary: string;
  items: Array<{
    name: string;
    portionEstimate: string;
    confidence: number;
    estimatedCalories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
    nutritionSource: 'ai_estimated';
    matchedCatalogName?: string;
  }>;
  portionUncertaintyNote: string;
  imageStored: boolean;
  modelVersion: string;
  promptVersion: string;
  confirmedFoodLogIds: string[];
  disclaimer: string;
  createdAt: string;
}
