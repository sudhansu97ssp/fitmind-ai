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
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  analyzeRestaurantMealSchema,
  type AnalyzeRestaurantMealInput,
  type MealType,
  type RestaurantMealDto,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { User, UserDocument } from '../users/schemas/user.schema';

const RESTAURANT_DISCLAIMER =
  'Restaurant meals vary widely in oil, ghee, cream, and portion sizes. Values are AI-estimated approximations — never exact calories.';

@Schema({ collection: 'restaurant_meals', timestamps: { createdAt: true, updatedAt: false } })
export class RestaurantMeal {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ default: '' }) restaurantName: string;
  @Prop({ required: true }) dishName: string;
  @Prop({ required: true }) estimatedCalories: number;
  @Prop({ required: true }) proteinG: number;
  @Prop({ required: true }) carbsG: number;
  @Prop({ required: true }) fatG: number;
  @Prop({ default: 0 }) fiberG: number;
  @Prop({ type: [String], default: [] }) likelyIngredients: string[];
  @Prop({ default: '1 restaurant portion' }) portionEstimate: string;
  @Prop({ type: [String], default: [] }) healthierAlternatives: string[];
  @Prop({ default: true }) saved: boolean;
  @Prop({ type: String, default: undefined }) loggedFoodId?: string;
  createdAt: Date;
}
export type RestaurantMealDocument = HydratedDocument<RestaurantMeal>;
export const RestaurantMealSchema = SchemaFactory.createForClass(RestaurantMeal);

const restaurantAiSchema = z.object({
  estimatedCalories: z.number().min(20).max(4000),
  proteinG: z.number().min(0).max(250),
  carbsG: z.number().min(0).max(450),
  fatG: z.number().min(0).max(250),
  fiberG: z.number().min(0).max(80).default(0),
  likelyIngredients: z.array(z.string()).min(1).max(15),
  portionEstimate: z.string().min(2).max(80),
  healthierAlternatives: z.array(z.string()).max(4).default([]),
});

function toDto(d: RestaurantMealDocument): RestaurantMealDto {
  return {
    id: d._id.toString(),
    restaurantName: d.restaurantName,
    dishName: d.dishName,
    estimatedCalories: d.estimatedCalories,
    proteinG: d.proteinG,
    carbsG: d.carbsG,
    fatG: d.fatG,
    fiberG: d.fiberG,
    likelyIngredients: d.likelyIngredients,
    portionEstimate: d.portionEstimate,
    healthierAlternatives: d.healthierAlternatives,
    disclaimer: RESTAURANT_DISCLAIMER,
    saved: d.saved,
    loggedFoodId: d.loggedFoodId,
    createdAt: d.createdAt.toISOString(),
  };
}

@Injectable()
export class RestaurantService {
  constructor(
    @InjectModel(RestaurantMeal.name) private readonly model: Model<RestaurantMealDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly foodService: FoodService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async list(userId: string): Promise<RestaurantMealDto[]> {
    const docs = await this.model.find({ userId: new Types.ObjectId(userId) }).sort({ createdAt: -1 }).limit(30);
    return docs.map(toDto);
  }

  async analyze(userId: string, input: AnalyzeRestaurantMealInput): Promise<RestaurantMealDto> {
    const oid = new Types.ObjectId(userId);
    const user = await this.userModel.findById(oid).select('consents').lean();
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to estimate restaurant meals.',
      });
    }

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'restaurant_meal_estimate',
      promptVersion: 'restaurant.v1',
      systemInstruction:
        'Estimate nutrition for restaurant dishes (including Indian biryani, dosa, idli, curries, thalis, paneer, snacks, beverages). Be conservative about hidden restaurant oils/cream and provide healthier swaps. Return strict JSON only.',
      userPrompt: JSON.stringify(input),
      schema: restaurantAiSchema,
      tier: 'fast',
      temperature: 0.25,
    });

    const doc = await this.model.create({
      userId: oid,
      restaurantName: input.restaurantName ?? '',
      dishName: input.dishName,
      estimatedCalories: aiRes.data.estimatedCalories,
      proteinG: aiRes.data.proteinG,
      carbsG: aiRes.data.carbsG,
      fatG: aiRes.data.fatG,
      fiberG: aiRes.data.fiberG ?? 0,
      likelyIngredients: aiRes.data.likelyIngredients,
      portionEstimate: aiRes.data.portionEstimate,
      healthierAlternatives: aiRes.data.healthierAlternatives ?? [],
      saved: true,
    });

    return toDto(doc);
  }

  async logToFoodTracker(userId: string, id: string, mealType: MealType = 'lunch') {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Restaurant meal not found');
    const doc = await this.model.findOne({ _id: id, userId: new Types.ObjectId(userId) });
    if (!doc) throw new NotFoundException('Restaurant meal not found');

    const log = await this.foodService.createLog(userId, {
      name: doc.restaurantName ? `${doc.dishName} (${doc.restaurantName})` : doc.dishName,
      mealType,
      servings: 1,
      servingLabel: doc.portionEstimate,
      calories: doc.estimatedCalories,
      proteinG: doc.proteinG,
      carbsG: doc.carbsG,
      fatG: doc.fatG,
      fiberG: doc.fiberG,
      nutritionSource: 'ai_estimated',
      source: 'ai_estimated',
      note: 'Confirmed from Restaurant Meal Assistant',
    });

    doc.loggedFoodId = log.id;
    await doc.save();
    return { restaurantMeal: toDto(doc), foodLog: log };
  }

  async remove(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Restaurant meal not found');
    await this.model.deleteOne({ _id: id, userId: new Types.ObjectId(userId) });
    return { deleted: true };
  }
}

@ApiTags('Restaurant Meal Assistant')
@ApiBearerAuth()
@Controller('api/v1/restaurant-meals')
export class RestaurantController {
  constructor(private readonly service: RestaurantService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.list(user.id);
  }

  @Post('analyze')
  analyze(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(analyzeRestaurantMealSchema)) body: AnalyzeRestaurantMealInput,
  ) {
    return this.service.analyze(user.id, body);
  }

  @Post(':id/log')
  log(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('mealType') mealType?: MealType,
  ) {
    return this.service.logToFoodTracker(user.id, id, mealType ?? 'lunch');
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.remove(user.id, id);
  }
}

@Module({
  imports: [
    FoodModule,
    MongooseModule.forFeature([{ name: RestaurantMeal.name, schema: RestaurantMealSchema }]),
  ],
  controllers: [RestaurantController],
  providers: [RestaurantService],
  exports: [RestaurantService, MongooseModule],
})
export class RestaurantModule {}
