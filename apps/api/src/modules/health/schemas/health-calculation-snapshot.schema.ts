import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import type { BmiCategory } from '@fitmind/shared';

@Schema({ collection: 'health_calculation_snapshots', timestamps: false })
export class HealthCalculationSnapshot {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  version: string;

  @Prop({ required: true })
  bmi: number;

  @Prop({ required: true })
  bmiCategory: BmiCategory;

  @Prop({ required: true })
  bmrKcal: number;

  @Prop({ required: true })
  tdeeKcal: number;

  @Prop({ required: true })
  targetKcal: number;

  @Prop({ required: true })
  weightKg: number;

  @Prop({ required: true })
  heightCm: number;

  @Prop({ type: SchemaTypes.Mixed, default: {} })
  inputsSnapshot: Record<string, unknown>;

  @Prop({ required: true, default: () => new Date() })
  calculatedAt: Date;

  @Prop({ default: 1 })
  schemaVersion: number;
}

export type HealthCalculationSnapshotDocument =
  HydratedDocument<HealthCalculationSnapshot>;
export const HealthCalculationSnapshotSchema = SchemaFactory.createForClass(
  HealthCalculationSnapshot,
);
HealthCalculationSnapshotSchema.index({ userId: 1, calculatedAt: -1 });
