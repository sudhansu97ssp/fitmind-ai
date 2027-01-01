import { Global, Injectable, Module } from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';

@Schema({ collection: 'outbox_events', timestamps: true })
export class OutboxEvent {
  _id: Types.ObjectId;

  @Prop({ required: true })
  aggregateType: string;

  @Prop({ required: true })
  aggregateId: string;

  @Prop({ required: true })
  eventType: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: SchemaTypes.Mixed, default: {} })
  payload: Record<string, unknown>;

  @Prop({
    type: String,
    enum: ['pending', 'processing', 'done', 'dead_letter'],
    default: 'pending',
  })
  status: 'pending' | 'processing' | 'done' | 'dead_letter';

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ default: () => new Date() })
  nextRunAt: Date;

  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  @Prop({ required: true, unique: true })
  idempotencyKey: string;

  @Prop({ type: String, default: null })
  lastError: string | null;

  createdAt: Date;
}

export type OutboxEventDocument = HydratedDocument<OutboxEvent>;
export const OutboxEventSchema = SchemaFactory.createForClass(OutboxEvent);
OutboxEventSchema.index({ status: 1, nextRunAt: 1 });

@Injectable()
export class OutboxService {
  constructor(
    @InjectModel(OutboxEvent.name)
    private readonly outboxModel: Model<OutboxEventDocument>,
  ) {}

  async enqueue(params: {
    userId: string;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    payload?: Record<string, unknown>;
    idempotencyKey: string;
  }): Promise<void> {
    await this.outboxModel.updateOne(
      { idempotencyKey: params.idempotencyKey },
      {
        $setOnInsert: {
          userId: new Types.ObjectId(params.userId),
          aggregateType: params.aggregateType,
          aggregateId: params.aggregateId,
          eventType: params.eventType,
          payload: params.payload ?? {},
          status: 'pending',
          attempts: 0,
          nextRunAt: new Date(),
          lockedUntil: null,
          idempotencyKey: params.idempotencyKey,
        },
      },
      { upsert: true },
    );
  }

  async claimNextBatch(
    batchSize = 20,
    leaseMs = 60_000,
  ): Promise<OutboxEventDocument[]> {
    const claimed: OutboxEventDocument[] = [];
    const now = new Date();
    const leaseUntil = new Date(Date.now() + leaseMs);

    for (let i = 0; i < batchSize; i += 1) {
      const doc = await this.outboxModel.findOneAndUpdate(
        {
          $or: [
            { status: 'pending', nextRunAt: { $lte: now } },
            { status: 'processing', lockedUntil: { $lte: now } },
          ],
        },
        {
          $set: { status: 'processing', lockedUntil: leaseUntil },
          $inc: { attempts: 1 },
        },
        { new: true, sort: { nextRunAt: 1 } },
      );
      if (!doc) break;
      claimed.push(doc);
    }

    return claimed;
  }

  async markDone(id: Types.ObjectId): Promise<void> {
    await this.outboxModel.updateOne(
      { _id: id },
      { $set: { status: 'done', lockedUntil: null, lastError: null } },
    );
  }

  async markFailed(doc: OutboxEventDocument, errorMsg: string): Promise<void> {
    const dead = doc.attempts >= 5;
    const backoffMs = Math.min(60 * 60 * 1000, Math.pow(2, doc.attempts) * 30_000);
    await this.outboxModel.updateOne(
      { _id: doc._id },
      {
        $set: {
          status: dead ? 'dead_letter' : 'pending',
          lockedUntil: null,
          nextRunAt: new Date(Date.now() + backoffMs),
          lastError: errorMsg.slice(0, 300),
        },
      },
    );
  }
}

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: OutboxEvent.name, schema: OutboxEventSchema }]),
  ],
  providers: [OutboxService],
  exports: [OutboxService, MongooseModule],
})
export class OutboxModule {}
