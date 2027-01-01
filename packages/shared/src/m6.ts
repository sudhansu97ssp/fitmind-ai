import { z } from 'zod';

// ---------------------------------------------------------------------------
// Unified Health Timeline
// ---------------------------------------------------------------------------

export const HealthEventCategoryEnum = z.enum([
  'weight',
  'measurement',
  'food',
  'water',
  'diet_plan',
  'ai_insight',
  'activity',
  'workout',
  'sleep',
  'habit',
  'journal',
  'document',
  'milestone',
  'profile',
]);
export type HealthEventCategory = z.infer<typeof HealthEventCategoryEnum>;

export interface HealthEventDto {
  id: string;
  category: HealthEventCategory;
  eventType: string;
  sourceCollection: string;
  sourceId: string;
  title: string;
  summaryMeta: Record<string, string | number | boolean>;
  occurredAt: string;
  dateLocal: string;
}

export interface TimelineGroupDto {
  groupKey: string;
  events: HealthEventDto[];
}

export interface TimelineResponseDto {
  items: HealthEventDto[];
  groups: TimelineGroupDto[];
  total: number;
  page: number;
  limit: number;
  hasNext: boolean;
}

// ---------------------------------------------------------------------------
// Notifications & Preferences
// ---------------------------------------------------------------------------

export const NotificationCategoryEnum = z.enum([
  'meal',
  'water',
  'workout',
  'sleep',
  'weight',
  'milestone',
  'weekly_report',
  'custom',
]);
export type NotificationCategory = z.infer<typeof NotificationCategoryEnum>;

export const NotificationStatusEnum = z.enum([
  'scheduled',
  'claimed',
  'sent',
  'failed',
  'read',
  'snoozed',
  'dismissed',
]);
export type NotificationStatus = z.infer<typeof NotificationStatusEnum>;

export const createReminderSchema = z.object({
  category: NotificationCategoryEnum.default('custom'),
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(300),
  scheduledFor: z.string().datetime({ offset: true }),
  channel: z.enum(['in_app', 'push']).default('in_app'),
});
export type CreateReminderInput = z.infer<typeof createReminderSchema>;

export const snoozeNotificationSchema = z.object({
  minutes: z.number().int().min(5).max(1440).default(30),
});
export type SnoozeNotificationInput = z.infer<typeof snoozeNotificationSchema>;

export const updateNotificationPrefsSchema = z.object({
  channels: z
    .object({
      inApp: z.boolean(),
      push: z.boolean(),
      email: z.boolean(),
    })
    .partial()
    .optional(),
  categories: z
    .object({
      meal: z.boolean(),
      water: z.boolean(),
      workout: z.boolean(),
      sleep: z.boolean(),
      weight: z.boolean(),
      milestone: z.boolean(),
      weekly_report: z.boolean(),
    })
    .partial()
    .optional(),
  quietHours: z
    .object({
      enabled: z.boolean(),
      startLocal: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      endLocal: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    })
    .optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});
export type UpdateNotificationPrefsInput = z.infer<typeof updateNotificationPrefsSchema>;

export const registerPushSubscriptionSchema = z.object({
  token: z.string().trim().min(16).max(1024),
  deviceLabel: z.string().trim().max(80).default('Web browser'),
});
export type RegisterPushSubscriptionInput = z.infer<typeof registerPushSubscriptionSchema>;

export interface NotificationDto {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  channel: 'in_app' | 'push' | 'email';
  status: NotificationStatus;
  scheduledFor: string;
  sentAt?: string;
  readAt?: string;
  snoozedUntil?: string;
  attempts: number;
  errorMessage?: string;
  createdAt: string;
}

export interface NotificationPreferencesDto {
  channels: { inApp: boolean; push: boolean; email: boolean };
  categories: {
    meal: boolean;
    water: boolean;
    workout: boolean;
    sleep: boolean;
    weight: boolean;
    milestone: boolean;
    weekly_report: boolean;
  };
  quietHours: { enabled: boolean; startLocal: string; endLocal: string };
  timezone: string;
}
