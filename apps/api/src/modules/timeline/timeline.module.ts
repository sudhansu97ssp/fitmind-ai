import {
  Controller,
  Get,
  Injectable,
  Param,
  Post,
  Query,
  NotFoundException,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import type {
  HealthEventCategory,
  HealthEventDto,
  TimelineGroupDto,
  TimelineResponseDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';

@Schema({ collection: 'health_events', timestamps: true })
export class HealthEvent {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  category: HealthEventCategory;

  @Prop({ required: true })
  eventType: string;

  @Prop({ required: true })
  sourceCollection: string;

  @Prop({ required: true })
  sourceId: string;

  @Prop({ required: true })
  title: string;

  // Minimal non-sensitive display metadata (references source doc instead of duplicating sensitive records)
  @Prop({ type: SchemaTypes.Mixed, default: {} })
  summaryMeta: Record<string, string | number | boolean>;

  @Prop({ required: true })
  occurredAt: Date;

  @Prop({ required: true })
  dateLocal: string;

  @Prop({ default: 1 })
  schemaVersion: number;
}

export type HealthEventDocument = HydratedDocument<HealthEvent>;
export const HealthEventSchema = SchemaFactory.createForClass(HealthEvent);
HealthEventSchema.index({ sourceCollection: 1, sourceId: 1 }, { unique: true });
HealthEventSchema.index({ userId: 1, occurredAt: -1 });
HealthEventSchema.index({ userId: 1, category: 1, occurredAt: -1 });

function getWeekKey(dateLocal: string): string {
  const d = new Date(`${dateLocal}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((d.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7,
    );
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function toDto(d: HealthEventDocument): HealthEventDto {
  return {
    id: d._id.toString(),
    category: d.category,
    eventType: d.eventType,
    sourceCollection: d.sourceCollection,
    sourceId: d.sourceId,
    title: d.title,
    summaryMeta: d.summaryMeta ?? {},
    occurredAt: d.occurredAt.toISOString(),
    dateLocal: d.dateLocal,
  };
}

@Injectable()
export class TimelineService {
  constructor(
    @InjectModel(HealthEvent.name) private readonly eventModel: Model<HealthEventDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async upsertEvent(params: {
    userId: Types.ObjectId;
    category: HealthEventCategory;
    eventType: string;
    sourceCollection: string;
    sourceId: string;
    title: string;
    summaryMeta: Record<string, string | number | boolean>;
    occurredAt: Date;
    dateLocal: string;
  }) {
    await this.eventModel.updateOne(
      { sourceCollection: params.sourceCollection, sourceId: params.sourceId },
      { $set: params },
      { upsert: true },
    );
  }

  /**
   * Idempotent projection & orphan reconciliation across all real source collections.
   */
  async reconcileUserTimeline(userId: string): Promise<{ synced: number; pruned: number }> {
    const oid = new Types.ObjectId(userId);
    const activeRefs = new Set<string>();
    let synced = 0;

    const [weights, measurements, foods, waters, plans, recs] = await Promise.all([
      this.connection.collection('weight_logs').find({ userId: oid }).toArray(),
      this.connection.collection('body_measurements').find({ userId: oid }).toArray(),
      this.connection.collection('food_logs').find({ userId: oid }).toArray(),
      this.connection.collection('water_logs').find({ userId: oid }).toArray(),
      this.connection.collection('meal_plans').find({ userId: oid }).toArray(),
      this.connection.collection('ai_recommendations').find({ userId: oid }).toArray(),
    ]);

    for (const w of weights) {
      const sid = String(w._id);
      activeRefs.add(`weight_logs:${sid}`);
      await this.upsertEvent({
        userId: oid,
        category: 'weight',
        eventType: 'weight_logged',
        sourceCollection: 'weight_logs',
        sourceId: sid,
        title: `Weight logged: ${w.weightKg} kg`,
        summaryMeta: { weightKg: Number(w.weightKg), source: String(w.source ?? 'manual') },
        occurredAt: new Date(w.loggedAt),
        dateLocal: String(w.dateLocal),
      });
      synced += 1;
    }

    for (const m of measurements) {
      const sid = String(m._id);
      activeRefs.add(`body_measurements:${sid}`);
      await this.upsertEvent({
        userId: oid,
        category: 'measurement',
        eventType: 'measurement_logged',
        sourceCollection: 'body_measurements',
        sourceId: sid,
        title: `Body measurements logged${m.waistCm ? ` (waist ${m.waistCm} cm)` : ''}`,
        summaryMeta: { ...(m.waistCm ? { waistCm: Number(m.waistCm) } : {}) },
        occurredAt: new Date(m.recordedAt),
        dateLocal: String(m.dateLocal),
      });
      synced += 1;
    }

    for (const f of foods) {
      const sid = String(f._id);
      activeRefs.add(`food_logs:${sid}`);
      const kcal = Math.round(Number(f.calories) * Number(f.servings ?? 1));
      await this.upsertEvent({
        userId: oid,
        category: 'food',
        eventType: 'food_logged',
        sourceCollection: 'food_logs',
        sourceId: sid,
        title: `${String(f.mealType)} · ${String(f.name)} (~${kcal} kcal)`,
        summaryMeta: {
          calories: kcal,
          mealType: String(f.mealType),
          nutritionSource: String(f.nutritionSource ?? 'user_custom'),
        },
        occurredAt: new Date(f.loggedAt),
        dateLocal: String(f.dateLocal),
      });
      synced += 1;
    }

    for (const w of waters) {
      const sid = String(w._id);
      activeRefs.add(`water_logs:${sid}`);
      await this.upsertEvent({
        userId: oid,
        category: 'water',
        eventType: 'water_logged',
        sourceCollection: 'water_logs',
        sourceId: sid,
        title: `Hydration: +${Number(w.amountMl)} ml water`,
        summaryMeta: { amountMl: Number(w.amountMl) },
        occurredAt: new Date(w.loggedAt),
        dateLocal: String(w.dateLocal),
      });
      synced += 1;
    }

    for (const p of plans) {
      const sid = String(p._id);
      activeRefs.add(`meal_plans:${sid}`);
      const dt = new Date(p.createdAt ?? Date.now());
      await this.upsertEvent({
        userId: oid,
        category: 'diet_plan',
        eventType: 'meal_plan_generated',
        sourceCollection: 'meal_plans',
        sourceId: sid,
        title: `Diet plan: ${String(p.title)}`,
        summaryMeta: { targetCalories: Number(p.targetCalories ?? 0), type: String(p.type ?? 'daily') },
        occurredAt: dt,
        dateLocal: dt.toISOString().slice(0, 10),
      });
      synced += 1;
    }

    for (const r of recs) {
      const sid = String(r._id);
      activeRefs.add(`ai_recommendations:${sid}`);
      const dt = new Date(r.generatedAt ?? Date.now());
      await this.upsertEvent({
        userId: oid,
        category: 'ai_insight',
        eventType: 'daily_plan_generated',
        sourceCollection: 'ai_recommendations',
        sourceId: sid,
        title: `AI Daily Plan (${String(r.status)})`,
        summaryMeta: { status: String(r.status) },
        occurredAt: dt,
        dateLocal: String(r.dateLocal),
      });
      synced += 1;
    }

    // Prune orphaned events whose source record was deleted
    const existing = await this.eventModel
      .find({ userId: oid })
      .select('sourceCollection sourceId')
      .lean();
    const orphanIds = existing
      .filter((e) => !activeRefs.has(`${e.sourceCollection}:${e.sourceId}`))
      .map((e) => e._id);
    if (orphanIds.length > 0) {
      await this.eventModel.deleteMany({ _id: { $in: orphanIds } });
    }

    return { synced, pruned: orphanIds.length };
  }

  async getTimeline(
    userId: string,
    opts: {
      category?: string;
      q?: string;
      from?: string;
      to?: string;
      group?: 'day' | 'week';
      page?: number;
      limit?: number;
    },
  ): Promise<TimelineResponseDto> {
    const oid = new Types.ObjectId(userId);
    const filter: Record<string, unknown> = { userId: oid };

    if (opts.category && opts.category !== 'all') {
      filter.category = opts.category;
    }
    if (opts.q && opts.q.trim()) {
      const escaped = opts.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = new RegExp(escaped, 'i');
    }
    if (opts.from || opts.to) {
      const range: Record<string, string> = {};
      if (opts.from && /^\d{4}-\d{2}-\d{2}$/.test(opts.from)) range.$gte = opts.from;
      if (opts.to && /^\d{4}-\d{2}-\d{2}$/.test(opts.to)) range.$lte = opts.to;
      if (Object.keys(range).length > 0) filter.dateLocal = range;
    }

    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(100, Math.max(1, opts.limit ?? 30));
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      this.eventModel.find(filter).sort({ occurredAt: -1 }).skip(skip).limit(limit),
      this.eventModel.countDocuments(filter),
    ]);

    const items = docs.map(toDto);
    const groupMode = opts.group === 'week' ? 'week' : 'day';
    const groupMap = new Map<string, HealthEventDto[]>();
    for (const item of items) {
      const key = groupMode === 'week' ? getWeekKey(item.dateLocal) : item.dateLocal;
      const list = groupMap.get(key) ?? [];
      list.push(item);
      groupMap.set(key, list);
    }

    const groups: TimelineGroupDto[] = Array.from(groupMap.entries()).map(
      ([groupKey, events]) => ({ groupKey, events }),
    );

    return {
      items,
      groups,
      total,
      page,
      limit,
      hasNext: skip + items.length < total,
    };
  }

  async getEventById(userId: string, id: string): Promise<HealthEventDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Timeline event not found');
    const doc = await this.eventModel.findOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (!doc) throw new NotFoundException('Timeline event not found');
    return toDto(doc);
  }

  async exportTimeline(userId: string) {
    const docs = await this.eventModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ occurredAt: -1 })
      .limit(500);
    return {
      exportedAt: new Date().toISOString(),
      total: docs.length,
      events: docs.map(toDto),
    };
  }
}

@ApiTags('Health Timeline')
@ApiBearerAuth()
@Controller('api/v1/timeline')
export class TimelineController {
  constructor(private readonly timelineService: TimelineService) {}

  @Get()
  @ApiOperation({ summary: 'Get chronological unified health timeline with filters & grouping' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('category') category?: string,
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('group') group?: 'day' | 'week',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.timelineService.getTimeline(user.id, {
      category,
      q,
      from,
      to,
      group,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 30,
    });
  }

  @Post('reconcile')
  @ApiOperation({ summary: 'Idempotently reconcile HealthEvents across all user records' })
  reconcile(@CurrentUser() user: AuthenticatedUser) {
    return this.timelineService.reconcileUserTimeline(user.id);
  }

  @Get('export')
  @ApiOperation({ summary: 'Export timeline events as JSON' })
  exportData(@CurrentUser() user: AuthenticatedUser) {
    return this.timelineService.exportTimeline(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get timeline event details' })
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.timelineService.getEventById(user.id, id);
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: HealthEvent.name, schema: HealthEventSchema }])],
  controllers: [TimelineController],
  providers: [TimelineService],
  exports: [TimelineService, MongooseModule],
})
export class TimelineModule {}
