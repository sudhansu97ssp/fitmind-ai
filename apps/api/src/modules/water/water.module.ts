import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import {
  createWaterLogSchema,
  updateWaterGoalSchema,
  type CreateWaterLogInput,
  type ProvenanceSource,
  type UpdateWaterGoalInput,
  type WaterSummaryDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { HealthModule } from '../health';
import {
  HealthProfile,
  HealthProfileDocument,
} from '../health/schemas/health-profile.schema';

@Schema({ collection: 'water_logs', timestamps: true })
export class WaterLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, min: 10, max: 5000 })
  amountMl: number;

  @Prop({ required: true })
  dateLocal: string;

  @Prop({ required: true })
  loggedAt: Date;

  @Prop({
    type: String,
    enum: ['manual', 'imported', 'ai_estimated', 'external_provider'],
    default: 'manual',
  })
  source: ProvenanceSource;

  @Prop({ default: 1 })
  schemaVersion: number;
}

export type WaterLogDocument = HydratedDocument<WaterLog>;
export const WaterLogSchema = SchemaFactory.createForClass(WaterLog);
WaterLogSchema.index({ userId: 1, dateLocal: -1 });

@Schema({ collection: 'water_goals', timestamps: true })
export class WaterGoal {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @Prop({ default: 2500, min: 500, max: 8000 })
  dailyTargetMl: number;
}

export type WaterGoalDocument = HydratedDocument<WaterGoal>;
export const WaterGoalSchema = SchemaFactory.createForClass(WaterGoal);

function localDate(date: Date, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

@Injectable()
export class WaterService {
  constructor(
    @InjectModel(WaterLog.name) private readonly waterModel: Model<WaterLogDocument>,
    @InjectModel(WaterGoal.name) private readonly goalModel: Model<WaterGoalDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
  ) {}

  async getSummary(userId: string, dateParam?: string): Promise<WaterSummaryDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const tz = profile?.timezone ?? 'Asia/Kolkata';
    const dateLocal = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : localDate(new Date(), tz);

    const [goalDoc, dayLogs, allRecent] = await Promise.all([
      this.goalModel.findOne({ userId: oid }).lean(),
      this.waterModel.find({ userId: oid, dateLocal }).sort({ loggedAt: -1 }),
      this.waterModel
        .find({ userId: oid })
        .sort({ loggedAt: -1 })
        .limit(400)
        .lean(),
    ]);

    const dailyTargetMl = goalDoc?.dailyTargetMl ?? 2500;
    const consumedMl = dayLogs.reduce((sum, l) => sum + l.amountMl, 0);

    const byDate = new Map<string, number>();
    for (const l of allRecent) {
      byDate.set(l.dateLocal, (byDate.get(l.dateLocal) ?? 0) + l.amountMl);
    }
    const history = Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([d, totalMl]) => ({ dateLocal: d, totalMl }));

    return {
      dateLocal,
      dailyTargetMl,
      consumedMl,
      progressPct: Math.min(100, Math.round((consumedMl / dailyTargetMl) * 100)),
      logs: dayLogs.map((l) => ({
        id: l._id.toString(),
        amountMl: l.amountMl,
        dateLocal: l.dateLocal,
        loggedAt: l.loggedAt.toISOString(),
        source: l.source,
      })),
      history,
    };
  }

  async addLog(userId: string, input: CreateWaterLogInput) {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : new Date();
    const dateLocal = localDate(loggedAt, profile?.timezone ?? 'Asia/Kolkata');

    const doc = await this.waterModel.create({
      userId: oid,
      amountMl: input.amountMl,
      loggedAt,
      dateLocal,
      source: input.source ?? 'manual',
    });

    return {
      id: doc._id.toString(),
      amountMl: doc.amountMl,
      dateLocal: doc.dateLocal,
      loggedAt: doc.loggedAt.toISOString(),
      source: doc.source,
    };
  }

  async deleteLog(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Water log not found');
    const res = await this.waterModel.deleteOne({
      _id: id,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Water log not found');
    return { deleted: true };
  }

  async updateGoal(userId: string, input: UpdateWaterGoalInput) {
    const oid = new Types.ObjectId(userId);
    const doc = await this.goalModel.findOneAndUpdate(
      { userId: oid },
      { $set: { dailyTargetMl: input.dailyTargetMl } },
      { upsert: true, new: true },
    );
    return { dailyTargetMl: doc.dailyTargetMl };
  }
}

@ApiTags('Water Tracker')
@ApiBearerAuth()
@Controller('api/v1/water')
export class WaterController {
  constructor(private readonly waterService: WaterService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Get daily water progress and hydration history' })
  summary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
  ) {
    return this.waterService.getSummary(user.id, date);
  }

  @Post('logs')
  @ApiOperation({ summary: 'Log water intake' })
  addLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWaterLogSchema)) body: CreateWaterLogInput,
  ) {
    return this.waterService.addLog(user.id, body);
  }

  @Delete('logs/:id')
  @ApiOperation({ summary: 'Delete water log entry' })
  deleteLog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.waterService.deleteLog(user.id, id);
  }

  @Patch('goal')
  @ApiOperation({ summary: 'Update daily water target (ml)' })
  updateGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateWaterGoalSchema)) body: UpdateWaterGoalInput,
  ) {
    return this.waterService.updateGoal(user.id, body);
  }
}

@Module({
  imports: [
    HealthModule,
    MongooseModule.forFeature([
      { name: WaterLog.name, schema: WaterLogSchema },
      { name: WaterGoal.name, schema: WaterGoalSchema },
    ]),
  ],
  controllers: [WaterController],
  providers: [WaterService],
  exports: [WaterService, MongooseModule],
})
export class WaterModule {}
