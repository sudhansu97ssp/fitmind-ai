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
  Patch,
  Post,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  adjustPantryQtySchema,
  createPantryItemSchema,
  type AdjustPantryQtyInput,
  type CreatePantryItemInput,
  type PantryItemDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { User, UserDocument } from '../users/schemas/user.schema';

@Schema({ collection: 'pantry_items', timestamps: true })
export class PantryItem {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ required: true, min: 0 }) quantity: number;
  @Prop({ default: 'g' }) unit: string;
  @Prop({ default: 'Staples' }) category: string;
  @Prop({ default: 1 }) lowStockThreshold: number;
  @Prop({ type: String, default: undefined }) purchaseDate?: string;
  @Prop({ type: String, default: undefined }) expiryDate?: string;
  updatedAt: Date;
}
export type PantryItemDocument = HydratedDocument<PantryItem>;
export const PantryItemSchema = SchemaFactory.createForClass(PantryItem);
PantryItemSchema.index({ userId: 1, expiryDate: 1 });

@Schema({ collection: 'pantry_transactions', timestamps: { createdAt: true, updatedAt: false } })
export class PantryTransaction {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'PantryItem', required: true })
  pantryItemId: Types.ObjectId;
  @Prop({ required: true }) delta: number;
  @Prop({ type: String, required: true }) reason: string;
  @Prop({ type: String, default: '' }) note: string;
  createdAt: Date;
}
export type PantryTransactionDocument = HydratedDocument<PantryTransaction>;
export const PantryTransactionSchema = SchemaFactory.createForClass(PantryTransaction);

function toDto(d: PantryItemDocument): PantryItemDto {
  const today = new Date().toISOString().slice(0, 10);
  const soonCutoff = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  return {
    id: d._id.toString(),
    name: d.name,
    quantity: d.quantity,
    unit: d.unit,
    category: d.category,
    lowStockThreshold: d.lowStockThreshold,
    purchaseDate: d.purchaseDate,
    expiryDate: d.expiryDate,
    isLowStock: d.quantity <= d.lowStockThreshold,
    isExpired: Boolean(d.expiryDate && d.expiryDate < today),
    isExpiringSoon: Boolean(d.expiryDate && d.expiryDate >= today && d.expiryDate <= soonCutoff),
    updatedAt: d.updatedAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class PantryService {
  constructor(
    @InjectModel(PantryItem.name) private readonly itemModel: Model<PantryItemDocument>,
    @InjectModel(PantryTransaction.name) private readonly txModel: Model<PantryTransactionDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async list(userId: string): Promise<PantryItemDto[]> {
    const docs = await this.itemModel.find({ userId: new Types.ObjectId(userId) }).sort({ expiryDate: 1, name: 1 });
    return docs.map(toDto);
  }

  async addItem(userId: string, input: CreatePantryItemInput): Promise<PantryItemDto> {
    const oid = new Types.ObjectId(userId);
    const doc = await this.itemModel.create({ userId: oid, ...input });
    await this.txModel.create({
      userId: oid,
      pantryItemId: doc._id,
      delta: input.quantity,
      reason: 'purchase',
      note: 'Initial pantry entry',
    });
    return toDto(doc);
  }

  async adjustQuantity(userId: string, id: string, input: AdjustPantryQtyInput): Promise<PantryItemDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Pantry item not found');
    const oid = new Types.ObjectId(userId);
    const doc = await this.itemModel.findOne({ _id: id, userId: oid });
    if (!doc) throw new NotFoundException('Pantry item not found');
    const nextQty = Math.max(0, Math.round((doc.quantity + input.delta) * 100) / 100);
    doc.quantity = nextQty;
    await doc.save();
    await this.txModel.create({
      userId: oid,
      pantryItemId: doc._id,
      delta: input.delta,
      reason: input.reason,
      note: input.note ?? '',
    });
    return toDto(doc);
  }

  async deleteItem(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Pantry item not found');
    const oid = new Types.ObjectId(userId);
    const res = await this.itemModel.deleteOne({ _id: id, userId: oid });
    if (res.deletedCount === 0) throw new NotFoundException('Pantry item not found');
    await this.txModel.deleteMany({ pantryItemId: new Types.ObjectId(id), userId: oid });
    return { deleted: true };
  }

  async syncLowStockToGrocery(userId: string) {
    const oid = new Types.ObjectId(userId);
    const items = await this.list(userId);
    const lowStock = items.filter((i) => i.isLowStock);
    if (lowStock.length === 0) return { added: 0 };
    await this.connection.collection('grocery_items').insertMany(
      lowStock.map((i) => ({
        userId: oid,
        item: i.name,
        quantity: `Restock (${i.quantity} ${i.unit} left)`,
        category: i.category,
        checked: false,
        inInventory: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
    return { added: lowStock.length };
  }

  async suggestMeals(userId: string) {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to generate pantry meal ideas.',
      });
    }
    const items = await this.list(userId);
    if (items.length === 0) {
      throw new BadRequestException('Add ingredients to your Smart Pantry first.');
    }
    const res = await this.aiProvider.generateStructured({
      userId,
      feature: 'pantry_meal_suggest',
      promptVersion: 'pantry-meals.v1',
      systemInstruction:
        'Suggest practical Indian/Odisha home-cooked meals prioritizing expiring ingredients first. Return strict JSON { "suggestions": [{ "title": string, "usesIngredients": string[], "prepNote": string, "substitutions": string[] }] }.',
      userPrompt: JSON.stringify(
        items.map((i) => ({ name: i.name, qty: `${i.quantity} ${i.unit}`, expiringSoon: i.isExpiringSoon })),
      ),
      schema: z.object({
        suggestions: z
          .array(
            z.object({
              title: z.string().min(2).max(120),
              usesIngredients: z.array(z.string()).min(1),
              prepNote: z.string().min(5).max(400),
              substitutions: z.array(z.string()).default([]),
            }),
          )
          .min(1)
          .max(5),
      }),
      tier: 'fast',
      temperature: 0.4,
    });
    return res.data;
  }
}

@ApiTags('Smart Pantry')
@ApiBearerAuth()
@Controller('api/v1/pantry')
export class PantryController {
  constructor(private readonly service: PantryService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post()
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPantryItemSchema)) body: CreatePantryItemInput,
  ) {
    return this.service.addItem(user.id, body);
  }

  @Patch(':id/adjust')
  adjust(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adjustPantryQtySchema)) body: AdjustPantryQtyInput,
  ) {
    return this.service.adjustQuantity(user.id, id, body);
  }

  @Post('sync-grocery')
  syncGrocery(@CurrentUser() user: AuthenticatedUser) {
    return this.service.syncLowStockToGrocery(user.id);
  }

  @Post('suggest-meals')
  suggestMeals(@CurrentUser() user: AuthenticatedUser) {
    return this.service.suggestMeals(user.id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteItem(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PantryItem.name, schema: PantryItemSchema },
      { name: PantryTransaction.name, schema: PantryTransactionSchema },
    ]),
  ],
  controllers: [PantryController],
  providers: [PantryService],
  exports: [PantryService, MongooseModule],
})
export class PantryModule {}
