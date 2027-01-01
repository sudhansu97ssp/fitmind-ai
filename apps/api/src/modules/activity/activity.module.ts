import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  createActivityLogSchema,
  createSleepLogSchema,
  createWorkoutSchema,
  type ActivityLogDto,
  type CreateActivityLogInput,
  type CreateSleepLogInput,
  type CreateWorkoutInput,
  type SleepLogDto,
  type WorkoutDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

// --- Activity ---
@Schema({ collection: 'activity_logs', timestamps: true })
export class ActivityLog {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ default: 0 }) steps: number;
  @Prop({ default: 0 }) distanceKm: number;
  @Prop({ default: 0 }) activeMinutes: number;
  @Prop({ default: 0 }) caloriesBurnedEst: number;
  @Prop({ required: true }) dateLocal: string;
  @Prop({ required: true }) loggedAt: Date;
  @Prop({ type: String, default: undefined }) externalProvider?: string;
  @Prop({ type: String, default: undefined }) externalRecordId?: string;
  @Prop({ default: 'manual' }) source: string;
}
export type ActivityLogDocument = HydratedDocument<ActivityLog>;
export const ActivityLogSchema = SchemaFactory.createForClass(ActivityLog);
ActivityLogSchema.index({ userId: 1, loggedAt: -1 });
ActivityLogSchema.index(
  { userId: 1, externalProvider: 1, externalRecordId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalRecordId: { $type: 'string' } },
  },
);

// --- Workouts ---
@Schema({ collection: 'workouts', timestamps: true })
export class Workout {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: 'strength' }) category: string;
  @Prop({ default: 'completed' }) status: string;
  @Prop({ default: 45 }) durationMin: number;
  @Prop({ default: 0 }) caloriesBurnedEst: number;
  @Prop({ type: SchemaTypes.Mixed, default: [] }) exercises: CreateWorkoutInput['exercises'];
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ required: true }) dateLocal: string;
  createdAt: Date;
}
export type WorkoutDocument = HydratedDocument<Workout>;
export const WorkoutSchema = SchemaFactory.createForClass(Workout);
WorkoutSchema.index({ userId: 1, createdAt: -1 });

// --- Sleep ---
@Schema({ collection: 'sleep_logs', timestamps: true })
export class SleepLog {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) sleepStart: Date;
  @Prop({ required: true }) wakeTime: Date;
  @Prop({ required: true }) durationMin: number;
  @Prop({ default: 3 }) qualityScore: number;
  @Prop({ default: '' }) notes: string;
  @Prop({ required: true }) dateLocal: string;
}
export type SleepLogDocument = HydratedDocument<SleepLog>;
export const SleepLogSchema = SchemaFactory.createForClass(SleepLog);
SleepLogSchema.index({ userId: 1, sleepStart: -1 });

@Injectable()
export class MovementService {
  constructor(
    @InjectModel(ActivityLog.name) private readonly actModel: Model<ActivityLogDocument>,
    @InjectModel(Workout.name) private readonly workoutModel: Model<WorkoutDocument>,
    @InjectModel(SleepLog.name) private readonly sleepModel: Model<SleepLogDocument>,
  ) {}

  async listActivity(userId: string): Promise<ActivityLogDto[]> {
    const docs = await this.actModel.find({ userId: new Types.ObjectId(userId) }).sort({ loggedAt: -1 }).limit(60);
    return docs.map((d) => ({
      id: d._id.toString(),
      dateLocal: d.dateLocal,
      steps: d.steps,
      distanceKm: d.distanceKm,
      activeMinutes: d.activeMinutes,
      caloriesBurnedEst: d.caloriesBurnedEst,
      externalProvider: d.externalProvider,
      source: d.source,
      loggedAt: d.loggedAt.toISOString(),
    }));
  }

  async createActivity(userId: string, input: CreateActivityLogInput): Promise<ActivityLogDto> {
    const oid = new Types.ObjectId(userId);
    if (input.externalProvider && input.externalRecordId) {
      const exists = await this.actModel
        .findOne({
          userId: oid,
          externalProvider: input.externalProvider,
          externalRecordId: input.externalRecordId,
        })
        .lean();
      if (exists) {
        throw new ConflictException({
          code: 'DUPLICATE_ACTIVITY',
          message: 'This external activity record was already imported.',
        });
      }
    }
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : new Date();
    const dateLocal = loggedAt.toISOString().slice(0, 10);
    try {
      const doc = await this.actModel.create({
        userId: oid,
        ...input,
        loggedAt,
        dateLocal,
      });
      return {
        id: doc._id.toString(),
        dateLocal: doc.dateLocal,
        steps: doc.steps,
        distanceKm: doc.distanceKm,
        activeMinutes: doc.activeMinutes,
        caloriesBurnedEst: doc.caloriesBurnedEst,
        externalProvider: doc.externalProvider,
        source: doc.source,
        loggedAt: doc.loggedAt.toISOString(),
      };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException({
          code: 'DUPLICATE_ACTIVITY',
          message: 'This external activity record was already imported.',
        });
      }
      throw err;
    }
  }

  async deleteActivity(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Activity log not found');
    const res = await this.actModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Activity log not found');
    return { deleted: true };
  }

  async listWorkouts(userId: string): Promise<WorkoutDto[]> {
    const docs = await this.workoutModel.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(60);
    return docs.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      category: d.category as WorkoutDto['category'],
      status: d.status as WorkoutDto['status'],
      durationMin: d.durationMin,
      caloriesBurnedEst: d.caloriesBurnedEst,
      exercises: d.exercises ?? [],
      notes: d.notes ?? '',
      dateLocal: d.dateLocal,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async createWorkout(userId: string, input: CreateWorkoutInput): Promise<WorkoutDto> {
    const dt = input.scheduledFor ? new Date(input.scheduledFor) : new Date();
    const doc = await this.workoutModel.create({
      userId: new Types.ObjectId(userId),
      ...input,
      dateLocal: dt.toISOString().slice(0, 10),
    });
    return {
      id: doc._id.toString(),
      title: doc.title,
      category: doc.category as WorkoutDto['category'],
      status: doc.status as WorkoutDto['status'],
      durationMin: doc.durationMin,
      caloriesBurnedEst: doc.caloriesBurnedEst,
      exercises: doc.exercises ?? [],
      notes: doc.notes ?? '',
      dateLocal: doc.dateLocal,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async updateWorkoutStatus(userId: string, id: string, status: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Workout not found');
    const doc = await this.workoutModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Workout not found');
    return { id: doc._id.toString(), status: doc.status };
  }

  async deleteWorkout(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Workout not found');
    const res = await this.workoutModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Workout not found');
    return { deleted: true };
  }

  async listSleep(userId: string): Promise<SleepLogDto[]> {
    const docs = await this.sleepModel.find({ userId: new Types.ObjectId(userId) }).sort({ sleepStart: -1 }).limit(60);
    return docs.map((d) => ({
      id: d._id.toString(),
      sleepStart: d.sleepStart.toISOString(),
      wakeTime: d.wakeTime.toISOString(),
      durationMin: d.durationMin,
      qualityScore: d.qualityScore,
      dateLocal: d.dateLocal,
      notes: d.notes ?? '',
    }));
  }

  async createSleep(userId: string, input: CreateSleepLogInput): Promise<SleepLogDto> {
    const start = new Date(input.sleepStart);
    const end = new Date(input.wakeTime);
    const durationMin = Math.round((end.getTime() - start.getTime()) / 60_000);
    if (durationMin <= 0 || durationMin > 1200) {
      throw new BadRequestException({
        code: 'INVALID_SLEEP_DURATION',
        message: 'Wake time must be after sleep start (max 20 hours).',
      });
    }
    const doc = await this.sleepModel.create({
      userId: new Types.ObjectId(userId),
      sleepStart: start,
      wakeTime: end,
      durationMin,
      qualityScore: input.qualityScore,
      notes: input.notes ?? '',
      dateLocal: end.toISOString().slice(0, 10),
    });
    return {
      id: doc._id.toString(),
      sleepStart: doc.sleepStart.toISOString(),
      wakeTime: doc.wakeTime.toISOString(),
      durationMin: doc.durationMin,
      qualityScore: doc.qualityScore,
      dateLocal: doc.dateLocal,
      notes: doc.notes ?? '',
    };
  }

  async deleteSleep(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Sleep log not found');
    const res = await this.sleepModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Sleep log not found');
    return { deleted: true };
  }
}

@ApiTags('Activity & Wearables')
@ApiBearerAuth()
@Controller('api/v1/activity')
export class ActivityController {
  constructor(private readonly service: MovementService) {}

  @Get('logs')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listActivity(user.id);
  }

  @Post('logs')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createActivityLogSchema)) body: CreateActivityLogInput,
  ) {
    return this.service.createActivity(user.id, body);
  }

  @Delete('logs/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteActivity(user.id, id);
  }

  @Get('wearables/status')
  @ApiOperation({ summary: 'Honest wearable / Android Health Connect integration status' })
  wearables() {
    return {
      healthConnect: {
        supportedInBrowser: false,
        note: 'Android Health Connect is an on-device SDK requiring a future native companion bridge. Manual tracking works independently.',
      },
    };
  }
}

@ApiTags('Workouts')
@ApiBearerAuth()
@Controller('api/v1/workouts')
export class WorkoutsController {
  constructor(private readonly service: MovementService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listWorkouts(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWorkoutSchema)) body: CreateWorkoutInput,
  ) {
    return this.service.createWorkout(user.id, body);
  }

  @Patch(':id/status')
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.service.updateWorkoutStatus(user.id, id, status);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteWorkout(user.id, id);
  }
}

@ApiTags('Sleep Tracker')
@ApiBearerAuth()
@Controller('api/v1/sleep')
export class SleepController {
  constructor(private readonly service: MovementService) {}

  @Get('logs')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listSleep(user.id);
  }

  @Post('logs')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSleepLogSchema)) body: CreateSleepLogInput,
  ) {
    return this.service.createSleep(user.id, body);
  }

  @Delete('logs/:id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteSleep(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ActivityLog.name, schema: ActivityLogSchema },
      { name: Workout.name, schema: WorkoutSchema },
      { name: SleepLog.name, schema: SleepLogSchema },
    ]),
  ],
  controllers: [ActivityController, WorkoutsController, SleepController],
  providers: [MovementService],
  exports: [MovementService, MongooseModule],
})
export class MovementModule {}
