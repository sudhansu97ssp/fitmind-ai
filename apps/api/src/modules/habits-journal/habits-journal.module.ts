import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import {
  createHabitSchema,
  createJournalEntrySchema,
  type CreateHabitInput,
  type CreateJournalEntryInput,
  type HabitDto,
  type JournalEntryDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

@Schema({ collection: 'habits', timestamps: true })
export class Habit {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: 'nutrition' }) category: string;
  @Prop({ default: 7 }) targetPerWeek: number;
}
export type HabitDocument = HydratedDocument<Habit>;
export const HabitSchema = SchemaFactory.createForClass(Habit);

@Schema({ collection: 'habit_logs', timestamps: true })
export class HabitLog {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Habit', required: true })
  habitId: Types.ObjectId;
  @Prop({ required: true }) dateLocal: string;
}
export type HabitLogDocument = HydratedDocument<HabitLog>;
export const HabitLogSchema = SchemaFactory.createForClass(HabitLog);
HabitLogSchema.index({ habitId: 1, dateLocal: 1 }, { unique: true });

@Schema({ collection: 'health_journals', timestamps: true })
export class HealthJournal {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) dateLocal: string;
  @Prop({ required: true, min: 1, max: 5 }) mood: number;
  @Prop({ required: true, min: 1, max: 5 }) energy: number;
  @Prop({ required: true, min: 1, max: 5 }) stress: number;
  @Prop({ required: true, min: 1, max: 5 }) hunger: number;
  @Prop({ default: '' }) notes: string;
  @Prop({ type: [String], default: [] }) achievements: string[];
  createdAt: Date;
}
export type HealthJournalDocument = HydratedDocument<HealthJournal>;
export const HealthJournalSchema = SchemaFactory.createForClass(HealthJournal);
HealthJournalSchema.index({ userId: 1, createdAt: -1 });

function computeStreaks(datesDesc: string[], today: string): { current: number; longest: number } {
  if (datesDesc.length === 0) return { current: 0, longest: 0 };
  const set = new Set(datesDesc);
  let current = 0;
  const cursor = new Date(`${today}T00:00:00Z`);
  for (let i = 0; i < 365; i += 1) {
    const key = cursor.toISOString().slice(0, 10);
    if (set.has(key)) {
      current += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else if (i === 0) {
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      break;
    }
  }
  const sorted = Array.from(set).sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${sorted[i]}T00:00:00Z`).getTime();
    if (curr - prev === 86400000) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return { current, longest };
}

@Injectable()
export class HabitsJournalService {
  constructor(
    @InjectModel(Habit.name) private readonly habitModel: Model<HabitDocument>,
    @InjectModel(HabitLog.name) private readonly habitLogModel: Model<HabitLogDocument>,
    @InjectModel(HealthJournal.name) private readonly journalModel: Model<HealthJournalDocument>,
  ) {}

  async listHabits(userId: string): Promise<HabitDto[]> {
    const oid = new Types.ObjectId(userId);
    const today = new Date().toISOString().slice(0, 10);
    const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);

    const [habits, logs] = await Promise.all([
      this.habitModel.find({ userId: oid }).sort({ createdAt: 1 }),
      this.habitLogModel.find({ userId: oid }).lean(),
    ]);

    return habits.map((h) => {
      const hLogs = logs
        .filter((l) => l.habitId.toString() === h._id.toString())
        .map((l) => l.dateLocal)
        .sort()
        .reverse();
      const { current, longest } = computeStreaks(hLogs, today);
      return {
        id: h._id.toString(),
        title: h.title,
        category: h.category,
        targetPerWeek: h.targetPerWeek,
        completedToday: hLogs.includes(today),
        currentStreak: current,
        longestStreak: longest,
        completedLast7d: hLogs.filter((d) => d >= sevenDaysAgo).length,
      };
    });
  }

  async createHabit(userId: string, input: CreateHabitInput) {
    const doc = await this.habitModel.create({ userId: new Types.ObjectId(userId), ...input });
    return { id: doc._id.toString(), ...input };
  }

  async toggleHabitToday(userId: string, habitId: string) {
    if (!Types.ObjectId.isValid(habitId)) throw new NotFoundException('Habit not found');
    const oid = new Types.ObjectId(userId);
    const hid = new Types.ObjectId(habitId);
    const habit = await this.habitModel.findOne({ _id: hid, userId: oid });
    if (!habit) throw new NotFoundException('Habit not found');

    const today = new Date().toISOString().slice(0, 10);
    const existing = await this.habitLogModel.findOne({ habitId: hid, dateLocal: today });
    if (existing) {
      await existing.deleteOne();
      return { completedToday: false };
    }
    await this.habitLogModel.create({ userId: oid, habitId: hid, dateLocal: today });
    return { completedToday: true };
  }

  async deleteHabit(userId: string, habitId: string) {
    if (!Types.ObjectId.isValid(habitId)) throw new NotFoundException('Habit not found');
    const oid = new Types.ObjectId(userId);
    const res = await this.habitModel.deleteOne({ _id: habitId, userId: oid });
    if (res.deletedCount === 0) throw new NotFoundException('Habit not found');
    await this.habitLogModel.deleteMany({ habitId: new Types.ObjectId(habitId), userId: oid });
    return { deleted: true };
  }

  async listJournal(userId: string): Promise<JournalEntryDto[]> {
    const docs = await this.journalModel.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(60);
    return docs.map((d) => ({
      id: d._id.toString(),
      dateLocal: d.dateLocal,
      mood: d.mood,
      energy: d.energy,
      stress: d.stress,
      hunger: d.hunger,
      notes: d.notes,
      achievements: d.achievements ?? [],
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async createJournal(userId: string, input: CreateJournalEntryInput): Promise<JournalEntryDto> {
    const doc = await this.journalModel.create({
      userId: new Types.ObjectId(userId),
      ...input,
      dateLocal: new Date().toISOString().slice(0, 10),
    });
    return {
      id: doc._id.toString(),
      dateLocal: doc.dateLocal,
      mood: doc.mood,
      energy: doc.energy,
      stress: doc.stress,
      hunger: doc.hunger,
      notes: doc.notes,
      achievements: doc.achievements ?? [],
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async deleteJournal(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Journal entry not found');
    const res = await this.journalModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Journal entry not found');
    return { deleted: true };
  }
}

@ApiTags('Habits')
@ApiBearerAuth()
@Controller('api/v1/habits')
export class HabitsController {
  constructor(private readonly service: HabitsJournalService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listHabits(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createHabitSchema)) body: CreateHabitInput,
  ) {
    return this.service.createHabit(user.id, body);
  }

  @Post(':id/toggle')
  toggle(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.toggleHabitToday(user.id, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteHabit(user.id, id);
  }
}

@ApiTags('Health Journal')
@ApiBearerAuth()
@Controller('api/v1/journal')
export class JournalController {
  constructor(private readonly service: HabitsJournalService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listJournal(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createJournalEntrySchema)) body: CreateJournalEntryInput,
  ) {
    return this.service.createJournal(user.id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteJournal(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Habit.name, schema: HabitSchema },
      { name: HabitLog.name, schema: HabitLogSchema },
      { name: HealthJournal.name, schema: HealthJournalSchema },
    ]),
  ],
  controllers: [HabitsController, JournalController],
  providers: [HabitsJournalService],
  exports: [HabitsJournalService, MongooseModule],
})
export class HabitsJournalModule {}
