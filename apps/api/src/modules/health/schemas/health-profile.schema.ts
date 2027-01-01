import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type {
  ActivityLevel,
  BiologicalSex,
  CuisinePreference,
  DietaryPreference,
  HealthGoal,
  UnitSystem,
} from '@fitmind/shared';

@Schema({ _id: false })
export class WorkoutSchedule {
  @Prop({ default: 3, min: 0, max: 7 })
  daysPerWeek: number;

  @Prop({ type: String, enum: ['morning', 'afternoon', 'evening', 'flexible'], default: 'morning' })
  preferredTime: 'morning' | 'afternoon' | 'evening' | 'flexible';

  @Prop({ default: 45, min: 10, max: 240 })
  sessionMinutes: number;
}

@Schema({ _id: false })
export class SleepSchedule {
  @Prop({ default: '23:00' })
  bedtimeLocal: string;

  @Prop({ default: '07:00' })
  wakeTimeLocal: string;

  @Prop({ default: 7.5, min: 4, max: 12 })
  targetHours: number;
}

@Schema({ collection: 'health_profiles', timestamps: true })
export class HealthProfile {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  dateOfBirth: string;

  @Prop({ type: String, enum: ['male', 'female', 'prefer_not_to_say'], required: true })
  biologicalSex: BiologicalSex;

  @Prop({ required: true, min: 100, max: 250 })
  heightCm: number;

  @Prop({ required: true, min: 25, max: 350 })
  currentWeightKg: number;

  @Prop({ required: true, min: 25, max: 350 })
  targetWeightKg: number;

  @Prop({
    type: String,
    enum: ['vegetarian', 'vegan', 'eggetarian', 'non_vegetarian'],
    required: true,
  })
  dietaryPreference: DietaryPreference;

  @Prop({ type: [String], default: [] })
  foodAllergies: string[];

  @Prop({
    type: String,
    enum: ['sedentary', 'lightly_active', 'moderately_active', 'very_active', 'extremely_active'],
    required: true,
  })
  activityLevel: ActivityLevel;

  @Prop({ type: WorkoutSchedule, default: () => ({}) })
  workoutSchedule: WorkoutSchedule;

  @Prop({ type: [String], default: ['odisha', 'north_indian'] })
  preferredCuisines: CuisinePreference[];

  @Prop({ type: String, default: '' })
  dailyRoutine?: string;

  @Prop({ type: SleepSchedule, default: () => ({}) })
  sleepSchedule: SleepSchedule;

  @Prop({ type: [String], default: [] })
  healthConsiderations: string[];

  @Prop({ type: [String], required: true })
  goals: HealthGoal[];

  // Stored only when user grants sensitiveHealthFields consent
  @Prop({ type: Boolean, default: undefined })
  pregnancyOrNursing?: boolean;

  @Prop({ default: 'Asia/Kolkata' })
  timezone: string;

  @Prop({ type: String, enum: ['metric', 'imperial'], default: 'metric' })
  units: UnitSystem;

  @Prop({ type: Date, default: null })
  onboardingCompletedAt: Date | null;

  @Prop({ default: 1 })
  schemaVersion: number;

  createdAt: Date;
  updatedAt: Date;
}

export type HealthProfileDocument = HydratedDocument<HealthProfile>;
export const HealthProfileSchema = SchemaFactory.createForClass(HealthProfile);
