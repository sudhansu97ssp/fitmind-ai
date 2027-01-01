import {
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
  ServiceUnavailableException,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  SUPPORTED_FORM_EXERCISES,
  analyzeWorkoutFormSchema,
  type AnalyzeWorkoutFormInput,
  type WorkoutFormAnalysisDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { User, UserDocument } from '../users/schemas/user.schema';

const FORM_LIMITATIONS =
  'Text-based coaching cues only (automated video pose-estimation requires external video storage and computer-vision infrastructure). Never diagnoses injuries or guarantees injury prevention — consult a qualified coach or physiotherapist for persistent pain.';

export const POSE_ANALYSIS_PROVIDER = Symbol('POSE_ANALYSIS_PROVIDER');

export interface PoseAnalysisProvider {
  isConfigured(): boolean;
  analyzeVideo(): Promise<never>;
}

@Injectable()
export class PendingPosePipelineProvider implements PoseAnalysisProvider {
  isConfigured(): boolean {
    return false;
  }

  async analyzeVideo(): Promise<never> {
    throw new ServiceUnavailableException({
      code: 'VIDEO_STORAGE_NOT_CONFIGURED',
      message:
        'Private video object storage and asynchronous pose-estimation workers (e.g., MediaPipe/MoveNet pipeline) are not configured on this server yet. No video was stored.',
    });
  }
}

@Schema({ collection: 'workout_form_analyses', timestamps: { createdAt: true, updatedAt: false } })
export class WorkoutFormAnalysis {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true }) exercise: string;
  @Prop({ required: true }) notes: string;
  @Prop({ type: String, required: true, default: 'coaching_heuristics_ai' })
  provider: WorkoutFormAnalysisDto['provider'];
  @Prop({ required: true }) confidenceLabel: string;
  @Prop({ type: [String], default: [] }) cues: string[];
  @Prop({ type: [String], default: [] }) potentialIssues: string[];
  @Prop({ type: [String], default: [] }) correctiveSuggestions: string[];
  @Prop({ default: false }) videoStored: boolean;
  createdAt: Date;
}
export type WorkoutFormAnalysisDocument = HydratedDocument<WorkoutFormAnalysis>;
export const WorkoutFormAnalysisSchema = SchemaFactory.createForClass(WorkoutFormAnalysis);
WorkoutFormAnalysisSchema.index({ userId: 1, createdAt: -1 });

const formAiSchema = z.object({
  confidenceLabel: z.string().min(3).max(80).default('Moderate (text self-report only)'),
  cues: z.array(z.string()).min(1).max(6),
  potentialIssues: z.array(z.string()).max(6).default([]),
  correctiveSuggestions: z.array(z.string()).min(1).max(6),
});

function toDto(d: WorkoutFormAnalysisDocument): WorkoutFormAnalysisDto {
  return {
    id: d._id.toString(),
    exercise: d.exercise,
    provider: d.provider,
    confidenceLabel: d.confidenceLabel,
    cues: d.cues,
    potentialIssues: d.potentialIssues,
    correctiveSuggestions: d.correctiveSuggestions,
    limitations: FORM_LIMITATIONS,
    videoStored: d.videoStored,
    createdAt: d.createdAt.toISOString(),
  };
}

@Injectable()
export class WorkoutFormService {
  constructor(
    @InjectModel(WorkoutFormAnalysis.name)
    private readonly model: Model<WorkoutFormAnalysisDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
    @Inject(POSE_ANALYSIS_PROVIDER) private readonly poseProvider: PoseAnalysisProvider,
  ) {}

  capabilities() {
    return {
      supportedExercises: SUPPORTED_FORM_EXERCISES,
      videoPipelineConfigured: this.poseProvider.isConfigured(),
      textCoachingAvailable: this.aiProvider.isConfigured(),
      limitations: FORM_LIMITATIONS,
    };
  }

  async uploadVideo() {
    return this.poseProvider.analyzeVideo();
  }

  async list(userId: string): Promise<WorkoutFormAnalysisDto[]> {
    const docs = await this.model
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(30);
    return docs.map(toDto);
  }

  async analyzeNotes(userId: string, input: AnalyzeWorkoutFormInput): Promise<WorkoutFormAnalysisDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to run Workout Form coaching cues.',
      });
    }

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'workout_form_cues',
      promptVersion: 'workout-form.v1',
      systemInstruction:
        'Provide practical, safe exercise technique cues based on the user self-reported notes. Do NOT diagnose injuries, claim medical clearance, or guarantee injury prevention. Return strict JSON with { confidenceLabel, cues, potentialIssues, correctiveSuggestions }.',
      userPrompt: JSON.stringify({ exercise: input.exercise, notes: input.notes }),
      schema: formAiSchema,
      tier: 'fast',
      temperature: 0.3,
    });

    const doc = await this.model.create({
      userId: oid,
      exercise: input.exercise,
      notes: input.notes,
      provider: 'coaching_heuristics_ai',
      confidenceLabel: aiRes.data.confidenceLabel ?? 'Moderate (text self-report only)',
      cues: aiRes.data.cues,
      potentialIssues: aiRes.data.potentialIssues ?? [],
      correctiveSuggestions: aiRes.data.correctiveSuggestions,
      videoStored: false,
    });
    return toDto(doc);
  }

  async remove(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Analysis not found');
    const res = await this.model.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Analysis not found');
    return { deleted: true };
  }
}

@ApiTags('Workout Form Assistant')
@ApiBearerAuth()
@Controller('api/v1/workout-form')
export class WorkoutFormController {
  constructor(private readonly service: WorkoutFormService) {}

  @Get('capabilities')
  capabilities() {
    return this.service.capabilities();
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('upload-video')
  uploadVideo() {
    return this.service.uploadVideo();
  }

  @Post('analyze')
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(analyzeWorkoutFormSchema)) body: AnalyzeWorkoutFormInput,
  ) {
    return this.service.analyzeNotes(user.id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.remove(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: WorkoutFormAnalysis.name, schema: WorkoutFormAnalysisSchema },
    ]),
  ],
  controllers: [WorkoutFormController],
  providers: [
    WorkoutFormService,
    { provide: POSE_ANALYSIS_PROVIDER, useClass: PendingPosePipelineProvider },
  ],
  exports: [WorkoutFormService, MongooseModule],
})
export class WorkoutFormModule {}
