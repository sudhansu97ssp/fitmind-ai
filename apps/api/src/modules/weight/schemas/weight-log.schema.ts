import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { ProvenanceSource } from '@fitmind/shared';

@Schema({ collection: 'weight_logs', timestamps: true })
export class WeightLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, min: 25, max: 350 })
  weightKg: number;

  @Prop({ type: Number, default: undefined })
  bmiAtEntry?: number;

  @Prop({ required: true })
  loggedAt: Date;

  @Prop({ required: true })
  dateLocal: string; // YYYY-MM-DD in user timezone

  @Prop({ type: String, default: '', maxlength: 300 })
  note: string;

  @Prop({
    type: String,
    enum: ['manual', 'imported', 'ai_estimated', 'external_provider'],
    default: 'manual',
  })
  source: ProvenanceSource;

  @Prop({ default: 1 })
  schemaVersion: number;

  createdAt: Date;
  updatedAt: Date;
}

export type WeightLogDocument = HydratedDocument<WeightLog>;
export const WeightLogSchema = SchemaFactory.createForClass(WeightLog);
WeightLogSchema.index({ userId: 1, loggedAt: -1 });
WeightLogSchema.index({ userId: 1, dateLocal: -1 });
