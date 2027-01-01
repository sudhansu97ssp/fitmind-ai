import { z } from 'zod';

// ---------------------------------------------------------------------------
// AI Health Coach
// ---------------------------------------------------------------------------

export const CoachContextTypeEnum = z.enum(['coach', 'diet', 'sleep', 'progress']);
export type CoachContextType = z.infer<typeof CoachContextTypeEnum>;

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  contextType: CoachContextTypeEnum.default('coach'),
});
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export const sendCoachMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});
export type SendCoachMessageInput = z.infer<typeof sendCoachMessageSchema>;

export const messageFeedbackSchema = z.object({
  feedback: z.enum(['up', 'down']).nullable(),
});
export type MessageFeedbackInput = z.infer<typeof messageFeedbackSchema>;

export const coachAiResponseSchema = z.object({
  reply: z.string().min(1).max(4000),
  suggestedTitle: z.string().min(2).max(100).optional(),
  followUps: z.array(z.string().min(2).max(120)).max(3).default([]),
});
export type CoachAiResponse = z.infer<typeof coachAiResponseSchema>;

export interface AiConversationDto {
  id: string;
  title: string;
  contextType: CoachContextType;
  lastMessageAt: string;
  createdAt: string;
}

export interface AiMessageDto {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  followUps: string[];
  model?: string;
  promptVersion?: string;
  feedback: 'up' | 'down' | null;
  createdAt: string;
}

export interface AiUsageSummaryDto {
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;
  planTier: string;
  totalTokensThisMonth: number;
}

// ---------------------------------------------------------------------------
// AI Daily Health Orchestrator
// ---------------------------------------------------------------------------

export const orchestratorRecItemSchema = z.object({
  id: z.string().min(1).max(40),
  category: z.enum(['nutrition', 'activity', 'hydration', 'recovery', 'habit', 'meal']),
  title: z.string().min(2).max(120),
  action: z.string().min(3).max(400),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
});

export const orchestratorAiResponseSchema = z.object({
  dailySummary: z.string().min(10).max(800),
  nutritionRecommendations: z.array(orchestratorRecItemSchema).min(1).max(4),
  activityRecommendations: z.array(orchestratorRecItemSchema).min(1).max(3),
  hydrationObservation: z.string().min(5).max(350),
  recoverySuggestions: z.array(z.string().min(3).max(250)).max(3).default([]),
  habitImprovements: z.array(z.string().min(3).max(250)).max(3).default([]),
  mealRecommendations: z.array(z.string().min(3).max(250)).max(4).default([]),
  reminderSuggestions: z.array(z.string().min(3).max(200)).max(4).default([]),
  safetyWarnings: z.array(z.string().min(3).max(300)).max(4).default([]),
});
export type OrchestratorAiResponse = z.infer<typeof orchestratorAiResponseSchema>;

export const recommendationItemToggleSchema = z.object({
  completed: z.boolean(),
});

export const recommendationFeedbackSchema = z.object({
  feedback: z.enum(['up', 'down']).nullable(),
});

export interface DailyRecommendationItemDto {
  id: string;
  category: 'nutrition' | 'activity' | 'hydration' | 'recovery' | 'habit' | 'meal';
  title: string;
  action: string;
  priority: 'high' | 'medium' | 'low';
  completed: boolean;
}

export interface DailyRecommendationDto {
  id: string;
  dateLocal: string;
  status: 'active' | 'completed' | 'dismissed';
  summary: string;
  items: DailyRecommendationItemDto[];
  hydrationObservation: string;
  recoverySuggestions: string[];
  habitImprovements: string[];
  mealRecommendations: string[];
  reminderSuggestions: string[];
  safetyWarnings: string[];
  dataGaps: string[];
  feedback: 'up' | 'down' | null;
  modelVersion: string;
  promptVersion: string;
  generatedAt: string;
  fromCache: boolean;
}
