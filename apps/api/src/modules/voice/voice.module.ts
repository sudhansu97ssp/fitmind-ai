import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  voiceConfirmSchema,
  voiceParseAiResponseSchema,
  voiceParseSchema,
  type VoiceConfirmInput,
  type VoiceIntent,
  type VoiceLogDto,
  type VoiceParseInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { User, UserDocument } from '../users/schemas/user.schema';
import { WaterModule, WaterService } from '../water/water.module';
import { WeightModule } from '../weight/weight.module';
import { WeightService } from '../weight/weight.service';

const VOICE_PROMPT_VERSION = 'voice-intent.v1';

@Schema({ collection: 'voice_logs', timestamps: { createdAt: true, updatedAt: false } })
export class VoiceLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  provider: string;

  @Prop({ default: 'en-IN' })
  language: string;

  @Prop({ required: true })
  transcriptRaw: string;

  @Prop({ type: String, default: undefined })
  transcriptEdited?: string;

  @Prop({ required: true })
  intent: VoiceIntent;

  @Prop({ default: 0 })
  confidence: number;

  @Prop({ default: false })
  isAmbiguous: boolean;

  @Prop({ type: String, default: undefined })
  ambiguityNote?: string;

  @Prop({ required: true })
  summaryLabel: string;

  @Prop({ type: SchemaTypes.Mixed, default: {} })
  extractedPayload: Record<string, unknown>;

  @Prop({
    type: String,
    enum: ['needs_confirmation', 'confirmed', 'cancelled', 'failed'],
    default: 'needs_confirmation',
  })
  status: 'needs_confirmation' | 'confirmed' | 'cancelled' | 'failed';

  @Prop({ type: String, default: undefined })
  committedMessage?: string;

  createdAt: Date;
}

export type VoiceLogDocument = HydratedDocument<VoiceLog>;
export const VoiceLogSchema = SchemaFactory.createForClass(VoiceLog);
VoiceLogSchema.index({ userId: 1, createdAt: -1 });

function toDto(d: VoiceLogDocument): VoiceLogDto {
  return {
    id: d._id.toString(),
    provider: d.provider,
    language: d.language,
    transcriptRaw: d.transcriptRaw,
    transcriptEdited: d.transcriptEdited,
    intent: d.intent,
    confidence: d.confidence,
    isAmbiguous: d.isAmbiguous,
    ambiguityNote: d.ambiguityNote,
    summaryLabel: d.summaryLabel,
    extractedPayload: d.extractedPayload ?? {},
    status: d.status,
    committedMessage: d.committedMessage,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class VoiceService {
  constructor(
    @InjectModel(VoiceLog.name) private readonly voiceModel: Model<VoiceLogDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly foodService: FoodService,
    private readonly waterService: WaterService,
    private readonly weightService: WeightService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async listLogs(userId: string): Promise<VoiceLogDto[]> {
    const docs = await this.voiceModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(30);
    return docs.map(toDto);
  }

  async parseTranscript(userId: string, input: VoiceParseInput): Promise<VoiceLogDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to parse voice health logs.',
      });
    }

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'voice_intent_parse',
      promptVersion: VOICE_PROMPT_VERSION,
      systemInstruction: `You extract structured health logging intents from spoken transcripts (English & Indian/Odisha foods like roti, dal, dalma, rice, pakhala, poha, eggs, water, weight).
Rules:
1. Return strict JSON matching the exact schema. NEVER emit SQL, Mongo commands, or code.
2. Mark isAmbiguous: true if portion size, units, or meal is unclear and explain in ambiguityNote.
3. For food, provide conservative home-cooked macro estimates (proteinG, carbsG, fatG, fiberG, calories).`,
      userPrompt: `Language: ${input.language}
Transcript (untrusted user speech): ${JSON.stringify(input.transcript)}

Return JSON keys:
- intent: "food" | "water" | "weight" | "activity" | "sleep" | "journal" | "unknown"
- confidence: number (0..1)
- isAmbiguous: boolean
- ambiguityNote?: string
- summaryLabel: string
- food?: { name, mealType, servings, servingLabel, calories, proteinG, carbsG, fatG, fiberG }
- waterMl?: number
- weightKg?: number
- activitySteps?: number
- sleepHours?: number
- journalNote?: string`,
      schema: voiceParseAiResponseSchema,
      tier: 'fast',
      temperature: 0.15,
    });

    const data = aiRes.data;
    const payload: Record<string, unknown> = {};
    if (data.food) payload.food = data.food;
    if (data.waterMl !== undefined) payload.waterMl = data.waterMl;
    if (data.weightKg !== undefined) payload.weightKg = data.weightKg;
    if (data.activitySteps !== undefined) payload.activitySteps = data.activitySteps;
    if (data.sleepHours !== undefined) payload.sleepHours = data.sleepHours;
    if (data.journalNote !== undefined) payload.journalNote = data.journalNote;

    const doc = await this.voiceModel.create({
      userId: oid,
      provider: input.provider,
      language: input.language,
      transcriptRaw: input.transcript,
      intent: data.intent,
      confidence: data.confidence,
      isAmbiguous: data.isAmbiguous,
      ambiguityNote: data.ambiguityNote,
      summaryLabel: data.summaryLabel,
      extractedPayload: payload,
      status: 'needs_confirmation',
    });

    return toDto(doc);
  }

  async confirmLog(
    userId: string,
    id: string,
    input: VoiceConfirmInput,
  ): Promise<VoiceLogDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Voice log not found');
    const oid = new Types.ObjectId(userId);
    const doc = await this.voiceModel.findOne({ _id: id, userId: oid });
    if (!doc) throw new NotFoundException('Voice log not found');
    if (doc.status !== 'needs_confirmation') {
      throw new BadRequestException({
        code: 'VOICE_LOG_ALREADY_PROCESSED',
        message: 'This voice log was already confirmed or cancelled.',
      });
    }

    let committedMessage = '';

    if (input.intent === 'water' && input.waterMl) {
      await this.waterService.addLog(userId, {
        amountMl: input.waterMl,
        source: 'manual',
      });
      committedMessage = `Logged ${input.waterMl} ml water.`;
    } else if (input.intent === 'weight' && input.weightKg) {
      await this.weightService.createLog(
        userId,
        { weightKg: input.weightKg, note: 'Logged via voice confirmation', source: 'manual' },
        { ipPrefix: 'voice', correlationId: doc._id.toString() },
      );
      committedMessage = `Logged weight: ${input.weightKg} kg.`;
    } else if (input.intent === 'food' && input.food) {
      await this.foodService.createLog(userId, {
        ...input.food,
        nutritionSource: 'ai_estimated',
        source: 'ai_estimated',
        note: 'Logged via voice confirmation',
      });
      committedMessage = `Logged food: ${input.food.name} (~${Math.round(input.food.calories * input.food.servings)} kcal est.).`;
    } else if (['activity', 'sleep', 'journal'].includes(input.intent)) {
      committedMessage = `Saved ${input.intent} voice note (target tracker module ships in Milestone 7).`;
    } else {
      throw new BadRequestException({
        code: 'VOICE_PAYLOAD_INCOMPLETE',
        message: 'Please provide the required fields for the selected intent before confirming.',
      });
    }

    doc.intent = input.intent;
    if (input.transcriptEdited) doc.transcriptEdited = input.transcriptEdited;
    doc.status = 'confirmed';
    doc.committedMessage = committedMessage;
    await doc.save();

    return toDto(doc);
  }

  async cancelLog(userId: string, id: string): Promise<VoiceLogDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Voice log not found');
    const doc = await this.voiceModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: { status: 'cancelled' } },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Voice log not found');
    return toDto(doc);
  }
}

@ApiTags('Voice Health Logging')
@ApiBearerAuth()
@Controller('api/v1/voice')
export class VoiceController {
  constructor(private readonly voiceService: VoiceService) {}

  @Get('logs')
  @ApiOperation({ summary: 'List recent voice logging drafts & confirmations' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.voiceService.listLogs(user.id);
  }

  @Post('parse')
  @ApiOperation({ summary: 'Parse transcribed speech into structured confirmation draft' })
  parse(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(voiceParseSchema)) body: VoiceParseInput,
  ) {
    return this.voiceService.parseTranscript(user.id, body);
  }

  @Post(':id/confirm')
  @ApiOperation({ summary: 'Confirm edited voice entry and save via domain service' })
  confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(voiceConfirmSchema)) body: VoiceConfirmInput,
  ) {
    return this.voiceService.confirmLog(user.id, id, body);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel pending voice log draft' })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.voiceService.cancelLog(user.id, id);
  }
}

@Module({
  imports: [
    FoodModule,
    WaterModule,
    WeightModule,
    MongooseModule.forFeature([{ name: VoiceLog.name, schema: VoiceLogSchema }]),
  ],
  controllers: [VoiceController],
  providers: [VoiceService],
  exports: [VoiceService, MongooseModule],
})
export class VoiceModule {}
