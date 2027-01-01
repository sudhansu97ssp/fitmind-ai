import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import type { ProactiveAlertDto } from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { DigitalTwinModule, DigitalTwinService } from '../digital-twin/digital-twin.module';

@Schema({ collection: 'proactive_alerts', timestamps: true })
export class ProactiveAlert {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true }) category: ProactiveAlertDto['category'];
  @Prop({ type: String, required: true }) severity: ProactiveAlertDto['severity'];
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) reason: string;
  @Prop({ required: true }) suggestedAction: string;
  @Prop({ required: true }) dedupKey: string;
  @Prop({ type: String, enum: ['active', 'dismissed', 'snoozed'], default: 'active' })
  status: 'active' | 'dismissed' | 'snoozed';
  @Prop({ type: String, enum: ['up', 'down'], default: null })
  feedback: 'up' | 'down' | null;
  @Prop({ type: Date, default: null }) snoozedUntil: Date | null;
  @Prop({ default: () => new Date() }) generatedAt: Date;
}

export type ProactiveAlertDocument = HydratedDocument<ProactiveAlert>;
export const ProactiveAlertSchema = SchemaFactory.createForClass(ProactiveAlert);
ProactiveAlertSchema.index({ userId: 1, dedupKey: 1 }, { unique: true });

function toDto(d: ProactiveAlertDocument): ProactiveAlertDto {
  return {
    id: d._id.toString(),
    category: d.category,
    severity: d.severity,
    title: d.title,
    reason: d.reason,
    suggestedAction: d.suggestedAction,
    dedupKey: d.dedupKey,
    status: d.status,
    feedback: d.feedback ?? null,
    snoozedUntil: d.snoozedUntil?.toISOString(),
    generatedAt: d.generatedAt.toISOString(),
  };
}

@Injectable()
export class ProactiveAssistantService {
  constructor(
    @InjectModel(ProactiveAlert.name) private readonly alertModel: Model<ProactiveAlertDocument>,
    private readonly twinService: DigitalTwinService,
  ) {}

  async listActive(userId: string): Promise<ProactiveAlertDto[]> {
    const now = new Date();
    const docs = await this.alertModel
      .find({
        userId: new Types.ObjectId(userId),
        $or: [
          { status: 'active' },
          { status: 'snoozed', snoozedUntil: { $lte: now } },
        ],
      })
      .sort({ generatedAt: -1 })
      .limit(15);
    return docs.map(toDto);
  }

  // Deterministic, deduped proactive evaluation (never treats missing days as zero!)
  async evaluateNow(userId: string): Promise<ProactiveAlertDto[]> {
    const oid = new Types.ObjectId(userId);
    const twin = await this.twinService.computeSnapshot(userId, '7d', false);
    const dateKey = twin.endDate;

    const candidates: Array<Omit<ProactiveAlertDto, 'id' | 'status' | 'feedback' | 'generatedAt'>> = [];

    if (twin.metrics.proteinG.daysLogged >= 2 && twin.metrics.proteinG.average !== null && twin.goalProgress.targetProteinG) {
      if (twin.metrics.proteinG.average < twin.goalProgress.targetProteinG * 0.8) {
        candidates.push({
          category: 'nutrition',
          severity: 'warning',
          title: 'Protein intake below target recently',
          reason: `Over ${twin.metrics.proteinG.daysLogged} logged day(s), average protein was ${twin.metrics.proteinG.average}g vs ${twin.goalProgress.targetProteinG}g goal.`,
          suggestedAction: 'Add a serving of paneer, dalma, eggs, curd, or sattu to lunch or dinner.',
          dedupKey: `low-protein:${dateKey}`,
        });
      }
    }

    if (twin.metrics.sleepHours.daysLogged >= 2 && twin.metrics.sleepHours.average !== null && twin.metrics.sleepHours.average < 6.5) {
      candidates.push({
        category: 'sleep',
        severity: 'warning',
        title: 'Sleep duration trending low',
        reason: `Average logged sleep is ${twin.metrics.sleepHours.average} hrs across ${twin.metrics.sleepHours.daysLogged} night(s).`,
        suggestedAction: 'Consider a lighter workout or moving bedtime 30 minutes earlier tonight.',
        dedupKey: `low-sleep:${dateKey}`,
      });
    }

    if (twin.metrics.workoutsCompleted >= 3) {
      candidates.push({
        category: 'milestone',
        severity: 'positive',
        title: 'Strong workout consistency this week',
        reason: `You completed ${twin.metrics.workoutsCompleted} workouts over the past 7 days.`,
        suggestedAction: 'Keep recovery and protein steady to consolidate gains.',
        dedupKey: `workout-streak:${dateKey}`,
      });
    }

    if (twin.metrics.weightKg.daysLogged === 0) {
      candidates.push({
        category: 'missing_data',
        severity: 'info',
        title: 'Add a weight check-in when ready',
        reason: 'No weight logs exist for the past 7 days (missing days are never treated as zero).',
        suggestedAction: 'Log one morning reading to keep your trendline accurate.',
        dedupKey: `missing-weight:${dateKey}`,
      });
    }

    for (const c of candidates) {
      await this.alertModel.updateOne(
        { userId: oid, dedupKey: c.dedupKey },
        { $setOnInsert: { ...c, userId: oid, status: 'active', feedback: null, generatedAt: new Date() } },
        { upsert: true },
      );
    }

    return this.listActive(userId);
  }

  async dismiss(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Alert not found');
    const doc = await this.alertModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'dismissed' } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Alert not found');
    return toDto(doc);
  }

  async snooze(userId: string, id: string, hours = 12) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Alert not found');
    const until = new Date(Date.now() + hours * 3600_000);
    const doc = await this.alertModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'snoozed', snoozedUntil: until } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Alert not found');
    return toDto(doc);
  }

  async feedback(userId: string, id: string, fb: 'up' | 'down' | null) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Alert not found');
    const doc = await this.alertModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { feedback: fb } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Alert not found');
    return toDto(doc);
  }
}

@ApiTags('Proactive AI Assistant')
@ApiBearerAuth()
@Controller('api/v1/proactive-assistant')
export class ProactiveAssistantController {
  constructor(private readonly service: ProactiveAssistantService) {}

  @Get()
  @ApiOperation({ summary: 'List active proactive recommendations (does not regenerate on load)' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listActive(user.id);
  }

  @Post('evaluate')
  @ApiOperation({ summary: 'Run deduped proactive evaluation on validated Digital Twin data' })
  evaluate(@CurrentUser() user: AuthenticatedUser) {
    return this.service.evaluateNow(user.id);
  }

  @Post(':id/dismiss')
  dismiss(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.dismiss(user.id, id);
  }

  @Post(':id/snooze')
  snooze(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.snooze(user.id, id);
  }

  @Post(':id/feedback')
  feedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('feedback') fb: 'up' | 'down' | null,
  ) {
    return this.service.feedback(user.id, id, fb);
  }
}

@Module({
  imports: [
    DigitalTwinModule,
    MongooseModule.forFeature([{ name: ProactiveAlert.name, schema: ProactiveAlertSchema }]),
  ],
  controllers: [ProactiveAssistantController],
  providers: [ProactiveAssistantService],
  exports: [ProactiveAssistantService, MongooseModule],
})
export class ProactiveAssistantModule {}
