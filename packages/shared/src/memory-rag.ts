import { z } from 'zod';

// ---------------------------------------------------------------------------
// Phase 4 — Permission-Controlled AI Memory & User-Scoped RAG Engine
// ---------------------------------------------------------------------------

export const MemoryCategoryEnum = z.enum([
  'approved_preference',
  'food_preference',
  'routine',
  'historical_summary',
  'ai_observation',
]);
export type MemoryCategory = z.infer<typeof MemoryCategoryEnum>;

export const createMemoryItemSchema = z.object({
  category: MemoryCategoryEnum.default('approved_preference'),
  key: z.string().trim().min(2).max(80),
  value: z.string().trim().min(2).max(400),
  expiresAt: z.string().datetime({ offset: true }).optional(),
});
export type CreateMemoryItemInput = z.infer<typeof createMemoryItemSchema>;

export const updateMemoryItemSchema = z.object({
  value: z.string().trim().min(2).max(400).optional(),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
});
export type UpdateMemoryItemInput = z.infer<typeof updateMemoryItemSchema>;

export interface MemoryItemDto {
  id: string;
  category: MemoryCategory;
  key: string;
  value: string;
  source: 'user_approved' | 'ai_suggested';
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const ragSearchSchema = z.object({
  query: z.string().trim().min(2).max(300),
  limit: z.number().int().min(1).max(12).default(5),
});
export type RagSearchInput = z.infer<typeof ragSearchSchema>;

export interface RagChunkDto {
  id: string;
  sourceType: 'guideline' | 'user_document' | 'user_recipe' | 'user_memory';
  title: string;
  snippet: string;
  citation: string;
  score: number;
}
