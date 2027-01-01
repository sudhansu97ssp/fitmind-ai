import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
  Module,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  confirmFoodRecognitionSchema,
  foodRecognitionAiResponseSchema,
  type ConfirmFoodRecognitionInput,
  type FoodRecognitionJobDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { User, UserDocument } from '../users/schemas/user.schema';

const FOOD_VISION_PROMPT_VERSION = 'food-vision.v1';
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DISCLAIMER =
  'Photo-based nutrition values are approximate AI estimates with portion uncertainty. Review and edit before saving — never treat image estimates as exact lab calories.';

@Schema({ collection: 'food_recognition_jobs', timestamps: { createdAt: true, updatedAt: false } })
export class FoodRecognitionJob {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: ['needs_confirmation', 'confirmed', 'failed'], default: 'needs_confirmation' })
  status: 'needs_confirmation' | 'confirmed' | 'failed';

  @Prop({ required: true })
  dishSummary: string;

  @Prop({ type: SchemaTypes.Mixed, default: [] })
  items: FoodRecognitionJobDto['items'];

  @Prop({ required: true })
  portionUncertaintyNote: string;

  @Prop({ default: false })
  imageStored: boolean;

  @Prop({ required: true })
  modelVersion: string;

  @Prop({ required: true })
  promptVersion: string;

  @Prop({ type: [String], default: [] })
  confirmedFoodLogIds: string[];

  createdAt: Date;
}

export type FoodRecognitionJobDocument = HydratedDocument<FoodRecognitionJob>;
export const FoodRecognitionJobSchema = SchemaFactory.createForClass(FoodRecognitionJob);
FoodRecognitionJobSchema.index({ userId: 1, createdAt: -1 });

function toDto(d: FoodRecognitionJobDocument): FoodRecognitionJobDto {
  return {
    id: d._id.toString(),
    status: d.status,
    dishSummary: d.dishSummary,
    items: d.items ?? [],
    portionUncertaintyNote: d.portionUncertaintyNote,
    imageStored: Boolean(d.imageStored),
    modelVersion: d.modelVersion,
    promptVersion: d.promptVersion,
    confirmedFoodLogIds: d.confirmedFoodLogIds ?? [],
    disclaimer: DISCLAIMER,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class FoodRecognitionService {
  constructor(
    @InjectModel(FoodRecognitionJob.name)
    private readonly jobModel: Model<FoodRecognitionJobDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly foodService: FoodService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async listJobs(userId: string): Promise<FoodRecognitionJobDto[]> {
    const docs = await this.jobModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(20);
    return docs.map(toDto);
  }

  async analyzeImage(
    userId: string,
    file?: { buffer: Buffer; mimetype: string; size: number },
  ): Promise<FoodRecognitionJobDto> {
    if (!file) {
      throw new BadRequestException({
        code: 'IMAGE_REQUIRED',
        message: 'Please attach a JPEG, PNG, or WebP meal photo.',
      });
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE_TYPE',
        message: 'Only JPEG, PNG, and WebP images are supported.',
      });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException({
        code: 'IMAGE_TOO_LARGE',
        message: 'Image must be 5 MB or smaller.',
      });
    }

    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to analyze food photos.',
      });
    }

    const aiRes = await this.aiProvider.generateStructuredFromImage({
      userId,
      feature: 'food_photo_recognition',
      promptVersion: FOOD_VISION_PROMPT_VERSION,
      imageBase64: file.buffer.toString('base64'),
      mimeType: file.mimetype,
      systemInstruction: `You are FitMind AI's multimodal food recognition assistant.
Rules:
1. Identify visible foods including Indian/Odisha dishes (thali, dalma, rice, dal, roti, pakhala, paneer, vegetables, eggs, fish, chicken).
2. Return strictly valid JSON matching the requested schema.
3. Provide honest confidence (0..1) and NEVER claim exact calories from a photo.
4. Always note hidden oil/ghee/portion uncertainty in portionUncertaintyNote.`,
      userPrompt: `Analyze this meal photo and return JSON:
{
  "dishSummary": string,
  "items": [
    {
      "name": string,
      "portionEstimate": string,
      "confidence": number (0..1),
      "estimatedCalories": number,
      "proteinG": number,
      "carbsG": number,
      "fatG": number,
      "fiberG": number
    }
  ],
  "portionUncertaintyNote": string
}`,
      schema: foodRecognitionAiResponseSchema,
      temperature: 0.2,
    });

    // Cross-reference gently with our IFCT/Odisha catalog for transparency
    const enrichedItems: FoodRecognitionJobDto['items'] = [];
    for (const item of aiRes.data.items) {
      const matches = await this.foodService.searchItems(userId, item.name.split(' ')[0]);
      enrichedItems.push({
        ...item,
        fiberG: item.fiberG ?? 0,
        nutritionSource: 'ai_estimated',
        matchedCatalogName: matches[0]?.name,
      });
    }

    // Raw image buffer is intentionally discarded after inference (no unconsented/local disk storage)
    const doc = await this.jobModel.create({
      userId: oid,
      status: 'needs_confirmation',
      dishSummary: aiRes.data.dishSummary,
      items: enrichedItems,
      portionUncertaintyNote: aiRes.data.portionUncertaintyNote,
      imageStored: false,
      modelVersion: aiRes.model,
      promptVersion: aiRes.promptVersion,
      confirmedFoodLogIds: [],
    });

    return toDto(doc);
  }

  async confirmJob(
    userId: string,
    jobId: string,
    input: ConfirmFoodRecognitionInput,
  ): Promise<FoodRecognitionJobDto> {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Recognition job not found');
    const oid = new Types.ObjectId(userId);
    const job = await this.jobModel.findOne({ _id: jobId, userId: oid });
    if (!job) throw new NotFoundException('Recognition job not found');
    if (job.status === 'confirmed') {
      throw new BadRequestException({
        code: 'JOB_ALREADY_CONFIRMED',
        message: 'This food photo analysis was already confirmed.',
      });
    }

    const logIds: string[] = [];
    for (const item of input.items) {
      const created = await this.foodService.createLog(userId, {
        name: item.name,
        mealType: input.mealType,
        servings: item.servings,
        servingLabel: item.servingLabel,
        calories: item.calories,
        proteinG: item.proteinG,
        carbsG: item.carbsG,
        fatG: item.fatG,
        fiberG: item.fiberG ?? 0,
        nutritionSource: 'ai_estimated',
        source: 'ai_estimated',
        note: 'Logged via AI food photo recognition (user confirmed)',
      });
      logIds.push(created.id);
    }

    job.status = 'confirmed';
    job.confirmedFoodLogIds = logIds;
    await job.save();
    return toDto(job);
  }

  async deleteJob(userId: string, jobId: string) {
    if (!Types.ObjectId.isValid(jobId)) throw new NotFoundException('Recognition job not found');
    const res = await this.jobModel.deleteOne({
      _id: jobId,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Recognition job not found');
    return { deleted: true, imageDeleted: true };
  }
}

@ApiTags('AI Food Photo Recognition')
@ApiBearerAuth()
@Controller('api/v1/food-recognition')
export class FoodRecognitionController {
  constructor(private readonly service: FoodRecognitionService) {}

  @Get('jobs')
  @ApiOperation({ summary: 'List recent food photo recognition jobs' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listJobs(user.id);
  }

  @Post('analyze')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Analyze a meal photo using Gemini multimodal vision' })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: MAX_IMAGE_BYTES },
    }),
  )
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string; size: number },
  ) {
    return this.service.analyzeImage(user.id, file);
  }

  @Post('jobs/:id/confirm')
  @ApiOperation({ summary: 'Save user-edited recognized items into FoodLogs' })
  confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(confirmFoodRecognitionSchema))
    body: ConfirmFoodRecognitionInput,
  ) {
    return this.service.confirmJob(user.id, id, body);
  }

  @Delete('jobs/:id')
  @ApiOperation({ summary: 'Delete food recognition job record' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteJob(user.id, id);
  }
}

@Module({
  imports: [
    FoodModule,
    MongooseModule.forFeature([
      { name: FoodRecognitionJob.name, schema: FoodRecognitionJobSchema },
    ]),
  ],
  controllers: [FoodRecognitionController],
  providers: [FoodRecognitionService],
  exports: [FoodRecognitionService, MongooseModule],
})
export class FoodRecognitionModule {}
