import {
  BadGatewayException,
  Global,
  Injectable,
  Logger,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { GoogleGenAI } from '@google/genai';
import { HydratedDocument, Model, Types } from 'mongoose';
import type { ZodSchema } from 'zod';
import type { EnvConfig } from '../../config/env.config';

// ---------------------------------------------------------------------------
// AI Usage / Token / Cost Log Schema
// ---------------------------------------------------------------------------

@Schema({ collection: 'ai_usage_logs', timestamps: { createdAt: true, updatedAt: false } })
export class AiUsageLog {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  feature: string;

  @Prop({ required: true })
  model: string;

  @Prop({ required: true })
  promptVersion: string;

  @Prop({ default: 0 })
  inputTokens: number;

  @Prop({ default: 0 })
  outputTokens: number;

  @Prop({ default: 0 })
  estimatedCostUsd: number;

  @Prop({ default: 0 })
  latencyMs: number;

  @Prop({ type: String, enum: ['ok', 'invalid_output', 'error'], required: true })
  status: 'ok' | 'invalid_output' | 'error';

  @Prop({ type: String, default: null })
  errorMessage: string | null;

  createdAt: Date;
}

export type AiUsageLogDocument = HydratedDocument<AiUsageLog>;
export const AiUsageLogSchema = SchemaFactory.createForClass(AiUsageLog);
AiUsageLogSchema.index({ userId: 1, createdAt: -1 });

// ---------------------------------------------------------------------------
// Provider Abstraction
// ---------------------------------------------------------------------------

export interface GenerateStructuredOptions<T> {
  userId: string;
  feature: string;
  promptVersion: string;
  systemInstruction: string;
  userPrompt: string;
  schema: ZodSchema<T>;
  tier?: 'fast' | 'pro';
  temperature?: number;
}

export interface GenerateStructuredResult<T> {
  data: T;
  model: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');

export interface GenerateStructuredFromImageOptions<T> {
  userId: string;
  feature: string;
  promptVersion: string;
  systemInstruction: string;
  userPrompt: string;
  imageBase64: string;
  mimeType: string;
  schema: ZodSchema<T>;
  temperature?: number;
}

export interface AiProvider {
  isConfigured(): boolean;
  generateStructured<T>(
    options: GenerateStructuredOptions<T>,
  ): Promise<GenerateStructuredResult<T>>;
  generateStructuredFromImage<T>(
    options: GenerateStructuredFromImageOptions<T>,
  ): Promise<GenerateStructuredResult<T>>;
}

// Conservative rough cost estimator ($ per 1M tokens) for monitoring
function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const isPro = model.includes('pro');
  const inRate = isPro ? 1.25 : 0.15;
  const outRate = isPro ? 10.0 : 0.6;
  return Number((((inputTokens * inRate) + (outputTokens * outRate)) / 1_000_000).toFixed(6));
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

@Injectable()
export class GeminiAiProvider implements AiProvider {
  private readonly logger = new Logger(GeminiAiProvider.name);

  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    @InjectModel(AiUsageLog.name)
    private readonly usageModel: Model<AiUsageLogDocument>,
  ) {}

  isConfigured(): boolean {
    const key = this.config.get('GEMINI_API_KEY', { infer: true });
    return Boolean(key && key.trim().length > 10);
  }

  private getModel(tier: 'fast' | 'pro' = 'fast'): string {
    return tier === 'pro'
      ? this.config.get('GEMINI_MODEL_PRO', { infer: true })
      : this.config.get('GEMINI_MODEL_FAST', { infer: true });
  }

  async generateStructured<T>(
    options: GenerateStructuredOptions<T>,
  ): Promise<GenerateStructuredResult<T>> {
    const apiKey = this.config.get('GEMINI_API_KEY', { infer: true });
    if (!apiKey || apiKey.trim().length <= 10) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Google Gemini API is not configured on this server yet.',
      });
    }

    const model = this.getModel(options.tier ?? 'fast');
    const ai = new GoogleGenAI({ apiKey });
    const start = Date.now();

    let lastError = 'Invalid structured response from AI';
    let totalIn = 0;
    let totalOut = 0;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const prompt =
          attempt === 0
            ? options.userPrompt
            : `${options.userPrompt}\n\nIMPORTANT: Your previous output failed schema validation (${lastError}). Return ONLY a valid JSON object matching the exact requested schema.`;

        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: options.systemInstruction,
            responseMimeType: 'application/json',
            temperature: options.temperature ?? 0.35,
          },
        });

        const inTok = response.usageMetadata?.promptTokenCount ?? 0;
        const outTok = response.usageMetadata?.candidatesTokenCount ?? 0;
        totalIn += inTok;
        totalOut += outTok;

        const text = extractJsonText(response.text ?? '');
        const parsedJson: unknown = JSON.parse(text);
        const validated = options.schema.safeParse(parsedJson);

        if (validated.success) {
          const latencyMs = Date.now() - start;
          await this.logUsage(
            options,
            model,
            totalIn,
            totalOut,
            latencyMs,
            'ok',
            null,
          );
          return {
            data: validated.data,
            model,
            promptVersion: options.promptVersion,
            inputTokens: totalIn,
            outputTokens: totalOut,
            latencyMs,
          };
        }

        lastError = validated.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gemini API call failed';
        lastError = msg;
        this.logger.warn(
          `Gemini attempt ${attempt + 1} failed (${options.feature}): ${msg}`,
        );
        // Do not retry auth/quota errors endlessly
        if (/api.?key|401|403|unauthorized|permission|invalid/i.test(msg)) {
          break;
        }
      }
    }

    const latencyMs = Date.now() - start;
    await this.logUsage(
      options,
      model,
      totalIn,
      totalOut,
      latencyMs,
      'error',
      lastError.slice(0, 300),
    );

    throw new BadGatewayException({
      code: 'AI_GENERATION_FAILED',
      message: `Unable to generate a validated AI response right now (${lastError.slice(0, 180)}). No mock data was returned.`,
    });
  }

  async generateStructuredFromImage<T>(
    options: GenerateStructuredFromImageOptions<T>,
  ): Promise<GenerateStructuredResult<T>> {
    const apiKey = this.config.get('GEMINI_API_KEY', { infer: true });
    if (!apiKey || apiKey.trim().length <= 10) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Google Gemini API is not configured on this server yet.',
      });
    }

    const model = this.config.get('GEMINI_MODEL_VISION', { infer: true });
    const ai = new GoogleGenAI({ apiKey });
    const start = Date.now();

    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: options.mimeType,
                  data: options.imageBase64,
                },
              },
              { text: options.userPrompt },
            ],
          },
        ],
        config: {
          systemInstruction: options.systemInstruction,
          responseMimeType: 'application/json',
          temperature: options.temperature ?? 0.25,
        },
      });

      const inTok = response.usageMetadata?.promptTokenCount ?? 0;
      const outTok = response.usageMetadata?.candidatesTokenCount ?? 0;
      const parsedJson: unknown = JSON.parse(extractJsonText(response.text ?? ''));
      const validated = options.schema.safeParse(parsedJson);
      const latencyMs = Date.now() - start;

      if (!validated.success) {
        const errText = validated.error.issues
          .slice(0, 4)
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ');
        await this.logUsage(
          { ...options, tier: 'fast' },
          model,
          inTok,
          outTok,
          latencyMs,
          'invalid_output',
          errText,
        );
        throw new BadGatewayException({
          code: 'AI_INVALID_VISION_OUTPUT',
          message: `Image analysis returned an invalid format (${errText}). Please try a clearer photo or log manually.`,
        });
      }

      await this.logUsage(
        { ...options, tier: 'fast' },
        model,
        inTok,
        outTok,
        latencyMs,
        'ok',
        null,
      );

      return {
        data: validated.data,
        model,
        promptVersion: options.promptVersion,
        inputTokens: inTok,
        outputTokens: outTok,
        latencyMs,
      };
    } catch (err) {
      if (err instanceof BadGatewayException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : 'Vision request failed';
      await this.logUsage(
        { ...options, tier: 'fast' },
        model,
        0,
        0,
        Date.now() - start,
        'error',
        msg.slice(0, 300),
      );
      throw new BadGatewayException({
        code: 'AI_VISION_FAILED',
        message: `Food image recognition failed (${msg.slice(0, 160)}). Please try again or log manually.`,
      });
    }
  }

  private async logUsage<T>(
    options: GenerateStructuredOptions<T>,
    model: string,
    inputTokens: number,
    outputTokens: number,
    latencyMs: number,
    status: 'ok' | 'invalid_output' | 'error',
    errorMessage: string | null,
  ) {
    try {
      await this.usageModel.create({
        userId: new Types.ObjectId(options.userId),
        feature: options.feature,
        model,
        promptVersion: options.promptVersion,
        inputTokens,
        outputTokens,
        estimatedCostUsd: estimateCostUsd(model, inputTokens, outputTokens),
        latencyMs,
        status,
        errorMessage,
      });
    } catch {
      // never fail primary response due to telemetry write
    }
  }
}

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: AiUsageLog.name, schema: AiUsageLogSchema }]),
  ],
  providers: [
    {
      provide: AI_PROVIDER,
      useClass: GeminiAiProvider,
    },
  ],
  exports: [AI_PROVIDER, MongooseModule],
})
export class AiModule {}
