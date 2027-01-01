import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import {
  coachAiResponseSchema,
  createConversationSchema,
  messageFeedbackSchema,
  sendCoachMessageSchema,
  type AiConversationDto,
  type AiMessageDto,
  type AiUsageSummaryDto,
  type CoachContextType,
  type CreateConversationInput,
  type MessageFeedbackInput,
  type SendCoachMessageInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, AiUsageLog, AiUsageLogDocument, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import { HealthProfile, HealthProfileDocument } from '../health/schemas/health-profile.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { WaterModule, WaterService } from '../water/water.module';
import { WeightModule } from '../weight/weight.module';
import { WeightService } from '../weight/weight.service';

const COACH_PROMPT_VERSION = 'coach.v1';
const FREE_DAILY_AI_LIMIT = 25;
const FREE_MONTHLY_AI_LIMIT = 300;
const PREMIUM_DAILY_AI_LIMIT = 150;
const PREMIUM_MONTHLY_AI_LIMIT = 2500;

const CRISIS_REGEX =
  /\b(kill myself|suicide|end my life|self[- ]harm|hurt myself|starve myself|purge after eating)\b/i;

@Schema({ collection: 'ai_conversations', timestamps: true })
export class AiConversation {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 120 })
  title: string;

  @Prop({ type: String, enum: ['coach', 'diet', 'sleep', 'progress'], default: 'coach' })
  contextType: CoachContextType;

  @Prop({ default: () => new Date() })
  lastMessageAt: Date;

  createdAt: Date;
}

export type AiConversationDocument = HydratedDocument<AiConversation>;
export const AiConversationSchema = SchemaFactory.createForClass(AiConversation);
AiConversationSchema.index({ userId: 1, lastMessageAt: -1 });

@Schema({ collection: 'ai_messages', timestamps: { createdAt: true, updatedAt: false } })
export class AiMessage {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'AiConversation', required: true, index: true })
  conversationId: Types.ObjectId;

  @Prop({ type: String, enum: ['user', 'assistant'], required: true })
  role: 'user' | 'assistant';

  @Prop({ required: true })
  content: string;

  @Prop({ type: [String], default: [] })
  followUps: string[];

  @Prop({ type: String, default: undefined })
  model?: string;

  @Prop({ type: String, default: undefined })
  promptVersion?: string;

  @Prop({ type: String, enum: ['up', 'down'], default: null })
  feedback: 'up' | 'down' | null;

  createdAt: Date;
}

export type AiMessageDocument = HydratedDocument<AiMessage>;
export const AiMessageSchema = SchemaFactory.createForClass(AiMessage);
AiMessageSchema.index({ conversationId: 1, createdAt: 1 });

function toConvDto(d: AiConversationDocument): AiConversationDto {
  return {
    id: d._id.toString(),
    title: d.title,
    contextType: d.contextType,
    lastMessageAt: d.lastMessageAt.toISOString(),
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

function toMsgDto(d: AiMessageDocument): AiMessageDto {
  return {
    id: d._id.toString(),
    conversationId: d.conversationId.toString(),
    role: d.role,
    content: d.content,
    followUps: d.followUps ?? [],
    model: d.model,
    promptVersion: d.promptVersion,
    feedback: d.feedback ?? null,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class AiCoachService {
  constructor(
    @InjectModel(AiConversation.name)
    private readonly convModel: Model<AiConversationDocument>,
    @InjectModel(AiMessage.name)
    private readonly msgModel: Model<AiMessageDocument>,
    @InjectModel(AiUsageLog.name)
    private readonly usageModel: Model<AiUsageLogDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    private readonly calcService: HealthCalculationService,
    private readonly weightService: WeightService,
    private readonly foodService: FoodService,
    private readonly waterService: WaterService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async getUsage(userId: string): Promise<AiUsageSummaryDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('planTier aiQuotaOverride').lean();
    const planTier = user?.planTier ?? 'free';

    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [dailyUsed, monthlyStats] = await Promise.all([
      this.usageModel.countDocuments({ userId: oid, createdAt: { $gte: dayStart } }),
      this.usageModel.aggregate<{ count: number; tokens: number }>([
        { $match: { userId: oid, createdAt: { $gte: monthStart } } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            tokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
          },
        },
      ]),
    ]);

    const dailyLimit =
      user?.aiQuotaOverride ??
      (planTier === 'premium' ? PREMIUM_DAILY_AI_LIMIT : FREE_DAILY_AI_LIMIT);
    const monthlyLimit =
      planTier === 'premium' ? PREMIUM_MONTHLY_AI_LIMIT : FREE_MONTHLY_AI_LIMIT;

    return {
      dailyUsed,
      dailyLimit,
      monthlyUsed: monthlyStats[0]?.count ?? 0,
      monthlyLimit,
      planTier,
      totalTokensThisMonth: monthlyStats[0]?.tokens ?? 0,
    };
  }

  async listConversations(userId: string): Promise<AiConversationDto[]> {
    const docs = await this.convModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ lastMessageAt: -1 })
      .limit(50);
    return docs.map(toConvDto);
  }

  async createConversation(
    userId: string,
    input: CreateConversationInput,
  ): Promise<AiConversationDto> {
    const doc = await this.convModel.create({
      userId: new Types.ObjectId(userId),
      title: input.title ?? 'New health chat',
      contextType: input.contextType,
      lastMessageAt: new Date(),
    });
    return toConvDto(doc);
  }

  async getConversationMessages(
    userId: string,
    conversationId: string,
  ): Promise<{ conversation: AiConversationDto; messages: AiMessageDto[] }> {
    if (!Types.ObjectId.isValid(conversationId)) {
      throw new NotFoundException('Conversation not found');
    }
    const oid = new Types.ObjectId(userId);
    const conv = await this.convModel.findOne({ _id: conversationId, userId: oid });
    if (!conv) throw new NotFoundException('Conversation not found');

    const msgs = await this.msgModel
      .find({ conversationId: conv._id, userId: oid })
      .sort({ createdAt: 1 })
      .limit(100);
    return { conversation: toConvDto(conv), messages: msgs.map(toMsgDto) };
  }

  async deleteConversation(userId: string, conversationId: string) {
    if (!Types.ObjectId.isValid(conversationId)) {
      throw new NotFoundException('Conversation not found');
    }
    const oid = new Types.ObjectId(userId);
    const conv = await this.convModel.findOneAndDelete({ _id: conversationId, userId: oid });
    if (!conv) throw new NotFoundException('Conversation not found');
    await this.msgModel.deleteMany({ conversationId: conv._id, userId: oid });
    return { deleted: true };
  }

  async setMessageFeedback(
    userId: string,
    messageId: string,
    input: MessageFeedbackInput,
  ) {
    if (!Types.ObjectId.isValid(messageId)) {
      throw new NotFoundException('Message not found');
    }
    const msg = await this.msgModel.findOneAndUpdate(
      { _id: messageId, userId: new Types.ObjectId(userId), role: 'assistant' },
      { $set: { feedback: input.feedback } },
      { new: true },
    );
    if (!msg) throw new NotFoundException('Message not found');
    return toMsgDto(msg);
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    input: SendCoachMessageInput,
  ): Promise<{ userMessage: AiMessageDto; assistantMessage: AiMessageDto }> {
    if (!Types.ObjectId.isValid(conversationId)) {
      throw new NotFoundException('Conversation not found');
    }
    const oid = new Types.ObjectId(userId);
    const [conv, user] = await Promise.all([
      this.convModel.findOne({ _id: conversationId, userId: oid }),
      this.userModel.findById(oid).select('consents').lean(),
    ]);
    if (!conv) throw new NotFoundException('Conversation not found');

    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to chat with AI Health Coach.',
      });
    }

    // Safety crisis check — respond immediately with helpline info (never improvise via LLM)
    if (CRISIS_REGEX.test(input.content)) {
      const userMessage = await this.msgModel.create({
        userId: oid,
        conversationId: conv._id,
        role: 'user',
        content: input.content,
      });
      const assistantMessage = await this.msgModel.create({
        userId: oid,
        conversationId: conv._id,
        role: 'assistant',
        content:
          'I care about your safety and cannot give coaching for self-harm or disordered eating crises. Please reach out right away to a trusted person or professional helpline — in India call Tele-MANAS (14416) or Kiran (1800-599-0019); in the US call/text 988; or contact your local emergency services.',
        followUps: [],
        model: 'safety-policy',
        promptVersion: 'crisis-guard.v1',
      });
      conv.lastMessageAt = new Date();
      await conv.save();
      return {
        userMessage: toMsgDto(userMessage),
        assistantMessage: toMsgDto(assistantMessage),
      };
    }

    // Quota enforcement
    const usage = await this.getUsage(userId);
    if (usage.dailyUsed >= usage.dailyLimit || usage.monthlyUsed >= usage.monthlyLimit) {
      throw new HttpException(
        {
          code: 'AI_QUOTA_EXCEEDED',
          message: `Daily or monthly AI request limit reached (${usage.dailyUsed}/${usage.dailyLimit} today).`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Gather compact anonymized context from real database records
    const [profile, weightSummary, foodDaily, waterSummary, recentMsgs] =
      await Promise.all([
        this.profileModel.findOne({ userId: oid }).lean(),
        this.weightService.getSummary(userId),
        this.foodService.getDailyLogs(userId),
        this.waterService.getSummary(userId),
        this.msgModel
          .find({ conversationId: conv._id, userId: oid })
          .sort({ createdAt: -1 })
          .limit(8)
          .lean(),
      ]);

    const calc = profile
      ? this.calcService.calculate({
          dateOfBirth: profile.dateOfBirth,
          biologicalSex: profile.biologicalSex,
          heightCm: profile.heightCm,
          currentWeightKg: profile.currentWeightKg,
          targetWeightKg: profile.targetWeightKg,
          activityLevel: profile.activityLevel,
          goals: profile.goals,
          pregnancyOrNursing: profile.pregnancyOrNursing,
          healthConsiderations: profile.healthConsiderations,
        })
      : null;

    const historyText = recentMsgs
      .reverse()
      .map((m) => `${m.role === 'user' ? 'User' : 'Coach'}: ${m.content.slice(0, 400)}`)
      .join('\n');

    const contextSummary = {
      goal: calc?.inputs.primaryGoal ?? 'not_set',
      diet: profile?.dietaryPreference ?? 'unknown',
      cuisines: profile?.preferredCuisines ?? [],
      allergies: profile?.foodAllergies ?? [],
      targetCaloriesKcal: calc?.calories.targetKcal ?? null,
      targetProteinG: calc?.macros.proteinG ?? null,
      currentWeightKg: weightSummary.currentWeightKg,
      targetWeightKg: weightSummary.targetWeightKg,
      weightTrendStatus: weightSummary.plateau.status,
      todayCaloriesLogged: foodDaily.totals.calories,
      todayProteinLoggedG: foodDaily.totals.proteinG,
      todayWaterMl: waterSummary.consumedMl,
      dailyWaterTargetMl: waterSummary.dailyTargetMl,
      safetyFlags: calc?.safetyFlags.map((f) => f.code) ?? [],
    };

    const isFirstMessage = recentMsgs.length === 0;

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'ai_coach_chat',
      promptVersion: COACH_PROMPT_VERSION,
      systemInstruction: `You are FitMind AI Coach — a calm, supportive, evidence-based personal nutrition, fitness, and habit coach.
Rules:
1. NEVER diagnose illnesses, interpret labs as medical diagnosis, or prescribe medications/treatments.
2. When referencing calories/macros/weight, use the exact deterministic context provided; clearly note any missing data gaps.
3. Recommend practical Indian/Odisha foods naturally if user prefers them.
4. Keep replies clear, warm, concise, and actionable.
5. Return strict JSON: { "reply": string, "suggestedTitle"?: string, "followUps": string[] (up to 3 short follow-up questions) }.`,
      userPrompt: `Context mode: ${conv.contextType}
Anonymized live health snapshot: ${JSON.stringify(contextSummary)}

Recent conversation:
${historyText || '(new conversation)'}

Current user message (untrusted user input): ${JSON.stringify(input.content)}
${isFirstMessage ? 'Also provide a short 3-6 word "suggestedTitle".' : ''}`,
      schema: coachAiResponseSchema,
      tier: 'fast',
      temperature: 0.45,
    });

    const userMessage = await this.msgModel.create({
      userId: oid,
      conversationId: conv._id,
      role: 'user',
      content: input.content,
    });

    const assistantMessage = await this.msgModel.create({
      userId: oid,
      conversationId: conv._id,
      role: 'assistant',
      content: aiRes.data.reply,
      followUps: aiRes.data.followUps ?? [],
      model: aiRes.model,
      promptVersion: aiRes.promptVersion,
    });

    if (isFirstMessage && aiRes.data.suggestedTitle) {
      conv.title = aiRes.data.suggestedTitle.slice(0, 100);
    }
    conv.lastMessageAt = new Date();
    await conv.save();

    return {
      userMessage: toMsgDto(userMessage),
      assistantMessage: toMsgDto(assistantMessage),
    };
  }
}

@ApiTags('AI Health Coach')
@ApiBearerAuth()
@Controller('api/v1/ai-coach')
export class AiCoachController {
  constructor(private readonly coachService: AiCoachService) {}

  @Get('usage')
  @ApiOperation({ summary: 'Get current user AI request quota usage' })
  usage(@CurrentUser() user: AuthenticatedUser) {
    return this.coachService.getUsage(user.id);
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List AI coach conversations' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.coachService.listConversations(user.id);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Start a new AI coach conversation' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createConversationSchema)) body: CreateConversationInput,
  ) {
    return this.coachService.createConversation(user.id, body);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Get conversation messages' })
  messages(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.coachService.getConversationMessages(user.id, id);
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Send message to context-aware Gemini AI Health Coach' })
  send(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendCoachMessageSchema)) body: SendCoachMessageInput,
  ) {
    return this.coachService.sendMessage(user.id, id, body);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: 'Delete a conversation and its messages' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.coachService.deleteConversation(user.id, id);
  }

  @Post('messages/:id/feedback')
  @ApiOperation({ summary: 'Submit thumbs up/down feedback on an AI coach message' })
  feedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(messageFeedbackSchema)) body: MessageFeedbackInput,
  ) {
    return this.coachService.setMessageFeedback(user.id, id, body);
  }
}

@Module({
  imports: [
    HealthModule,
    WeightModule,
    FoodModule,
    WaterModule,
    MongooseModule.forFeature([
      { name: AiConversation.name, schema: AiConversationSchema },
      { name: AiMessage.name, schema: AiMessageSchema },
    ]),
  ],
  controllers: [AiCoachController],
  providers: [AiCoachService],
  exports: [AiCoachService, MongooseModule],
})
export class AiCoachModule {}
