import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { AiCoreModule, AiToolRegistryService } from '../ai-core/ai-core.module';
import { PantryModule, PantryService } from '../pantry/pantry.module';

export type WorkflowStatus = 'pending_approval' | 'executed' | 'dismissed' | 'failed';

@Schema({ collection: 'ai_workflow_runs', timestamps: true })
export class AiWorkflowRun {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) dateLocal: string;
  @Prop({ required: true }) workflowKey: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) reason: string;
  @Prop({ type: String, required: true }) actionType: 'sync_pantry_grocery' | 'create_hydration_reminder' | 'create_rest_reminder';
  @Prop({ type: SchemaTypes.Mixed, default: {} }) actionPayload: Record<string, unknown>;
  @Prop({ type: String, required: true, default: 'pending_approval' }) status: WorkflowStatus;
  @Prop({ type: String, default: null }) resultSummary: string | null;
  @Prop({ type: Date, default: null }) executedAt: Date | null;
  createdAt: Date;
}
export type AiWorkflowRunDocument = HydratedDocument<AiWorkflowRun>;
export const AiWorkflowRunSchema = SchemaFactory.createForClass(AiWorkflowRun);
AiWorkflowRunSchema.index({ userId: 1, dateLocal: 1, workflowKey: 1 }, { unique: true });

function toDto(d: AiWorkflowRunDocument) {
  return {
    id: d._id.toString(),
    dateLocal: d.dateLocal,
    workflowKey: d.workflowKey,
    title: d.title,
    reason: d.reason,
    actionType: d.actionType,
    status: d.status,
    resultSummary: d.resultSummary,
    executedAt: d.executedAt ? d.executedAt.toISOString() : null,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class WorkflowsService {
  constructor(
    @InjectModel(AiWorkflowRun.name) private readonly model: Model<AiWorkflowRunDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly toolRegistry: AiToolRegistryService,
    private readonly pantryService: PantryService,
  ) {}

  async list(userId: string) {
    const docs = await this.model
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(30);
    return docs.map(toDto);
  }

  async detectAndPropose(userId: string) {
    const oid = new Types.ObjectId(userId);
    const profile = await this.connection.collection('health_profiles').findOne({ userId: oid }, { projection: { timezone: 1 } });
    const tz = (profile?.timezone as string) || 'Asia/Kolkata';
    const dateLocal = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

    const [pantryItems, waterToday, latestRecovery] = await Promise.all([
      this.pantryService.list(userId),
      this.connection.collection('water_logs').find({ userId: oid, dateLocal }).toArray(),
      this.connection.collection('recovery_assessments').find({ userId: oid }).sort({ generatedAt: -1 }).limit(1).toArray(),
    ]);

    const proposals: Array<Pick<AiWorkflowRun, 'workflowKey' | 'title' | 'reason' | 'actionType' | 'actionPayload'>> = [];

    const lowStock = pantryItems.filter((i) => i.isLowStock);
    if (lowStock.length > 0) {
      proposals.push({
        workflowKey: 'pantry_low_stock_sync',
        title: `Sync ${lowStock.length} low-stock pantry item(s) to Grocery`,
        reason: `Running low on: ${lowStock.slice(0, 3).map((i) => i.name).join(', ')}.`,
        actionType: 'sync_pantry_grocery',
        actionPayload: { count: lowStock.length },
      });
    }

    const totalWaterMl = waterToday.reduce((s, w) => s + Number(w.amountMl ?? 0), 0);
    if (totalWaterMl < 500) {
      proposals.push({
        workflowKey: 'hydration_reminder',
        title: 'Schedule a hydration check-in reminder',
        reason: `Only ${totalWaterMl} ml logged today. A gentle reminder helps maintain steady hydration.`,
        actionType: 'create_hydration_reminder',
        actionPayload: {
          category: 'water',
          title: 'Hydration check-in',
          body: 'Drink 250-300 ml of water to stay on track today.',
          channel: 'in_app',
        },
      });
    }

    if (latestRecovery[0]?.trainingBalanceLabel === 'high_load') {
      proposals.push({
        workflowKey: 'recovery_rest_day_reminder',
        title: 'Schedule an active-recovery / rest check-in',
        reason: 'Your latest recovery assessment flagged elevated training load or fatigue.',
        actionType: 'create_rest_reminder',
        actionPayload: {
          category: 'sleep',
          title: 'Prioritize rest & mobility',
          body: 'Consider light stretching, hydration, and an earlier bedtime tonight.',
          channel: 'in_app',
        },
      });
    }

    for (const p of proposals) {
      // Idempotent upsert: never duplicate same workflow on the same dateLocal
      await this.model.updateOne(
        { userId: oid, dateLocal, workflowKey: p.workflowKey },
        { $setOnInsert: { ...p, status: 'pending_approval', resultSummary: null, executedAt: null } },
        { upsert: true },
      );
    }

    return this.list(userId);
  }

  async approveAndExecute(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Workflow not found');
    const oid = new Types.ObjectId(userId);
    const wf = await this.model.findOne({ _id: id, userId: oid });
    if (!wf) throw new NotFoundException('Workflow not found');
    if (wf.status !== 'pending_approval') {
      throw new BadRequestException(`Workflow is already "${wf.status}" and cannot be executed again.`);
    }

    try {
      let summary = '';
      if (wf.actionType === 'sync_pantry_grocery') {
        const res = await this.pantryService.syncLowStockToGrocery(userId);
        summary = `Added ${res.added} low-stock item(s) to Grocery Planner.`;
      } else {
        const when = new Date(Date.now() + 2 * 3600000).toISOString();
        await this.toolRegistry.invokeTool(userId, 'createReminder', {
          confirmed: true,
          input: { ...wf.actionPayload, scheduledFor: when },
        });
        summary = 'Scheduled approved in-app reminder via audited AI tool.';
      }
      wf.status = 'executed';
      wf.resultSummary = summary;
      wf.executedAt = new Date();
      await wf.save();
      return toDto(wf);
    } catch (err) {
      wf.status = 'failed';
      wf.resultSummary = err instanceof Error ? err.message.slice(0, 200) : 'Execution failed';
      wf.executedAt = new Date();
      await wf.save();
      throw err;
    }
  }

  async dismiss(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Workflow not found');
    const wf = await this.model.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId), status: 'pending_approval' },
      { $set: { status: 'dismissed' } },
      { new: true },
    );
    if (!wf) throw new NotFoundException('Pending workflow not found');
    return toDto(wf);
  }
}

@ApiTags('Proactive Workflows (Approval-Gated)')
@ApiBearerAuth()
@Controller('api/v1/workflows')
export class WorkflowsController {
  constructor(private readonly service: WorkflowsService) {}

  @Get()
  @ApiOperation({ summary: 'List pending & historical approval-gated workflow runs' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('detect')
  @ApiOperation({ summary: 'Detect conditions and propose idempotent pending workflows' })
  detect(@CurrentUser() user: AuthenticatedUser) {
    return this.service.detectAndPropose(user.id);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve and execute a pending workflow once (idempotent)' })
  approve(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.approveAndExecute(user.id, id);
  }

  @Post(':id/dismiss')
  @ApiOperation({ summary: 'Dismiss a pending workflow proposal' })
  dismiss(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.dismiss(user.id, id);
  }
}

@Module({
  imports: [
    AiCoreModule,
    PantryModule,
    MongooseModule.forFeature([{ name: AiWorkflowRun.name, schema: AiWorkflowRunSchema }]),
  ],
  controllers: [WorkflowsController],
  providers: [WorkflowsService],
  exports: [WorkflowsService, MongooseModule],
})
export class WorkflowsModule {}
