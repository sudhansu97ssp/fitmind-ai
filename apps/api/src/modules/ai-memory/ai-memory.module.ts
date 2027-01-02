import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, Types } from 'mongoose';
import {
  createMemoryItemSchema,
  ragSearchSchema,
  updateMemoryItemSchema,
  type CreateMemoryItemInput,
  type MemoryCategory,
  type MemoryItemDto,
  type RagChunkDto,
  type RagSearchInput,
  type UpdateMemoryItemInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

// ---------------------------------------------------------------------------
// Permission-Controlled AI Memory Schema (user_ai_context)
// ---------------------------------------------------------------------------

@Schema({ collection: 'user_ai_context', timestamps: true })
export class UserAiContextItem {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true, index: true }) category: MemoryCategory;
  @Prop({ required: true, trim: true, maxlength: 80 }) key: string;
  @Prop({ required: true, trim: true, maxlength: 400 }) value: string;
  @Prop({ type: String, required: true, default: 'user_approved' })
  source: 'user_approved' | 'ai_suggested';
  @Prop({ type: Date, default: null, index: true }) expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type UserAiContextItemDocument = HydratedDocument<UserAiContextItem>;
export const UserAiContextItemSchema = SchemaFactory.createForClass(UserAiContextItem);
UserAiContextItemSchema.index({ userId: 1, category: 1, updatedAt: -1 });

// ---------------------------------------------------------------------------
// Trusted Authoritative Health Knowledge Base (Versioned Guidelines)
// ---------------------------------------------------------------------------

const GUIDELINE_CHUNKS: Array<{ id: string; title: string; text: string; citation: string; tags: string[] }> = [
  {
    id: 'g-bmi-sa',
    title: 'Asian & South Asian BMI Screening Thresholds',
    text: 'For Asian and South Asian adults, cardio-metabolic risk increases at lower BMI levels: healthy 18.5-22.9 kg/m2, overweight/increased risk 23.0-27.4 kg/m2, and high risk/obese >= 27.5 kg/m2. Pair BMI with waist-to-height ratio (< 0.50).',
    citation: 'WHO Asia-Pacific / ICMR-NIN (2024)',
    tags: ['bmi', 'asian', 'south', 'indian', 'weight', 'waist', 'risk', 'threshold'],
  },
  {
    id: 'g-protein-deficit',
    title: 'Protein Intake During Sustainable Weight Loss',
    text: 'Higher protein intake (typically ~1.2-1.8 g/kg target/reference weight for healthy adults without kidney disease) helps preserve lean muscle mass and satiety during a moderate calorie deficit. Distribute across dal, paneer, curd, eggs, tofu, fish, or sattu/chhatua.',
    citation: 'ICMR-NIN / Sports Nutrition Consensus',
    tags: ['protein', 'weight', 'loss', 'deficit', 'muscle', 'dal', 'paneer', 'indian', 'odisha'],
  },
  {
    id: 'g-bp-aha',
    title: 'Adult Blood Pressure Reference Ranges',
    text: 'Normal adult blood pressure is typically < 120/80 mmHg. Elevated systolic is 120-129 mmHg (<80 diastolic); stage 1 hypertension starts at 130-139/80-89 mmHg. Single readings fluctuate; review repeated trends with a physician.',
    citation: 'AHA/ACC Blood Pressure Guidance (2023)',
    tags: ['blood', 'pressure', 'bp', 'systolic', 'diastolic', 'heart', 'cardiovascular'],
  },
  {
    id: 'g-glucose-ada',
    title: 'Glucose & HbA1c Screening Ranges',
    text: 'Fasting glucose 70-99 mg/dL is typically normal, 100-125 mg/dL borderline/prediabetes range. HbA1c < 5.7% normal, 5.7-6.4% borderline/prediabetes, >= 6.5% warrants clinical evaluation. Never self-diagnose from a single lab reading.',
    citation: 'ADA Standards of Care (2025)',
    tags: ['glucose', 'sugar', 'hba1c', 'metabolic', 'diabetes', 'fasting', 'lab'],
  },
  {
    id: 'g-lipids-aha',
    title: 'Adult Lipid Profile Basics',
    text: 'General adult lipid reference: Total cholesterol < 200 mg/dL, LDL < 100 mg/dL (lower if clinician advises), HDL >= 40 mg/dL (men) / >= 50 mg/dL (women), fasting triglycerides < 150 mg/dL. Fibre, movement, and reducing trans fats support lipid health.',
    citation: 'AHA/NCEP Adult Lipid Reference (2024)',
    tags: ['lipid', 'cholesterol', 'ldl', 'hdl', 'triglyceride', 'heart', 'fat'],
  },
  {
    id: 'g-sleep-recovery',
    title: 'Sleep Duration, Consistency & Recovery',
    text: 'Most adults benefit from 7-9 hours of regular sleep per night. Consistent bedtime and wake-up timing improve recovery, appetite regulation, energy, and workout quality. Chronic sleep restriction can stall weight loss.',
    citation: 'National Sleep Foundation Adult Guidance',
    tags: ['sleep', 'recovery', 'fatigue', 'tired', 'rest', 'workout', 'plateau'],
  },
  {
    id: 'g-hydration',
    title: 'Daily Hydration Guidance',
    text: 'Fluid needs vary with body size, climate, sweat rate, and activity. Many adults target ~2.0-3.0 L/day from water and foods. Avoid extreme overhydration (> 6 L/day unless medically advised).',
    citation: 'General Adult Hydration Guidance',
    tags: ['water', 'hydration', 'drink', 'fluid', 'ml'],
  },
  {
    id: 'g-plateau',
    title: 'Understanding Weight Loss Plateaus',
    text: 'Short-term scale fluctuations (0.5-1.5 kg) reflect water, sodium, glycogen, and digestion — not fat gain. True plateaus span 2-4+ weeks of flat 7-day rolling averages. Common non-pathological drivers include unlogged snacks/oils, reduced NEAT steps, sleep debt, and resistance-training water retention.',
    citation: 'FitMind AI Evidence Summary',
    tags: ['plateau', 'weight', 'stalled', 'gym', 'reducing', 'retention', 'water', 'calorie'],
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function scoreOverlap(queryTokens: string[], docText: string, tags: string[] = []): number {
  if (queryTokens.length === 0) return 0;
  const hay = new Set(tokenize(docText));
  const tagSet = new Set(tags.map((t) => t.toLowerCase()));
  let score = 0;
  for (const qt of queryTokens) {
    if (tagSet.has(qt)) score += 2.2;
    else if (hay.has(qt)) score += 1;
  }
  return Math.round((score / Math.max(1, queryTokens.length)) * 100) / 100;
}

function toDto(d: UserAiContextItemDocument): MemoryItemDto {
  return {
    id: d._id.toString(),
    category: d.category,
    key: d.key,
    value: d.value,
    source: d.source,
    expiresAt: d.expiresAt ? d.expiresAt.toISOString() : null,
    createdAt: d.createdAt?.toISOString() ?? new Date().toISOString(),
    updatedAt: d.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class AiMemoryService {
  constructor(
    @InjectModel(UserAiContextItem.name)
    private readonly model: Model<UserAiContextItemDocument>,
  ) {}

  async list(userId: string, includeExpired = false): Promise<MemoryItemDto[]> {
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
    if (!includeExpired) {
      filter.$or = [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }];
    }
    const docs = await this.model.find(filter).sort({ updatedAt: -1 }).limit(100);
    return docs.map(toDto);
  }

  async create(userId: string, input: CreateMemoryItemInput): Promise<MemoryItemDto> {
    const doc = await this.model.create({
      userId: new Types.ObjectId(userId),
      category: input.category,
      key: input.key,
      value: input.value,
      source: 'user_approved',
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    });
    return toDto(doc);
  }

  async update(userId: string, id: string, input: UpdateMemoryItemInput): Promise<MemoryItemDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Memory item not found');
    const setObj: Record<string, unknown> = {};
    if (input.value !== undefined) setObj.value = input.value;
    if (input.expiresAt !== undefined) setObj.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

    const doc = await this.model.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: setObj },
      { new: true },
    );
    if (!doc) throw new NotFoundException('Memory item not found');
    return toDto(doc);
  }

  async remove(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Memory item not found');
    const res = await this.model.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (res.deletedCount === 0) throw new NotFoundException('Memory item not found');
    return { deleted: true };
  }

  async clearAll(userId: string) {
    const res = await this.model.deleteMany({ userId: new Types.ObjectId(userId) });
    return { deletedCount: res.deletedCount };
  }
}

@Injectable()
export class RagRetrievalService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly memoryService: AiMemoryService,
  ) {}

  /**
   * User-scoped semantic/lexical hybrid retrieval engine with source attribution.
   * Never leaks documents or memory across users, and respects healthDocs consent.
   */
  async search(userId: string, input: RagSearchInput): Promise<RagChunkDto[]> {
    const oid = new Types.ObjectId(userId);
    const queryTokens = tokenize(input.query);
    const candidates: RagChunkDto[] = [];

    // 1. Authoritative clinical/nutrition reference guidelines
    for (const g of GUIDELINE_CHUNKS) {
      const score = scoreOverlap(queryTokens, `${g.title} ${g.text}`, g.tags);
      if (score > 0) {
        candidates.push({
          id: g.id,
          sourceType: 'guideline',
          title: g.title,
          snippet: g.text,
          citation: g.citation,
          score,
        });
      }
    }

    // 2. User-approved AI memory items (strictly scoped by userId!)
    const memories = await this.memoryService.list(userId, false);
    for (const m of memories) {
      const text = `${m.category} ${m.key} ${m.value}`;
      const score = scoreOverlap(queryTokens, text);
      if (score > 0) {
        candidates.push({
          id: `mem-${m.id}`,
          sourceType: 'user_memory',
          title: `Your preference: ${m.key}`,
          snippet: m.value,
          citation: 'Approved Personal Memory',
          score: score + 0.2,
        });
      }
    }

    // 3. User's own health documents (strictly consent-gated by healthDocs!)
    const user = await this.connection
      .collection('users')
      .findOne({ _id: oid }, { projection: { consents: 1 } });
    if (user?.consents?.healthDocs) {
      const docs = await this.connection
        .collection('health_documents')
        .find({ userId: oid })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();
      for (const d of docs) {
        const resultText = Array.isArray(d.results)
          ? d.results.map((r: any) => `${r.marker} ${r.value} ${r.unit ?? ''} (${r.flag})`).join('; ')
          : '';
        const text = `${d.title ?? ''} ${d.summary ?? ''} ${resultText}`;
        const score = scoreOverlap(queryTokens, text);
        if (score > 0) {
          candidates.push({
            id: `doc-${d._id.toString()}`,
            sourceType: 'user_document',
            title: String(d.title ?? 'Uploaded Lab Report'),
            snippet: `${String(d.summary ?? '')} ${resultText}`.trim().slice(0, 320),
            citation: 'Your Health Document',
            score: score + 0.3,
          });
        }
      }
    }

    // 4. User's own recipes
    const recipes = await this.connection
      .collection('recipes')
      .find({ userId: oid })
      .limit(20)
      .toArray();
    for (const r of recipes) {
      const text = `${r.title ?? ''} ${(r.ingredients ?? []).join(' ')} ${r.instructions ?? ''}`;
      const score = scoreOverlap(queryTokens, text);
      if (score > 0) {
        candidates.push({
          id: `rec-${r._id.toString()}`,
          sourceType: 'user_recipe',
          title: String(r.title ?? 'Saved Recipe'),
          snippet: text.slice(0, 260),
          citation: 'Your Saved Recipes',
          score,
        });
      }
    }

    return candidates
      .sort((a, b) => b.score - a.score)
      .slice(0, input.limit ?? 5);
  }
}

@ApiTags('AI Memory & RAG Knowledge')
@ApiBearerAuth()
@Controller('api/v1')
export class AiMemoryController {
  constructor(
    private readonly memory: AiMemoryService,
    private readonly rag: RagRetrievalService,
  ) {}

  @Get('ai-memory')
  @ApiOperation({ summary: 'List permission-controlled AI memory items' })
  list(@CurrentUser() user: AuthenticatedUser, @Query('includeExpired') includeExpired?: string) {
    return this.memory.list(user.id, includeExpired === 'true');
  }

  @Post('ai-memory')
  @ApiOperation({ summary: 'Save a user-approved preference or context memory item' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createMemoryItemSchema)) body: CreateMemoryItemInput,
  ) {
    return this.memory.create(user.id, body);
  }

  @Patch('ai-memory/:id')
  @ApiOperation({ summary: 'Correct or update expiry on an AI memory item' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateMemoryItemSchema)) body: UpdateMemoryItemInput,
  ) {
    return this.memory.update(user.id, id, body);
  }

  @Delete('ai-memory/:id')
  @ApiOperation({ summary: 'Delete a single AI memory item' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.memory.remove(user.id, id);
  }

  @Delete('ai-memory')
  @ApiOperation({ summary: 'Clear all AI memory items for current user' })
  clearAll(@CurrentUser() user: AuthenticatedUser) {
    return this.memory.clearAll(user.id);
  }

  @Post('rag/search')
  @ApiOperation({ summary: 'Search trusted health guidelines and user-scoped documents/memory with citations' })
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ragSearchSchema)) body: RagSearchInput,
  ) {
    return this.rag.search(user.id, body);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserAiContextItem.name, schema: UserAiContextItemSchema },
    ]),
  ],
  controllers: [AiMemoryController],
  providers: [AiMemoryService, RagRetrievalService],
  exports: [AiMemoryService, RagRetrievalService, MongooseModule],
})
export class AiMemoryModule {}
