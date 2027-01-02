import {
  BadRequestException,
  Body,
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
import { z, type ZodSchema } from 'zod';
import {
  aiToolInvokeSchema,
  createReminderSchema,
  type AiExecutionRecordDto,
  type AiToolDefinitionDto,
  type AiToolInvokeInput,
  type PromptEntryDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import { MetricsModule, MetricsService } from '../metrics/metrics.module';
import { FoodModule, FoodService } from '../food/food.module';
import { WaterModule, WaterService } from '../water/water.module';
import { WeightModule } from '../weight/weight.module';
import { WeightService } from '../weight/weight.service';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';

// ---------------------------------------------------------------------------
// Execution Audit Schema (Strict AI Tool Calling Observability)
// ---------------------------------------------------------------------------

@Schema({ collection: 'ai_execution_records', timestamps: { createdAt: true, updatedAt: false } })
export class AiExecutionRecord {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true, index: true }) toolName: string;
  @Prop({ default: false }) mutation: boolean;
  @Prop({ default: false }) confirmed: boolean;
  @Prop({ type: String, required: true }) status: AiExecutionRecordDto['status'];
  @Prop({ type: SchemaTypes.Mixed, default: {} }) sanitizedInput: Record<string, unknown>;
  @Prop({ default: 0 }) latencyMs: number;
  @Prop({ type: String, default: null }) errorMessage: string | null;
  createdAt: Date;
}
export type AiExecutionRecordDocument = HydratedDocument<AiExecutionRecord>;
export const AiExecutionRecordSchema = SchemaFactory.createForClass(AiExecutionRecord);
AiExecutionRecordSchema.index({ userId: 1, createdAt: -1 });

// ---------------------------------------------------------------------------
// Centralized Versioned Prompt Registry
// ---------------------------------------------------------------------------

interface RegisteredPrompt extends PromptEntryDto {
  systemInstruction: string;
}

const PROMPT_CATALOG: RegisteredPrompt[] = [
  {
    key: 'orchestrator.daily',
    version: 'orchestrator.v2',
    agent: 'proactive',
    purpose: 'Synthesize daily health action plan across weight, food, water, activity, workouts, sleep, and recovery.',
    tier: 'fast',
    active: true,
    systemInstruction: `You are FitMind AI's Daily Health Orchestrator.
Rules:
1. Return strictly valid JSON matching the exact schema.
2. NEVER diagnose diseases or prescribe medical treatments.
3. Ground every recommendation in deterministic targets and real logged data across nutrition, hydration, activity, workouts, sleep, and recovery.
4. Explicitly identify missing data without treating missing days as zero.
5. Respect allergies and dietary preferences. Prefer Indian/Odisha foods if preferred.`,
  },
  {
    key: 'coach.chat',
    version: 'coach.v1',
    agent: 'health_intelligence',
    purpose: 'Context-aware conversational health coaching with safety guardrails.',
    tier: 'fast',
    active: true,
    systemInstruction:
      'Supportive, evidence-based health coach. Never diagnose, prescribe, or invent measurements.',
  },
  {
    key: 'diet.plan',
    version: 'diet-plan.v1',
    agent: 'nutrition',
    purpose: 'Generate 7-day master meal cycles rotated cleanly across 1-90 day horizons.',
    tier: 'pro',
    active: true,
    systemInstruction:
      'Regional Indian/Odisha nutrition planner respecting allergies, budget, and safe calorie floors.',
  },
  {
    key: 'restaurant.estimate',
    version: 'restaurant.v1',
    agent: 'nutrition',
    purpose: 'Conservative restaurant dish macro estimation with healthier alternatives.',
    tier: 'fast',
    active: true,
    systemInstruction: 'Label all restaurant macro estimates as approximations — never exact calories.',
  },
  {
    key: 'workout.form',
    version: 'workout-form.v1',
    agent: 'fitness',
    purpose: 'Safe exercise technique cues from self-reported observations (never injury diagnosis).',
    tier: 'fast',
    active: true,
    systemInstruction: 'Never diagnose injuries or guarantee injury prevention.',
  },
  {
    key: 'recovery.summary',
    version: 'recovery.v1',
    agent: 'recovery',
    purpose: 'Explain sleep consistency, training load, and self-reported fatigue.',
    tier: 'fast',
    active: true,
    systemInstruction: 'Distinguish self-reported fatigue from wearable metrics.',
  },
  {
    key: 'documents.lab_extract',
    version: 'doc-extract.v1',
    agent: 'medical_report',
    purpose: 'Extract structured lab markers and doctor appointment questions (never diagnose).',
    tier: 'fast',
    active: true,
    systemInstruction: 'Never interpret lab results as a medical diagnosis.',
  },
  {
    key: 'predictive.scenario',
    version: 'simulation-explain.v1',
    agent: 'predictive',
    purpose: 'Explain deterministic scenario simulation projections with uncertainty ranges.',
    tier: 'fast',
    active: true,
    systemInstruction: 'Never override deterministic numbers or promise guaranteed outcomes.',
  },
  {
    key: 'habits.guidance',
    version: 'lifestyle.v1',
    agent: 'lifestyle_habit',
    purpose: 'Practical habit consistency and daily routine scheduling guidance.',
    tier: 'fast',
    active: true,
    systemInstruction: 'Encourage small, sustainable changes grounded in logged behavior.',
  },
];

@Injectable()
export class PromptRegistryService {
  list(): PromptEntryDto[] {
    return PROMPT_CATALOG.map(({ systemInstruction: _s, ...meta }) => meta);
  }

  getSystemInstruction(key: string): { version: string; systemInstruction: string } {
    const found = PROMPT_CATALOG.find((p) => p.key === key && p.active);
    if (!found) {
      throw new NotFoundException(`Prompt "${key}" not found in PromptRegistry.`);
    }
    return { version: found.version, systemInstruction: found.systemInstruction };
  }
}

// ---------------------------------------------------------------------------
// Controlled AI Tool Registry (Strict Zod, JWT Ownership, Confirmation Gate)
// ---------------------------------------------------------------------------

interface RegisteredTool {
  meta: AiToolDefinitionDto;
  schema: ZodSchema<any>;
  handler: (userId: string, input: any) => Promise<unknown>;
}

@Injectable()
export class AiToolRegistryService {
  private readonly tools: Map<string, RegisteredTool>;

  constructor(
    @InjectModel(AiExecutionRecord.name)
    private readonly execModel: Model<AiExecutionRecordDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly calcService: HealthCalculationService,
    private readonly weightService: WeightService,
    private readonly foodService: FoodService,
    private readonly waterService: WaterService,
    private readonly metricsService: MetricsService,
    private readonly notificationsService: NotificationsService,
  ) {
    this.tools = new Map<string, RegisteredTool>([
      [
        'getHealthProfile',
        {
          meta: {
            name: 'getHealthProfile',
            domain: 'health',
            description: 'Read authenticated user profile (goals, diet, allergies, timezone).',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: async (userId) =>
            this.connection
              .collection('health_profiles')
              .findOne(
                { userId: new Types.ObjectId(userId) },
                { projection: { name: 1, goals: 1, dietaryPreference: 1, preferredCuisines: 1, foodAllergies: 1, activityLevel: 1, heightCm: 1, currentWeightKg: 1, targetWeightKg: 1, timezone: 1 } },
              ),
        },
      ],
      [
        'getWeightHistory',
        {
          meta: {
            name: 'getWeightHistory',
            domain: 'weight',
            description: 'Read weight trend, rolling 7-day average, plateau status, and scenarios.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: (userId) => this.weightService.getSummary(userId),
        },
      ],
      [
        'getNutritionSummary',
        {
          meta: {
            name: 'getNutritionSummary',
            domain: 'nutrition',
            description: 'Read logged calories and macros for a date (defaults to today).',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
          handler: (userId, input) => this.foodService.getDailyLogs(userId, input.date),
        },
      ],
      [
        'getWaterSummary',
        {
          meta: {
            name: 'getWaterSummary',
            domain: 'hydration',
            description: 'Read hydration progress and recent history.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
          handler: (userId, input) => this.waterService.getSummary(userId, input.date),
        },
      ],
      [
        'getLatestMetrics',
        {
          meta: {
            name: 'getLatestMetrics',
            domain: 'metrics',
            description: 'Read latest observations across vitals, lipids, metabolic, kidney, liver, and micronutrients.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: (userId) => this.metricsService.getLatestByMetric(userId),
        },
      ],
      [
        'calculateHealthMetrics',
        {
          meta: {
            name: 'calculateHealthMetrics',
            domain: 'health',
            description: 'Run deterministic BMI, BMR, TDEE, calorie/macro targets, and body composition estimates.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: async (userId) => {
            const oid = new Types.ObjectId(userId);
            const [profile, latestW] = await Promise.all([
              this.connection.collection('health_profiles').findOne({ userId: oid }),
              this.connection.collection('weight_logs').find({ userId: oid }).sort({ loggedAt: -1 }).limit(1).toArray(),
            ]);
            if (!profile) return null;
            return this.calcService.calculate({
              dateOfBirth: String(profile.dateOfBirth),
              biologicalSex: profile.biologicalSex,
              heightCm: Number(profile.heightCm),
              currentWeightKg: latestW[0] ? Number(latestW[0].weightKg) : Number(profile.currentWeightKg),
              targetWeightKg: Number(profile.targetWeightKg),
              activityLevel: profile.activityLevel,
              goals: profile.goals ?? ['maintain_weight'],
              pregnancyOrNursing: Boolean(profile.pregnancyOrNursing),
              healthConsiderations: profile.healthConsiderations ?? [],
            });
          },
        },
      ],
      [
        'getPantryInventory',
        {
          meta: {
            name: 'getPantryInventory',
            domain: 'pantry',
            description: 'Read current Smart Pantry stock items.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: (userId) =>
            this.connection
              .collection('pantry_items')
              .find({ userId: new Types.ObjectId(userId) })
              .project({ name: 1, quantity: 1, unit: 1, category: 1, expiryDate: 1 })
              .toArray(),
        },
      ],
      [
        'getRecoveryOverview',
        {
          meta: {
            name: 'getRecoveryOverview',
            domain: 'recovery',
            description: 'Read latest Recovery Intelligence assessment.',
            mutation: false,
            requiresConfirmation: false,
          },
          schema: z.object({}),
          handler: (userId) =>
            this.connection
              .collection('recovery_assessments')
              .find({ userId: new Types.ObjectId(userId) })
              .sort({ generatedAt: -1 })
              .limit(1)
              .toArray(),
        },
      ],
      [
        'createReminder',
        {
          meta: {
            name: 'createReminder',
            domain: 'notifications',
            description: 'Create a persistent reminder notification (mutation — requires explicit user confirmation).',
            mutation: true,
            requiresConfirmation: true,
          },
          schema: createReminderSchema,
          handler: (userId, input) =>
            this.notificationsService.createReminder(userId, input),
        },
      ],
    ]);
  }

  listTools(): AiToolDefinitionDto[] {
    return Array.from(this.tools.values()).map((t) => t.meta);
  }

  async invokeTool(
    userId: string,
    toolName: string,
    payload: AiToolInvokeInput,
  ): Promise<{ tool: string; result: unknown; executionId: string }> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      throw new NotFoundException(`Unknown AI tool "${toolName}".`);
    }

    const start = Date.now();

    if (tool.meta.requiresConfirmation && !payload.confirmed) {
      await this.execModel.create({
        userId: new Types.ObjectId(userId),
        toolName,
        mutation: tool.meta.mutation,
        confirmed: false,
        status: 'blocked_confirmation',
        sanitizedInput: payload.input,
        latencyMs: Date.now() - start,
        errorMessage: 'Explicit user confirmation required before executing mutating tool.',
      });
      throw new BadRequestException({
        code: 'CONFIRMATION_REQUIRED',
        message: `Tool "${toolName}" modifies your records and requires confirmed: true.`,
      });
    }

    const parsed = tool.schema.safeParse(payload.input ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'TOOL_INPUT_INVALID',
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }

    try {
      const result = await tool.handler(userId, parsed.data);
      const exec = await this.execModel.create({
        userId: new Types.ObjectId(userId),
        toolName,
        mutation: tool.meta.mutation,
        confirmed: payload.confirmed,
        status: 'ok',
        sanitizedInput: parsed.data,
        latencyMs: Date.now() - start,
        errorMessage: null,
      });
      return { tool: toolName, result, executionId: exec._id.toString() };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tool execution error';
      await this.execModel.create({
        userId: new Types.ObjectId(userId),
        toolName,
        mutation: tool.meta.mutation,
        confirmed: payload.confirmed,
        status: 'error',
        sanitizedInput: parsed.data,
        latencyMs: Date.now() - start,
        errorMessage: msg.slice(0, 240),
      });
      throw err;
    }
  }

  async listExecutions(userId: string): Promise<AiExecutionRecordDto[]> {
    const docs = await this.execModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return docs.map((d) => ({
      id: d._id.toString(),
      toolName: d.toolName,
      mutation: d.mutation,
      confirmed: d.confirmed,
      status: d.status,
      latencyMs: d.latencyMs,
      errorMessage: d.errorMessage ?? null,
      createdAt: d.createdAt.toISOString(),
    }));
  }
}

@ApiTags('AI Core (Prompt & Tool Registry)')
@ApiBearerAuth()
@Controller('api/v1/ai-core')
export class AiCoreController {
  constructor(
    private readonly prompts: PromptRegistryService,
    private readonly tools: AiToolRegistryService,
  ) {}

  @Get('prompts')
  @ApiOperation({ summary: 'List centralized versioned AI prompt metadata' })
  listPrompts() {
    return this.prompts.list();
  }

  @Get('tools')
  @ApiOperation({ summary: 'List approved backend tools available to AI agents' })
  listTools() {
    return this.tools.listTools();
  }

  @Post('tools/:toolName/invoke')
  @ApiOperation({ summary: 'Invoke an approved AI tool strictly scoped to authenticated user' })
  invoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('toolName') toolName: string,
    @Body(new ZodValidationPipe(aiToolInvokeSchema)) body: AiToolInvokeInput,
  ) {
    return this.tools.invokeTool(user.id, toolName, body);
  }

  @Get('executions')
  @ApiOperation({ summary: 'List current user AI tool execution audit records' })
  executions(@CurrentUser() user: AuthenticatedUser) {
    return this.tools.listExecutions(user.id);
  }
}

@Module({
  imports: [
    HealthModule,
    WeightModule,
    FoodModule,
    WaterModule,
    MetricsModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: AiExecutionRecord.name, schema: AiExecutionRecordSchema },
    ]),
  ],
  controllers: [AiCoreController],
  providers: [PromptRegistryService, AiToolRegistryService],
  exports: [PromptRegistryService, AiToolRegistryService, MongooseModule],
})
export class AiCoreModule {}
