import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Query,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import {
  createCustomFoodSchema,
  createFoodLogSchema,
  updateFoodLogSchema,
  type CreateCustomFoodInput,
  type CreateFoodLogInput,
  type DailyNutritionTotalsDto,
  type FoodItemDto,
  type FoodLogDto,
  type MealType,
  type UpdateFoodLogInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { HealthModule } from '../health';
import {
  HealthProfile,
  HealthProfileDocument,
} from '../health/schemas/health-profile.schema';
import { SYSTEM_FOOD_SEED } from './food-seed.data';
import {
  FoodFavorite,
  FoodFavoriteDocument,
  FoodFavoriteSchema,
  FoodItem,
  FoodItemDocument,
  FoodItemSchema,
  FoodLog,
  FoodLogDocument,
  FoodLogSchema,
} from './schemas/food.schemas';

function localDate(date: Date, timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toFoodItemDto(doc: FoodItemDocument, favSet?: Set<string>): FoodItemDto {
  return {
    id: doc._id.toString(),
    name: doc.name,
    aliases: doc.aliases ?? [],
    region: doc.region,
    barcode: doc.barcode,
    servingSizeG: doc.servingSizeG,
    servingLabel: doc.servingLabel,
    calories: doc.calories,
    proteinG: doc.proteinG,
    carbsG: doc.carbsG,
    fatG: doc.fatG,
    fiberG: doc.fiberG,
    nutritionSource: doc.nutritionSource,
    isSystem: doc.isSystem,
    verified: doc.verified,
    isFavorite: favSet ? favSet.has(doc._id.toString()) : false,
  };
}

function toFoodLogDto(doc: FoodLogDocument): FoodLogDto {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    foodItemId: doc.foodItemId?.toString(),
    name: doc.name,
    mealType: doc.mealType,
    servings: doc.servings,
    servingLabel: doc.servingLabel,
    calories: doc.calories,
    proteinG: doc.proteinG,
    carbsG: doc.carbsG,
    fatG: doc.fatG,
    fiberG: doc.fiberG,
    nutritionSource: doc.nutritionSource,
    source: doc.source,
    dateLocal: doc.dateLocal,
    loggedAt: doc.loggedAt.toISOString(),
    note: doc.note ?? '',
  };
}

@Injectable()
export class FoodService implements OnModuleInit {
  constructor(
    @InjectModel(FoodItem.name) private readonly foodModel: Model<FoodItemDocument>,
    @InjectModel(FoodLog.name) private readonly logModel: Model<FoodLogDocument>,
    @InjectModel(FoodFavorite.name) private readonly favModel: Model<FoodFavoriteDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
  ) {}

  async onModuleInit() {
    // Idempotent seed of IFCT 2017 / USDA / Odisha reference catalog
    const count = await this.foodModel.countDocuments({ isSystem: true });
    if (count === 0) {
      await this.foodModel.insertMany(
        SYSTEM_FOOD_SEED.map((item) => ({
          ...item,
          isSystem: true,
          ownerUserId: null,
          verified: true,
          schemaVersion: 1,
        })),
      );
    }
  }

  async searchItems(
    userId: string,
    q?: string,
    region?: string,
  ): Promise<FoodItemDto[]> {
    const oid = new Types.ObjectId(userId);
    const filter: Record<string, unknown> = {
      $or: [{ isSystem: true }, { ownerUserId: oid }],
    };
    if (region && ['odisha', 'pan_india', 'global'].includes(region)) {
      filter.region = region;
    }
    if (q && q.trim().length > 0) {
      const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$and = [{ $or: [{ name: regex }, { aliases: regex }] }];
    }

    const [items, favs] = await Promise.all([
      this.foodModel.find(filter).sort({ region: 1, name: 1 }).limit(50),
      this.favModel.find({ userId: oid }).select('foodItemId').lean(),
    ]);
    const favSet = new Set(favs.map((f) => f.foodItemId.toString()));
    return items.map((i) => toFoodItemDto(i, favSet));
  }

  async lookupByBarcode(userId: string, code: string): Promise<FoodItemDto> {
    const item = await this.foodModel.findOne({
      barcode: code.trim(),
      $or: [{ isSystem: true }, { ownerUserId: new Types.ObjectId(userId) }],
    });
    if (!item) {
      throw new NotFoundException({
        code: 'BARCODE_NOT_FOUND',
        message: 'No food item found for that barcode yet. You can add it as a custom food.',
      });
    }
    return toFoodItemDto(item);
  }

  async createCustomItem(userId: string, input: CreateCustomFoodInput): Promise<FoodItemDto> {
    const doc = await this.foodModel.create({
      ...input,
      barcode: input.barcode?.trim() || undefined,
      aliases: [],
      nutritionSource: 'user_custom',
      isSystem: false,
      ownerUserId: new Types.ObjectId(userId),
      verified: false,
      schemaVersion: 1,
    });
    return toFoodItemDto(doc);
  }

  async toggleFavorite(userId: string, foodItemId: string) {
    if (!Types.ObjectId.isValid(foodItemId)) {
      throw new NotFoundException('Food item not found');
    }
    const oid = new Types.ObjectId(userId);
    const fid = new Types.ObjectId(foodItemId);
    const existing = await this.favModel.findOne({ userId: oid, foodItemId: fid });
    if (existing) {
      await existing.deleteOne();
      return { isFavorite: false };
    }
    await this.favModel.create({ userId: oid, foodItemId: fid });
    return { isFavorite: true };
  }

  async listFavorites(userId: string): Promise<FoodItemDto[]> {
    const oid = new Types.ObjectId(userId);
    const favs = await this.favModel.find({ userId: oid }).select('foodItemId').lean();
    if (favs.length === 0) return [];
    const ids = favs.map((f) => f.foodItemId);
    const items = await this.foodModel.find({ _id: { $in: ids } });
    const favSet = new Set(ids.map((id) => id.toString()));
    return items.map((i) => toFoodItemDto(i, favSet));
  }

  async getFrequent(userId: string) {
    const oid = new Types.ObjectId(userId);
    return this.logModel.aggregate([
      { $match: { userId: oid } },
      {
        $group: {
          _id: '$name',
          count: { $sum: 1 },
          calories: { $last: '$calories' },
          proteinG: { $last: '$proteinG' },
          carbsG: { $last: '$carbsG' },
          fatG: { $last: '$fatG' },
          fiberG: { $last: '$fiberG' },
          servingLabel: { $last: '$servingLabel' },
          nutritionSource: { $last: '$nutritionSource' },
          foodItemId: { $last: '$foodItemId' },
        },
      },
      { $sort: { count: -1 } },
      { $limit: 10 },
      {
        $project: {
          _id: 0,
          name: '$_id',
          count: 1,
          calories: 1,
          proteinG: 1,
          carbsG: 1,
          fatG: 1,
          fiberG: 1,
          servingLabel: 1,
          nutritionSource: 1,
          foodItemId: 1,
        },
      },
    ]);
  }

  async getDailyLogs(userId: string, dateParam?: string): Promise<DailyNutritionTotalsDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const tz = profile?.timezone ?? 'Asia/Kolkata';
    const dateLocal =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : localDate(new Date(), tz);

    const logs = await this.logModel.find({ userId: oid, dateLocal }).sort({ loggedAt: 1 });
    const dtos = logs.map(toFoodLogDto);

    const byMealType: Record<MealType, { calories: number; proteinG: number; count: number }> = {
      breakfast: { calories: 0, proteinG: 0, count: 0 },
      lunch: { calories: 0, proteinG: 0, count: 0 },
      dinner: { calories: 0, proteinG: 0, count: 0 },
      snack: { calories: 0, proteinG: 0, count: 0 },
    };

    const totals = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
    for (const l of dtos) {
      const mult = l.servings;
      const c = l.calories * mult;
      const p = l.proteinG * mult;
      totals.calories += c;
      totals.proteinG += p;
      totals.carbsG += l.carbsG * mult;
      totals.fatG += l.fatG * mult;
      totals.fiberG += l.fiberG * mult;
      byMealType[l.mealType].calories += c;
      byMealType[l.mealType].proteinG += p;
      byMealType[l.mealType].count += 1;
    }

    return {
      dateLocal,
      totals: {
        calories: Math.round(totals.calories),
        proteinG: round1(totals.proteinG),
        carbsG: round1(totals.carbsG),
        fatG: round1(totals.fatG),
        fiberG: round1(totals.fiberG),
      },
      byMealType: {
        breakfast: { ...byMealType.breakfast, calories: Math.round(byMealType.breakfast.calories), proteinG: round1(byMealType.breakfast.proteinG) },
        lunch: { ...byMealType.lunch, calories: Math.round(byMealType.lunch.calories), proteinG: round1(byMealType.lunch.proteinG) },
        dinner: { ...byMealType.dinner, calories: Math.round(byMealType.dinner.calories), proteinG: round1(byMealType.dinner.proteinG) },
        snack: { ...byMealType.snack, calories: Math.round(byMealType.snack.calories), proteinG: round1(byMealType.snack.proteinG) },
      },
      logs: dtos,
    };
  }

  async createLog(userId: string, input: CreateFoodLogInput): Promise<FoodLogDto> {
    const oid = new Types.ObjectId(userId);
    const profile = await this.profileModel.findOne({ userId: oid }).select('timezone').lean();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : new Date();
    const dateLocal = localDate(loggedAt, profile?.timezone ?? 'Asia/Kolkata');

    const doc = await this.logModel.create({
      userId: oid,
      foodItemId:
        input.foodItemId && Types.ObjectId.isValid(input.foodItemId)
          ? new Types.ObjectId(input.foodItemId)
          : null,
      name: input.name,
      mealType: input.mealType,
      servings: input.servings,
      servingLabel: input.servingLabel,
      calories: input.calories,
      proteinG: input.proteinG,
      carbsG: input.carbsG,
      fatG: input.fatG,
      fiberG: input.fiberG ?? 0,
      nutritionSource: input.nutritionSource,
      source: input.source,
      loggedAt,
      dateLocal,
      note: input.note ?? '',
    });

    return toFoodLogDto(doc);
  }

  async updateLog(userId: string, id: string, input: UpdateFoodLogInput): Promise<FoodLogDto> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Food log not found');
    const doc = await this.logModel.findOneAndUpdate(
      { _id: id, userId: new Types.ObjectId(userId) },
      { $set: input },
      { new: true, runValidators: true },
    );
    if (!doc) throw new NotFoundException('Food log not found');
    return toFoodLogDto(doc);
  }

  async deleteLog(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Food log not found');
    const res = await this.logModel.deleteOne({
      _id: id,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Food log not found');
    return { deleted: true };
  }
}

@ApiTags('Food & Nutrition')
@ApiBearerAuth()
@Controller('api/v1/food')
export class FoodController {
  constructor(private readonly foodService: FoodService) {}

  @Get('items/search')
  @ApiOperation({ summary: 'Search Indian/Odisha/IFCT/USDA food catalog + user custom foods' })
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('region') region?: string,
  ) {
    return this.foodService.searchItems(user.id, q, region);
  }

  @Get('items/barcode/:code')
  @ApiOperation({ summary: 'Barcode lookup (ready adapter)' })
  barcode(@CurrentUser() user: AuthenticatedUser, @Param('code') code: string) {
    return this.foodService.lookupByBarcode(user.id, code);
  }

  @Post('items/custom')
  @ApiOperation({ summary: 'Create a custom food item owned by current user' })
  createCustom(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCustomFoodSchema)) body: CreateCustomFoodInput,
  ) {
    return this.foodService.createCustomItem(user.id, body);
  }

  @Get('favorites')
  @ApiOperation({ summary: 'List favorite food items' })
  favorites(@CurrentUser() user: AuthenticatedUser) {
    return this.foodService.listFavorites(user.id);
  }

  @Post('favorites/:foodItemId')
  @ApiOperation({ summary: 'Toggle favorite status on a food item' })
  toggleFav(
    @CurrentUser() user: AuthenticatedUser,
    @Param('foodItemId') foodItemId: string,
  ) {
    return this.foodService.toggleFavorite(user.id, foodItemId);
  }

  @Get('frequent')
  @ApiOperation({ summary: 'List frequently logged foods for quick re-logging' })
  frequent(@CurrentUser() user: AuthenticatedUser) {
    return this.foodService.getFrequent(user.id);
  }

  @Get('logs')
  @ApiOperation({ summary: 'Get food logs and daily calorie/macro totals' })
  dailyLogs(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.foodService.getDailyLogs(user.id, date);
  }

  @Post('logs')
  @ApiOperation({ summary: 'Log a food entry' })
  createLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFoodLogSchema)) body: CreateFoodLogInput,
  ) {
    return this.foodService.createLog(user.id, body);
  }

  @Patch('logs/:id')
  @ApiOperation({ summary: 'Edit food log servings, meal type, or note' })
  updateLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateFoodLogSchema)) body: UpdateFoodLogInput,
  ) {
    return this.foodService.updateLog(user.id, id, body);
  }

  @Delete('logs/:id')
  @ApiOperation({ summary: 'Delete food log entry' })
  deleteLog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.foodService.deleteLog(user.id, id);
  }
}

@Module({
  imports: [
    HealthModule,
    MongooseModule.forFeature([
      { name: FoodItem.name, schema: FoodItemSchema },
      { name: FoodLog.name, schema: FoodLogSchema },
      { name: FoodFavorite.name, schema: FoodFavoriteSchema },
    ]),
  ],
  controllers: [FoodController],
  providers: [FoodService],
  exports: [FoodService, MongooseModule],
})
export class FoodModule {}
