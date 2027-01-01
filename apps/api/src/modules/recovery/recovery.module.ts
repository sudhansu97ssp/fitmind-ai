import { Controller, Get, Injectable, Post, Module } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, Types } from 'mongoose';
import type { RecoveryAssessmentDto } from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';

@Schema({ collection: 'recovery_assessments', timestamps: true })
export class RecoveryAssessment {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) dateLocal: string;
  @Prop({ type: Number, default: null }) sleepAvgHours7d: number | null;
  @Prop({ type: String, required: true }) sleepConsistencyStatus: RecoveryAssessmentDto['sleepConsistencyStatus'];
  @Prop({ required: true }) workoutsLast7d: number;
  @Prop({ required: true }) restDaysLast7d: number;
  @Prop({ type: Number, default: null }) reportedEnergyAvg: number | null;
  @Prop({ type: Number, default: null }) reportedStressAvg: number | null;
  @Prop({ type: Number, default: null }) reportedMoodAvg: number | null;
  @Prop({ type: String, required: true }) trainingBalanceLabel: RecoveryAssessmentDto['trainingBalanceLabel'];
  @Prop({ required: true }) recommendation: string;
  @Prop({ required: true }) generatedAt: Date;
}
export type RecoveryAssessmentDocument = HydratedDocument<RecoveryAssessment>;
export const RecoveryAssessmentSchema = SchemaFactory.createForClass(RecoveryAssessment);
RecoveryAssessmentSchema.index({ userId: 1, generatedAt: -1 });

const DISTINCTION_NOTE =
  'Self-reported energy/mood/stress come strictly from your Health Journal. FitMind AI does not claim physiological HRV or wearable recovery readings without a connected device.';

function toDto(d: RecoveryAssessmentDocument): RecoveryAssessmentDto {
  return {
    id: d._id.toString(),
    dateLocal: d.dateLocal,
    sleepAvgHours7d: d.sleepAvgHours7d,
    sleepConsistencyStatus: d.sleepConsistencyStatus,
    workoutsLast7d: d.workoutsLast7d,
    restDaysLast7d: d.restDaysLast7d,
    reportedEnergyAvg: d.reportedEnergyAvg,
    reportedStressAvg: d.reportedStressAvg,
    reportedMoodAvg: d.reportedMoodAvg,
    trainingBalanceLabel: d.trainingBalanceLabel,
    recommendation: d.recommendation,
    dataDistinctionNote: DISTINCTION_NOTE,
    generatedAt: d.generatedAt.toISOString(),
  };
}

@Injectable()
export class RecoveryService {
  constructor(
    @InjectModel(RecoveryAssessment.name) private readonly model: Model<RecoveryAssessmentDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async list(userId: string): Promise<RecoveryAssessmentDto[]> {
    const docs = await this.model.find({ userId: new Types.ObjectId(userId) }).sort({ generatedAt: -1 }).limit(14);
    return docs.map(toDto);
  }

  async assess(userId: string): Promise<RecoveryAssessmentDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.connection
      .collection('health_profiles')
      .findOne({ userId: oid }, { projection: { timezone: 1 } });
    const tz = (profile?.timezone as string) || 'Asia/Kolkata';
    const fmt = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    const startDate = fmt(new Date(Date.now() - 6 * 86400000));
    const dateLocal = fmt(new Date());

    const [sleeps, workouts, journals] = await Promise.all([
      this.connection.collection('sleep_logs').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
      this.connection.collection('workouts').find({ userId: oid, dateLocal: { $gte: startDate }, status: 'completed' }).toArray(),
      this.connection.collection('health_journals').find({ userId: oid, dateLocal: { $gte: startDate } }).toArray(),
    ]);

    const sleepHrs = sleeps.map((s) => Number(s.durationMin) / 60);
    const sleepAvg = sleepHrs.length ? Math.round((sleepHrs.reduce((a, b) => a + b, 0) / sleepHrs.length) * 10) / 10 : null;

    let sleepConsistencyStatus: RecoveryAssessmentDto['sleepConsistencyStatus'] = 'insufficient_data';
    if (sleepHrs.length >= 3) {
      const range = Math.max(...sleepHrs) - Math.min(...sleepHrs);
      sleepConsistencyStatus = range <= 1.25 ? 'consistent' : 'variable';
    }

    const workoutDays = new Set(workouts.map((w) => String(w.dateLocal)));
    const workoutsLast7d = workouts.length;
    const restDaysLast7d = Math.max(0, 7 - workoutDays.size);

    const avg = (arr: number[]) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
    const reportedEnergyAvg = avg(journals.map((j) => Number(j.energy)));
    const reportedStressAvg = avg(journals.map((j) => Number(j.stress)));
    const reportedMoodAvg = avg(journals.map((j) => Number(j.mood)));

    let trainingBalanceLabel: RecoveryAssessmentDto['trainingBalanceLabel'] = 'insufficient_data';
    let recommendation = 'Log workouts, sleep, and journal check-ins across the week for balanced recovery guidance.';

    if (workoutsLast7d > 0 || sleepAvg !== null) {
      if (workoutsLast7d >= 6 || (reportedEnergyAvg !== null && reportedEnergyAvg <= 2) || (sleepAvg !== null && sleepAvg < 6)) {
        trainingBalanceLabel = 'high_load';
        recommendation = 'Training load or reported fatigue looks elevated. Prioritize a full rest day, light mobility/walking, hydration, and earlier bedtime.';
      } else if (workoutsLast7d >= 2 && workoutsLast7d <= 5) {
        trainingBalanceLabel = 'well_balanced';
        recommendation = 'Your workout-to-rest balance looks sustainable. Maintain steady protein and sleep timing.';
      } else {
        trainingBalanceLabel = 'light_load';
        recommendation = 'Activity load is light this week — if you feel rested, a moderate walk or strength session fits cleanly.';
      }
    }

    const doc = await this.model.create({
      userId: oid,
      dateLocal,
      sleepAvgHours7d: sleepAvg,
      sleepConsistencyStatus,
      workoutsLast7d,
      restDaysLast7d,
      reportedEnergyAvg,
      reportedStressAvg,
      reportedMoodAvg,
      trainingBalanceLabel,
      recommendation,
      generatedAt: new Date(),
    });
    return toDto(doc);
  }
}

@ApiTags('Recovery Intelligence')
@ApiBearerAuth()
@Controller('api/v1/recovery')
export class RecoveryController {
  constructor(private readonly service: RecoveryService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('assess')
  assess(@CurrentUser() user: AuthenticatedUser) {
    return this.service.assess(user.id);
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: RecoveryAssessment.name, schema: RecoveryAssessmentSchema }])],
  controllers: [RecoveryController],
  providers: [RecoveryService],
  exports: [RecoveryService, MongooseModule],
})
export class RecoveryModule {}
