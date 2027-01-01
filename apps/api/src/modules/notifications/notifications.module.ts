import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  ServiceUnavailableException,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  createReminderSchema,
  registerPushSubscriptionSchema,
  snoozeNotificationSchema,
  updateNotificationPrefsSchema,
  type CreateReminderInput,
  type NotificationCategory,
  type NotificationDto,
  type NotificationPreferencesDto,
  type NotificationStatus,
  type RegisterPushSubscriptionInput,
  type SnoozeNotificationInput,
  type UpdateNotificationPrefsInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  PUSH_PROVIDER,
  type PushNotificationProvider,
} from '../../providers/notifications/push.module';

@Schema({ collection: 'notifications', timestamps: true })
export class NotificationRecord {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  category: NotificationCategory;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  body: string;

  @Prop({ type: String, enum: ['in_app', 'push', 'email'], default: 'in_app' })
  channel: 'in_app' | 'push' | 'email';

  @Prop({
    type: String,
    enum: ['scheduled', 'claimed', 'sent', 'failed', 'read', 'snoozed', 'dismissed'],
    default: 'scheduled',
  })
  status: NotificationStatus;

  @Prop({ required: true })
  scheduledFor: Date;

  @Prop({ type: Date, default: null })
  sentAt: Date | null;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  @Prop({ type: Date, default: null })
  snoozedUntil: Date | null;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ type: Date, default: null })
  lockedUntil: Date | null;

  @Prop({ required: true, unique: true })
  idempotencyKey: string;

  @Prop({ type: String, default: null })
  errorMessage: string | null;

  createdAt: Date;
}

export type NotificationDocument = HydratedDocument<NotificationRecord>;
export const NotificationSchema = SchemaFactory.createForClass(NotificationRecord);
NotificationSchema.index({ status: 1, scheduledFor: 1 });
NotificationSchema.index({ userId: 1, createdAt: -1 });

@Schema({ collection: 'notification_preferences', timestamps: true })
export class NotificationPreference {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ type: SchemaTypes.Mixed, default: { inApp: true, push: false, email: false } })
  channels: NotificationPreferencesDto['channels'];

  @Prop({
    type: SchemaTypes.Mixed,
    default: {
      meal: true,
      water: true,
      workout: true,
      sleep: true,
      weight: true,
      milestone: true,
      weekly_report: true,
    },
  })
  categories: NotificationPreferencesDto['categories'];

  @Prop({
    type: SchemaTypes.Mixed,
    default: { enabled: true, startLocal: '22:30', endLocal: '07:00' },
  })
  quietHours: NotificationPreferencesDto['quietHours'];

  @Prop({ default: 'Asia/Kolkata' })
  timezone: string;
}

export type NotificationPreferenceDocument = HydratedDocument<NotificationPreference>;
export const NotificationPreferenceSchema =
  SchemaFactory.createForClass(NotificationPreference);

@Schema({ collection: 'notification_subscriptions', timestamps: true })
export class NotificationSubscription {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ default: 'fcm' })
  provider: string;

  @Prop({ required: true, unique: true })
  token: string;

  @Prop({ default: 'Web browser' })
  deviceLabel: string;

  @Prop({ default: true })
  isActive: boolean;
}

export type NotificationSubscriptionDocument =
  HydratedDocument<NotificationSubscription>;
export const NotificationSubscriptionSchema = SchemaFactory.createForClass(
  NotificationSubscription,
);

function toDto(d: NotificationDocument): NotificationDto {
  return {
    id: d._id.toString(),
    category: d.category,
    title: d.title,
    body: d.body,
    channel: d.channel,
    status: d.status,
    scheduledFor: d.scheduledFor.toISOString(),
    sentAt: d.sentAt?.toISOString(),
    readAt: d.readAt?.toISOString(),
    snoozedUntil: d.snoozedUntil?.toISOString(),
    attempts: d.attempts,
    errorMessage: d.errorMessage ?? undefined,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

function isInQuietHours(
  now: Date,
  quietHours: { enabled: boolean; startLocal: string; endLocal: string },
  timezone: string,
): boolean {
  if (!quietHours.enabled) return false;
  let hhmm = '12:00';
  try {
    hhmm = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);
  } catch {
    hhmm = now.toISOString().slice(11, 16);
  }
  const { startLocal, endLocal } = quietHours;
  if (startLocal <= endLocal) {
    return hhmm >= startLocal && hhmm < endLocal;
  }
  // Overnight quiet window (e.g., 22:30 -> 07:00)
  return hhmm >= startLocal || hhmm < endLocal;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectModel(NotificationRecord.name)
    private readonly notifModel: Model<NotificationDocument>,
    @InjectModel(NotificationPreference.name)
    private readonly prefModel: Model<NotificationPreferenceDocument>,
    @InjectModel(NotificationSubscription.name)
    private readonly subModel: Model<NotificationSubscriptionDocument>,
    @Inject(PUSH_PROVIDER) private readonly pushProvider: PushNotificationProvider,
  ) {}

  getPushStatus() {
    return {
      configured: this.pushProvider.isConfigured(),
      provider: 'firebase-cloud-messaging',
    };
  }

  async getPreferences(userId: string): Promise<NotificationPreferencesDto> {
    const oid = new Types.ObjectId(userId);
    const doc = await this.prefModel.findOneAndUpdate(
      { userId: oid },
      { $setOnInsert: { userId: oid } },
      { upsert: true, new: true },
    );
    return {
      channels: doc.channels,
      categories: doc.categories,
      quietHours: doc.quietHours,
      timezone: doc.timezone,
    };
  }

  async updatePreferences(
    userId: string,
    input: UpdateNotificationPrefsInput,
  ): Promise<NotificationPreferencesDto> {
    const current = await this.getPreferences(userId);
    const merged: NotificationPreferencesDto = {
      channels: { ...current.channels, ...(input.channels ?? {}) },
      categories: { ...current.categories, ...(input.categories ?? {}) },
      quietHours: input.quietHours ?? current.quietHours,
      timezone: input.timezone ?? current.timezone,
    };
    await this.prefModel.updateOne(
      { userId: new Types.ObjectId(userId) },
      { $set: merged },
      { upsert: true },
    );
    return merged;
  }

  async list(userId: string): Promise<NotificationDto[]> {
    const docs = await this.notifModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ scheduledFor: -1 })
      .limit(100);
    return docs.map(toDto);
  }

  async createReminder(
    userId: string,
    input: CreateReminderInput,
  ): Promise<NotificationDto> {
    const doc = await this.notifModel.create({
      userId: new Types.ObjectId(userId),
      category: input.category,
      title: input.title,
      body: input.body,
      channel: input.channel,
      status: 'scheduled',
      scheduledFor: new Date(input.scheduledFor),
      idempotencyKey: `rem:${userId}:${randomUUID()}`,
    });
    return toDto(doc);
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Notification not found');
    const doc = await this.notifModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'read', readAt: new Date() } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Notification not found');
    return toDto(doc);
  }

  async snooze(
    userId: string,
    id: string,
    input: SnoozeNotificationInput,
  ): Promise<NotificationDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Notification not found');
    const next = new Date(Date.now() + input.minutes * 60_000);
    const doc = await this.notifModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'snoozed', snoozedUntil: next, scheduledFor: next } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Notification not found');
    return toDto(doc);
  }

  async dismiss(userId: string, id: string): Promise<NotificationDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Notification not found');
    const doc = await this.notifModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'dismissed' } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Notification not found');
    return toDto(doc);
  }

  async registerSubscription(userId: string, input: RegisterPushSubscriptionInput) {
    const doc = await this.subModel.findOneAndUpdate(
      { token: input.token },
      {
        $set: {
          userId: new Types.ObjectId(userId),
          provider: 'fcm',
          deviceLabel: input.deviceLabel,
          isActive: true,
        },
      },
      { upsert: true, new: true },
    );
    return { id: doc._id.toString(), deviceLabel: doc.deviceLabel, isActive: doc.isActive };
  }

  async removeSubscription(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Subscription not found');
    const res = await this.subModel.deleteOne({
      _id: id,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Subscription not found');
    return { deleted: true };
  }

  async sendTestPush(userId: string) {
    if (!this.pushProvider.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'FCM_NOT_CONFIGURED',
        message:
          'Firebase Cloud Messaging credentials are not configured yet. No push notification was sent.',
      });
    }
    const subs = await this.subModel
      .find({ userId: new Types.ObjectId(userId), isActive: true })
      .select('token')
      .lean();
    if (subs.length === 0) {
      throw new NotFoundException({
        code: 'NO_PUSH_SUBSCRIPTIONS',
        message: 'No registered push devices found for your account.',
      });
    }
    return this.pushProvider.sendToTokens(
      subs.map((s) => s.token),
      'FitMind AI Test Push',
      'Your push notification channel is connected.',
    );
  }

  /**
   * Persistent Cron dispatcher — atomic claims, quiet hours, retry handling.
   */
  async dispatchDue(batchSize = 25): Promise<{ processed: number; sent: number; deferred: number; failed: number }> {
    const now = new Date();
    let processed = 0;
    let sent = 0;
    let deferred = 0;
    let failed = 0;

    for (let i = 0; i < batchSize; i += 1) {
      const doc = await this.notifModel.findOneAndUpdate(
        {
          status: { $in: ['scheduled', 'snoozed'] },
          scheduledFor: { $lte: now },
        },
        {
          $set: { status: 'claimed', lockedUntil: new Date(Date.now() + 60_000) },
          $inc: { attempts: 1 },
        },
        { new: true, sort: { scheduledFor: 1 } },
      );
      if (!doc) break;
      processed += 1;

      const prefs = await this.getPreferences(doc.userId.toString());
      if (isInQuietHours(now, prefs.quietHours, prefs.timezone)) {
        const nextCheck = new Date(Date.now() + 30 * 60_000);
        await this.notifModel.updateOne(
          { _id: doc._id },
          { $set: { status: 'scheduled', scheduledFor: nextCheck, lockedUntil: null } },
        );
        deferred += 1;
        continue;
      }

      if (doc.channel === 'in_app') {
        await this.notifModel.updateOne(
          { _id: doc._id },
          { $set: { status: 'sent', sentAt: new Date(), lockedUntil: null } },
        );
        sent += 1;
      } else {
        const subs = await this.subModel
          .find({ userId: doc.userId, isActive: true })
          .select('token')
          .lean();
        const res = await this.pushProvider.sendToTokens(
          subs.map((s) => s.token),
          doc.title,
          doc.body,
        );
        if (res.sent) {
          await this.notifModel.updateOne(
            { _id: doc._id },
            { $set: { status: 'sent', sentAt: new Date(), lockedUntil: null } },
          );
          sent += 1;
        } else {
          await this.notifModel.updateOne(
            { _id: doc._id },
            {
              $set: {
                status: 'failed',
                errorMessage: res.error ?? 'Push delivery failed',
                lockedUntil: null,
              },
            },
          );
          failed += 1;
        }
      }
    }

    return { processed, sent, deferred, failed };
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('api/v1/notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get('push-status')
  @ApiOperation({ summary: 'Honest Firebase Cloud Messaging configuration status' })
  pushStatus() {
    return this.service.getPushStatus();
  }

  @Get()
  @ApiOperation({ summary: 'List notification history & scheduled reminders' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('reminders')
  @ApiOperation({ summary: 'Schedule a persistent reminder' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createReminderSchema)) body: CreateReminderInput,
  ) {
    return this.service.createReminder(user.id, body);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark notification as read' })
  markRead(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.markRead(user.id, id);
  }

  @Post(':id/snooze')
  @ApiOperation({ summary: 'Snooze notification reminder' })
  snooze(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(snoozeNotificationSchema)) body: SnoozeNotificationInput,
  ) {
    return this.service.snooze(user.id, id, body);
  }

  @Post(':id/dismiss')
  @ApiOperation({ summary: 'Dismiss notification' })
  dismiss(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.dismiss(user.id, id);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification channels, categories & quiet hours' })
  getPrefs(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getPreferences(user.id);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Update notification preferences & quiet hours' })
  putPrefs(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateNotificationPrefsSchema))
    body: UpdateNotificationPrefsInput,
  ) {
    return this.service.updatePreferences(user.id, body);
  }

  @Post('subscriptions')
  @ApiOperation({ summary: 'Register FCM Web Push device token' })
  subscribe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(registerPushSubscriptionSchema))
    body: RegisterPushSubscriptionInput,
  ) {
    return this.service.registerSubscription(user.id, body);
  }

  @Delete('subscriptions/:id')
  @ApiOperation({ summary: 'Remove push subscription' })
  unsubscribe(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.removeSubscription(user.id, id);
  }

  @Post('test')
  @ApiOperation({ summary: 'Attempt real FCM test push (never simulated)' })
  testPush(@CurrentUser() user: AuthenticatedUser) {
    return this.service.sendTestPush(user.id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: NotificationRecord.name, schema: NotificationSchema },
      { name: NotificationPreference.name, schema: NotificationPreferenceSchema },
      { name: NotificationSubscription.name, schema: NotificationSubscriptionSchema },
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService, MongooseModule],
})
export class NotificationsModule {}
