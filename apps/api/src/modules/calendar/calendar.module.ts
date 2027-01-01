import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  ServiceUnavailableException,
  Module,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  createCalendarEventSchema,
  type CalendarEventDto,
  type CreateCalendarEventInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { EnvConfig } from '../../config/env.config';

@Schema({ collection: 'calendar_connections', timestamps: true })
export class CalendarConnection {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true, default: 'google_calendar' })
  provider: 'google_calendar';
  @Prop({ default: false }) connected: boolean;
  @Prop({ type: String, default: undefined }) externalCalendarEmail?: string;
  @Prop({ type: String, default: 'disconnected' })
  status: 'connected' | 'disconnected' | 'error';
  @Prop({ type: Date, default: undefined }) lastSyncedAt?: Date;
  updatedAt: Date;
}
export type CalendarConnectionDocument = HydratedDocument<CalendarConnection>;
export const CalendarConnectionSchema = SchemaFactory.createForClass(CalendarConnection);

@Schema({ collection: 'calendar_events', timestamps: true })
export class CalendarEvent {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ type: String, required: true })
  eventType: CreateCalendarEventInput['eventType'];
  @Prop({ type: Date, required: true, index: true }) startsAt: Date;
  @Prop({ required: true, min: 5, max: 480 }) durationMin: number;
  @Prop({ type: String, required: true, default: 'none' })
  recurrence: CreateCalendarEventInput['recurrence'];
  @Prop({ required: true, default: 'Asia/Kolkata' }) timezone: string;
  @Prop({ default: false }) completed: boolean;
  @Prop({ type: String, required: true, default: 'local_only' })
  externalSyncStatus: CalendarEventDto['externalSyncStatus'];
  @Prop({ type: String, default: undefined }) externalEventId?: string;
  updatedAt: Date;
}
export type CalendarEventDocument = HydratedDocument<CalendarEvent>;
export const CalendarEventSchema = SchemaFactory.createForClass(CalendarEvent);
CalendarEventSchema.index({ userId: 1, startsAt: 1 });

const rescheduleSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  durationMin: z.number().int().min(5).max(480).optional(),
});

const completeSchema = z.object({
  completed: z.boolean().default(true),
});

function toDto(d: CalendarEventDocument): CalendarEventDto {
  return {
    id: d._id.toString(),
    title: d.title,
    eventType: d.eventType,
    startsAt: d.startsAt.toISOString(),
    durationMin: d.durationMin,
    recurrence: d.recurrence,
    timezone: d.timezone,
    completed: d.completed,
    externalSyncStatus: d.externalSyncStatus,
  };
}

@Injectable()
export class CalendarService {
  constructor(
    @InjectModel(CalendarEvent.name) private readonly eventModel: Model<CalendarEventDocument>,
    @InjectModel(CalendarConnection.name)
    private readonly connectionModel: Model<CalendarConnectionDocument>,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  private isGoogleCalendarConfigured(): boolean {
    const clientId = this.config.get('GOOGLE_CLIENT_ID', { infer: true });
    return Boolean(clientId && process.env.GOOGLE_CALENDAR_OAUTH_ENABLED === 'true');
  }

  async getConnection(userId: string) {
    const conn = await this.connectionModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean();
    const oauthConfigured = this.isGoogleCalendarConfigured();
    return {
      provider: 'google_calendar' as const,
      connected: Boolean(conn?.connected),
      oauthConfigured,
      status: conn?.status ?? 'disconnected',
      externalCalendarEmail: conn?.externalCalendarEmail ?? null,
      lastSyncedAt: conn?.lastSyncedAt?.toISOString() ?? null,
      note: oauthConfigured
        ? 'Google Calendar OAuth is available. External events are only created with your explicit authorization.'
        : 'Google Calendar OAuth credentials are not configured on this server. Events stay safely stored inside FitMind AI locally.',
    };
  }

  async initiateGoogleConnect(userId: string) {
    if (!this.isGoogleCalendarConfigured()) {
      throw new ServiceUnavailableException({
        code: 'CALENDAR_OAUTH_NOT_CONFIGURED',
        message:
          'Google Calendar OAuth is not configured on this server yet. No external calendar access was granted and no events were synced.',
      });
    }
    // Never fabricate OAuth URLs or tokens
    throw new ServiceUnavailableException({
      code: 'CALENDAR_OAUTH_NOT_IMPLEMENTED',
      message: 'Google Calendar OAuth callback is pending deployment configuration.',
    });
  }

  async disconnectGoogle(userId: string) {
    await this.connectionModel.updateOne(
      { userId: new Types.ObjectId(userId) },
      { $set: { connected: false, status: 'disconnected' }, $unset: { externalCalendarEmail: '' } },
    );
    return { disconnected: true };
  }

  private async findConflictTitle(
    userId: Types.ObjectId,
    startsAt: Date,
    durationMin: number,
    excludeId?: string,
  ): Promise<string | null> {
    const endsAt = new Date(startsAt.getTime() + durationMin * 60000);
    const windowStart = new Date(startsAt.getTime() - 8 * 3600000);
    const candidates = await this.eventModel
      .find({
        userId,
        completed: false,
        startsAt: { $gte: windowStart, $lt: endsAt },
        ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
      })
      .lean();
    for (const c of candidates) {
      const cStart = new Date(c.startsAt).getTime();
      const cEnd = cStart + c.durationMin * 60000;
      if (cStart < endsAt.getTime() && cEnd > startsAt.getTime()) {
        return c.title;
      }
    }
    return null;
  }

  async listEvents(userId: string): Promise<CalendarEventDto[]> {
    const docs = await this.eventModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ startsAt: 1 })
      .limit(100);
    return docs.map(toDto);
  }

  async createEvent(userId: string, input: CreateCalendarEventInput) {
    const oid = new Types.ObjectId(userId);
    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException('Invalid startsAt timestamp');
    }
    const conflictTitle = await this.findConflictTitle(oid, startsAt, input.durationMin);
    const doc = await this.eventModel.create({
      userId: oid,
      title: input.title,
      eventType: input.eventType,
      startsAt,
      durationMin: input.durationMin,
      recurrence: input.recurrence,
      timezone: input.timezone,
      completed: false,
      externalSyncStatus: 'local_only',
    });
    return {
      ...toDto(doc),
      conflictWarning: conflictTitle
        ? `Overlaps with "${conflictTitle}". Consider rescheduling one of them.`
        : null,
    };
  }

  async setCompleted(userId: string, id: string, completed: boolean): Promise<CalendarEventDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Calendar event not found');
    const doc = await this.eventModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { completed } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Calendar event not found');
    return toDto(doc);
  }

  async reschedule(userId: string, id: string, input: { startsAt: string; durationMin?: number }) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Calendar event not found');
    const oid = new Types.ObjectId(userId);
    const existing = await this.eventModel.findOne({ _id: id, userId: oid });
    if (!existing) throw new NotFoundException('Calendar event not found');

    const startsAt = new Date(input.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw new BadRequestException('Invalid startsAt');
    const durationMin = input.durationMin ?? existing.durationMin;
    const conflictTitle = await this.findConflictTitle(oid, startsAt, durationMin, id);

    existing.startsAt = startsAt;
    existing.durationMin = durationMin;
    await existing.save();

    return {
      ...toDto(existing),
      conflictWarning: conflictTitle
        ? `Overlaps with "${conflictTitle}".`
        : null,
    };
  }

  async removeEvent(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Calendar event not found');
    const res = await this.eventModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Calendar event not found');
    return { deleted: true };
  }
}

@ApiTags('Smart Calendar')
@ApiBearerAuth()
@Controller('api/v1/calendar')
export class CalendarController {
  constructor(private readonly service: CalendarService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listEvents(user.id);
  }

  @Get('connection')
  connection(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getConnection(user.id);
  }

  @Post('connect/google')
  connectGoogle(@CurrentUser() user: AuthenticatedUser) {
    return this.service.initiateGoogleConnect(user.id);
  }

  @Delete('connection')
  disconnect(@CurrentUser() user: AuthenticatedUser) {
    return this.service.disconnectGoogle(user.id);
  }

  @Post('events')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCalendarEventSchema)) body: CreateCalendarEventInput,
  ) {
    return this.service.createEvent(user.id, body);
  }

  @Patch('events/:id/complete')
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(completeSchema)) body: { completed: boolean },
  ) {
    return this.service.setCompleted(user.id, id, body.completed);
  }

  @Patch('events/:id/reschedule')
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rescheduleSchema)) body: { startsAt: string; durationMin?: number },
  ) {
    return this.service.reschedule(user.id, id, body);
  }

  @Delete('events/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.removeEvent(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CalendarConnection.name, schema: CalendarConnectionSchema },
      { name: CalendarEvent.name, schema: CalendarEventSchema },
    ]),
  ],
  controllers: [CalendarController],
  providers: [CalendarService],
  exports: [CalendarService, MongooseModule],
})
export class CalendarModule {}
