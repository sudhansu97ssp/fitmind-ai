import { z } from 'zod';

export const UserRoleEnum = z.enum(['user', 'admin']);
export type UserRole = z.infer<typeof UserRoleEnum>;

export const UserStatusEnum = z.enum(['active', 'suspended', 'pending_delete']);
export type UserStatus = z.infer<typeof UserStatusEnum>;

export const PlanTierEnum = z.enum(['free', 'premium']);
export type PlanTier = z.infer<typeof PlanTierEnum>;

export const ProvenanceSourceEnum = z.enum([
  'manual',
  'imported',
  'ai_estimated',
  'external_provider',
]);
export type ProvenanceSource = z.infer<typeof ProvenanceSourceEnum>;

export const BiologicalSexEnum = z.enum(['male', 'female', 'prefer_not_to_say']);
export type BiologicalSex = z.infer<typeof BiologicalSexEnum>;

export const UnitSystemEnum = z.enum(['metric', 'imperial']);
export type UnitSystem = z.infer<typeof UnitSystemEnum>;

export const DietaryPreferenceEnum = z.enum([
  'vegetarian',
  'vegan',
  'eggetarian',
  'non_vegetarian',
]);
export type DietaryPreference = z.infer<typeof DietaryPreferenceEnum>;

export const ActivityLevelEnum = z.enum([
  'sedentary',
  'lightly_active',
  'moderately_active',
  'very_active',
  'extremely_active',
]);
export type ActivityLevel = z.infer<typeof ActivityLevelEnum>;

export const HealthGoalEnum = z.enum([
  'weight_loss',
  'weight_gain',
  'maintain_weight',
  'muscle_gain',
  'improve_fitness',
  'better_sleep',
  'balanced_nutrition',
]);
export type HealthGoal = z.infer<typeof HealthGoalEnum>;

export const CuisinePreferenceEnum = z.enum([
  'odisha',
  'north_indian',
  'south_indian',
  'east_indian',
  'west_indian',
  'continental',
  'mediterranean',
  'asian',
  'other',
]);
export type CuisinePreference = z.infer<typeof CuisinePreferenceEnum>;
