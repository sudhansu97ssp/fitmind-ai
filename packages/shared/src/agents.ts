import { z } from 'zod';

// ---------------------------------------------------------------------------
// Phase 3 — Specialist Multi-Agent Framework (8 Agents sharing 1 Orchestrator)
// ---------------------------------------------------------------------------

export const SpecialistAgentIdEnum = z.enum([
  'health_intelligence',
  'nutrition',
  'fitness',
  'recovery',
  'medical_report',
  'predictive',
  'lifestyle_habit',
  'proactive',
]);
export type SpecialistAgentId = z.infer<typeof SpecialistAgentIdEnum>;

export interface SpecialistAgentMetaDto {
  id: SpecialistAgentId;
  name: string;
  role: string;
  domains: string[];
  tools: string[];
}

export const agentAnalyzeRequestSchema = z.object({
  question: z.string().trim().min(4, 'Enter a health question (at least 4 characters)').max(1200),
  preferredAgents: z.array(SpecialistAgentIdEnum).max(5).optional(),
});
export type AgentAnalyzeRequestInput = z.infer<typeof agentAnalyzeRequestSchema>;

export const agentSynthesisAiSchema = z.object({
  answer: z.string().min(10).max(2400),
  confirmedFacts: z.array(z.string().min(3).max(280)).min(1).max(8),
  possibleExplanations: z.array(z.string().min(3).max(280)).max(6).default([]),
  missingInformation: z.array(z.string().min(3).max(280)).max(6).default([]),
  actionPlan: z
    .array(
      z.object({
        agent: SpecialistAgentIdEnum,
        title: z.string().min(2).max(120),
        step: z.string().min(4).max(280),
      }),
    )
    .min(1)
    .max(6),
});

export interface AgentAnalyzeResultDto {
  question: string;
  mode: 'single_agent' | 'multi_agent';
  selectedAgents: SpecialistAgentId[];
  toolsExecuted: string[];
  answer: string;
  confirmedFacts: string[];
  possibleExplanations: string[];
  missingInformation: string[];
  actionPlan: Array<{
    agent: SpecialistAgentId;
    title: string;
    step: string;
  }>;
  safetyDisclaimer: string;
  modelVersion: string;
  promptVersion: string;
  generatedAt: string;
}
