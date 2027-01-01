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
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { type Connection, HydratedDocument, Model, Types } from 'mongoose';
import {
  createGroceryItemSchema,
  createRecipeSchema,
  type CreateGroceryItemInput,
  type CreateRecipeInput,
  type GroceryItemDto,
  type RecipeDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

@Schema({ collection: 'grocery_items', timestamps: true })
export class GroceryItem {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) item: string;
  @Prop({ default: '1' }) quantity: string;
  @Prop({ default: 'General' }) category: string;
  @Prop({ type: Number, default: undefined }) estimatedCostInr?: number;
  @Prop({ default: false }) inInventory: boolean;
  @Prop({ default: false }) checked: boolean;
  createdAt: Date;
}
export type GroceryItemDocument = HydratedDocument<GroceryItem>;
export const GroceryItemSchema = SchemaFactory.createForClass(GroceryItem);

@Schema({ collection: 'recipes', timestamps: true })
export class Recipe {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: 'Odisha' }) cuisine: string;
  @Prop({ type: [String], default: [] }) ingredients: string[];
  @Prop({ required: true }) instructions: string;
  @Prop({ default: 0 }) caloriesPerServing: number;
  @Prop({ default: 0 }) proteinGPerServing: number;
  @Prop({ default: false }) isFavorite: boolean;
  createdAt: Date;
}
export type RecipeDocument = HydratedDocument<Recipe>;
export const RecipeSchema = SchemaFactory.createForClass(Recipe);

@Injectable()
export class GroceryService {
  constructor(
    @InjectModel(GroceryItem.name) private readonly groceryModel: Model<GroceryItemDocument>,
    @InjectModel(Recipe.name) private readonly recipeModel: Model<RecipeDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async listGrocery(userId: string): Promise<GroceryItemDto[]> {
    const docs = await this.groceryModel.find({ userId: new Types.ObjectId(userId) }).sort({ checked: 1, createdAt: -1 });
    return docs.map((d) => ({
      id: d._id.toString(),
      item: d.item,
      quantity: d.quantity,
      category: d.category,
      estimatedCostInr: d.estimatedCostInr,
      inInventory: d.inInventory,
      checked: d.checked,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async addGrocery(userId: string, input: CreateGroceryItemInput): Promise<GroceryItemDto> {
    const doc = await this.groceryModel.create({ userId: new Types.ObjectId(userId), ...input });
    return {
      id: doc._id.toString(),
      item: doc.item,
      quantity: doc.quantity,
      category: doc.category,
      estimatedCostInr: doc.estimatedCostInr,
      inInventory: doc.inInventory,
      checked: doc.checked,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async toggleGrocery(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Grocery item not found');
    const doc = await this.groceryModel.findOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (!doc) throw new NotFoundException('Grocery item not found');
    doc.checked = !doc.checked;
    await doc.save();
    return { id: doc._id.toString(), checked: doc.checked };
  }

  async importFromActiveMealPlan(userId: string) {
    const oid = new Types.ObjectId(userId);
    const plan = await this.connection
      .collection('meal_plans')
      .findOne({ userId: oid, status: 'active' }, { sort: { createdAt: -1 } });
    const list = (plan?.groceryList ?? []) as Array<{ item: string; quantity: string; category: string }>;
    if (list.length === 0) return { imported: 0 };
    await this.groceryModel.insertMany(
      list.map((g) => ({
        userId: oid,
        item: g.item,
        quantity: g.quantity || '1',
        category: g.category || 'General',
        checked: false,
        inInventory: false,
      })),
    );
    return { imported: list.length };
  }

  async deleteGrocery(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Grocery item not found');
    await this.groceryModel.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    return { deleted: true };
  }

  async listRecipes(userId: string): Promise<RecipeDto[]> {
    const docs = await this.recipeModel.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 });
    return docs.map((d) => ({
      id: d._id.toString(),
      title: d.title,
      cuisine: d.cuisine,
      ingredients: d.ingredients,
      instructions: d.instructions,
      caloriesPerServing: d.caloriesPerServing,
      proteinGPerServing: d.proteinGPerServing,
      isFavorite: d.isFavorite,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async createRecipe(userId: string, input: CreateRecipeInput): Promise<RecipeDto> {
    const doc = await this.recipeModel.create({ userId: new Types.ObjectId(userId), ...input });
    return {
      id: doc._id.toString(),
      title: doc.title,
      cuisine: doc.cuisine,
      ingredients: doc.ingredients,
      instructions: doc.instructions,
      caloriesPerServing: doc.caloriesPerServing,
      proteinGPerServing: doc.proteinGPerServing,
      isFavorite: doc.isFavorite,
      createdAt: doc.createdAt.toISOString(),
    };
  }
}

@ApiTags('Grocery & Recipes')
@ApiBearerAuth()
@Controller('api/v1/grocery')
export class GroceryController {
  constructor(private readonly service: GroceryService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listGrocery(user.id);
  }

  @Post()
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGroceryItemSchema)) body: CreateGroceryItemInput,
  ) {
    return this.service.addGrocery(user.id, body);
  }

  @Post('import-plan')
  importPlan(@CurrentUser() user: AuthenticatedUser) {
    return this.service.importFromActiveMealPlan(user.id);
  }

  @Patch(':id/toggle')
  toggle(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.toggleGrocery(user.id, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteGrocery(user.id, id);
  }

  @Get('recipes')
  listRecipes(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listRecipes(user.id);
  }

  @Post('recipes')
  createRecipe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createRecipeSchema)) body: CreateRecipeInput,
  ) {
    return this.service.createRecipe(user.id, body);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GroceryItem.name, schema: GroceryItemSchema },
      { name: Recipe.name, schema: RecipeSchema },
    ]),
  ],
  controllers: [GroceryController],
  providers: [GroceryService],
  exports: [GroceryService, MongooseModule],
})
export class GroceryModule {}
