import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { ProvenanceSource } from '@fitmind/shared';

@Schema({ collection: 'body_measurements', timestamps: true })
export class BodyMeasurement {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Number, min: 40, max: 220 })
  waistCm?: number;

  @Prop({ type: Number, min: 45, max: 220 })
  chestCm?: number;

  @Prop({ type: Number, min: 50, max: 220 })
  hipCm?: number;

  @Prop({ type: Number, min: 15, max: 90 })
  armCm?: number;

  @Prop({ type: Number, min: 25, max: 120 })
  thighCm?: number;

  @Prop({ type: Number, min: 20, max: 70 })
  neckCm?: number;

  @Prop({ type: Number, min: 3, max: 65 })
  bodyFatPct?: number;

  @Prop({ type: String, default: '', maxlength: 300 })
  note: string;

  @Prop({ required: true })
  recordedAt: Date;

  @Prop({ required: true })
  dateLocal: string;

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

export type BodyMeasurementDocument = HydratedDocument<BodyMeasurement>;
export const BodyMeasurementSchema = SchemaFactory.createForClass(BodyMeasurement);
BodyMeasurementSchema.index({ userId: 1, recordedAt: -1 });
