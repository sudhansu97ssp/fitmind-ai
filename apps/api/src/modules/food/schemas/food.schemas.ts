import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type {
  FoodRegion,
  MealType,
  NutritionSource,
  ProvenanceSource,
} from '@fitmind/shared';

@Schema({ collection: 'food_items', timestamps: true })
export class FoodItem {
  _id: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ type: [String], default: [] })
  aliases: string[];

  @Prop({ type: String, enum: ['odisha', 'pan_india', 'global'], default: 'pan_india' })
  region: FoodRegion;

  @Prop({ type: String, default: undefined })
  barcode?: string;

  @Prop({ required: true, min: 1 })
  servingSizeG: number;

  @Prop({ required: true })
  servingLabel: string;

  @Prop({ required: true, min: 0 })
  calories: number;

  @Prop({ required: true, min: 0 })
  proteinG: number;

  @Prop({ required: true, min: 0 })
  carbsG: number;

  @Prop({ required: true, min: 0 })
  fatG: number;

  @Prop({ default: 0, min: 0 })
  fiberG: number;

  @Prop({
    type: String,
    enum: ['ifct_2017', 'usda_fdc', 'user_custom', 'ai_estimated'],
    default: 'ifct_2017',
  })
  nutritionSource: NutritionSource;

  @Prop({ default: true })
  isSystem: boolean;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  ownerUserId: Types.ObjectId | null;

  @Prop({ default: true })
  verified: boolean;

  @Prop({ default: 1 })
  schemaVersion: number;
}

export type FoodItemDocument = HydratedDocument<FoodItem>;
export const FoodItemSchema = SchemaFactory.createForClass(FoodItem);
FoodItemSchema.index({ name: 'text', aliases: 'text' });
FoodItemSchema.index({ isSystem: 1, region: 1 });
FoodItemSchema.index(
  { barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } },
);

@Schema({ collection: 'food_logs', timestamps: true })
export class FoodLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FoodItem', default: null })
  foodItemId: Types.ObjectId | null;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ type: String, enum: ['breakfast', 'lunch', 'dinner', 'snack'], required: true })
  mealType: MealType;

  @Prop({ required: true, min: 0.1 })
  servings: number;

  @Prop({ default: '1 serving' })
  servingLabel: string;

  @Prop({ required: true, min: 0 })
  calories: number;

  @Prop({ required: true, min: 0 })
  proteinG: number;

  @Prop({ required: true, min: 0 })
  carbsG: number;

  @Prop({ required: true, min: 0 })
  fatG: number;

  @Prop({ default: 0, min: 0 })
  fiberG: number;

  @Prop({
    type: String,
    enum: ['ifct_2017', 'usda_fdc', 'user_custom', 'ai_estimated'],
    default: 'user_custom',
  })
  nutritionSource: NutritionSource;

  @Prop({
    type: String,
    enum: ['manual', 'imported', 'ai_estimated', 'external_provider'],
    default: 'manual',
  })
  source: ProvenanceSource;

  @Prop({ required: true })
  dateLocal: string;

  @Prop({ required: true })
  loggedAt: Date;

  @Prop({ default: '' })
  note: string;

  @Prop({ default: 1 })
  schemaVersion: number;
}

export type FoodLogDocument = HydratedDocument<FoodLog>;
export const FoodLogSchema = SchemaFactory.createForClass(FoodLog);
FoodLogSchema.index({ userId: 1, dateLocal: -1 });
FoodLogSchema.index({ userId: 1, loggedAt: -1 });

@Schema({ collection: 'food_favorites', timestamps: true })
export class FoodFavorite {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'FoodItem', required: true })
  foodItemId: Types.ObjectId;
}

export type FoodFavoriteDocument = HydratedDocument<FoodFavorite>;
export const FoodFavoriteSchema = SchemaFactory.createForClass(FoodFavorite);
FoodFavoriteSchema.index({ userId: 1, foodItemId: 1 }, { unique: true });
