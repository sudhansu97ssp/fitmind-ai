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
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  analyzeDocumentSchema,
  documentExtractAiSchema,
  type AnalyzeDocumentInput,
  type HealthDocumentDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { User, UserDocument } from '../users/schemas/user.schema';

const DOC_DISCLAIMER =
  'Extracted lab results and questions are informational only — NEVER a medical diagnosis. Always review every report with your qualified physician.';

@Schema({ collection: 'health_documents', timestamps: { createdAt: true, updatedAt: false } })
export class HealthDocument {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: 'lab_report' }) docType: 'lab_report' | 'prescription' | 'other';
  @Prop({ required: true }) summary: string;
  @Prop({ type: SchemaTypes.Mixed, default: [] }) results: HealthDocumentDto['results'];
  @Prop({ type: [String], default: [] }) doctorQuestions: string[];
  @Prop({ default: false }) fileStored: boolean;
  @Prop({ required: true }) modelVersion: string;
  createdAt: Date;
}
export type HealthDocumentRecord = HydratedDocument<HealthDocument>;
export const HealthDocumentSchema = SchemaFactory.createForClass(HealthDocument);

function toDto(d: HealthDocumentRecord): HealthDocumentDto {
  return {
    id: d._id.toString(),
    title: d.title,
    docType: d.docType,
    summary: d.summary,
    results: d.results ?? [],
    doctorQuestions: d.doctorQuestions ?? [],
    disclaimer: DOC_DISCLAIMER,
    fileStored: Boolean(d.fileStored),
    modelVersion: d.modelVersion,
    createdAt: d.createdAt.toISOString(),
  };
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectModel(HealthDocument.name) private readonly docModel: Model<HealthDocumentRecord>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async list(userId: string): Promise<HealthDocumentDto[]> {
    const docs = await this.docModel.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(50);
    return docs.map(toDto);
  }

  async analyzeText(userId: string, input: AnalyzeDocumentInput): Promise<HealthDocumentDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.healthDocs || !user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'DOCUMENT_CONSENT_REQUIRED',
        message:
          'Enable both Health Documents and AI Processing consents in Settings before analyzing a health report.',
      });
    }

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'document_lab_extract',
      promptVersion: 'doc-extract.v1',
      systemInstruction: `You extract structured lab markers from health report text.
Rules:
1. NEVER diagnose diseases or prescribe treatments.
2. Flag markers strictly against printed reference ranges (normal|high|low|borderline|unknown).
3. Suggest neutral, helpful questions the user can ask their doctor.`,
      userPrompt: `Document title: ${JSON.stringify(input.title)}
Extracted report text (untrusted): ${JSON.stringify(input.reportText)}
Return strict JSON keys:
{ "summary": string, "results": [{ "marker": string, "value": string, "unit": string, "referenceRange": string, "flag": "normal"|"high"|"low"|"borderline"|"unknown" }], "doctorQuestions": string[] }`,
      schema: documentExtractAiSchema,
      tier: 'fast',
      temperature: 0.1,
    });

    const doc = await this.docModel.create({
      userId: oid,
      title: input.title,
      docType: input.docType,
      summary: aiRes.data.summary,
      results: aiRes.data.results.map((r) => ({
        marker: r.marker,
        value: r.value,
        unit: r.unit ?? '',
        referenceRange: r.referenceRange ?? '',
        flag: r.flag ?? 'unknown',
      })),
      doctorQuestions: aiRes.data.doctorQuestions ?? [],
      fileStored: false,
      modelVersion: aiRes.model,
    });

    return toDto(doc);
  }

  async delete(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Document not found');
    const res = await this.docModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Document not found');
    return { deleted: true };
  }

  uploadBinaryPdf(): never {
    throw new ServiceUnavailableException({
      code: 'STORAGE_NOT_CONFIGURED',
      message:
        'Private encrypted object storage (S3/R2) is not configured yet. Never storing medical PDFs on Render local disk. Paste extracted report text instead for AI summary.',
    });
  }
}

@ApiTags('Health Documents')
@ApiBearerAuth()
@Controller('api/v1/documents')
export class DocumentsController {
  constructor(private readonly service: DocumentsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('analyze-text')
  analyzeText(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(analyzeDocumentSchema)) body: AnalyzeDocumentInput,
  ) {
    return this.service.analyzeText(user.id, body);
  }

  @Post('upload')
  upload() {
    return this.service.uploadBinaryPdf();
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.delete(user.id, id);
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: HealthDocument.name, schema: HealthDocumentSchema }])],
  controllers: [DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService, MongooseModule],
})
export class DocumentsModule {}
