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
  Query,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { HydratedDocument, Model, SchemaTypes, Types } from 'mongoose';
import {
  generateMealPlanSchema,
  mealPlanAiResponseSchema,
  mealPlanItemAiSchema,
  regenerateMealSchema,
  type BudgetLevel,
  type GenerateMealPlanInput,
  type MealPlanDto,
  type PlannedMealDto,
  type PlannedVsActualDto,
  type RegenerateMealInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AI_PROVIDER, type AiProvider } from '../../providers/ai/ai.module';
import { FoodModule, FoodService } from '../food/food.module';
import { HealthModule } from '../health';
import { HealthCalculationService } from '../health/health-calculation.service';
import {
  HealthProfile,
  HealthProfileDocument,
} from '../health/schemas/health-profile.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

const DIET_PROMPT_VERSION = 'diet-plan.v1';
const MEAL_REGEN_PROMPT_VERSION = 'meal-regen.v1';
const NUTRITION_DISCLAIMER =
  'Meal nutrition values are AI-estimated approximations based on typical home-cooked recipes. Verify critical values against trusted databases (IFCT/USDA) or nutrition labels.';

@Schema({ collection: 'meal_plans', timestamps: true })
export class MealPlan {
  _id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  summary: string;

  @Prop({ type: String, enum: ['daily', 'weekly'], required: true })
  type: 'daily' | 'weekly';

  @Prop({ default: 1 })
  durationDays: number;

  @Prop({ default: '1 Day Plan' })
  planHorizonLabel: string;

  @Prop({ required: true })
  targetCalories: number;

  @Prop({ required: true })
  dietaryPreference: string;

  @Prop({ type: [String], default: [] })
  cuisines: string[];

  @Prop({ type: String, enum: ['low', 'moderate', 'flexible'], default: 'moderate' })
  budgetLevel: BudgetLevel;

  @Prop({ default: true })
  highProteinFocus: boolean;

  @Prop({ type: SchemaTypes.Mixed, required: true })
  days: MealPlanDto['days'];

  @Prop({ type: SchemaTypes.Mixed, default: [] })
  groceryList: MealPlanDto['groceryList'];

  @Prop({ required: true })
  modelVersion: string;

  @Prop({ required: true })
  promptVersion: string;

  @Prop({ type: String, enum: ['active', 'saved', 'archived'], default: 'active' })
  status: 'active' | 'saved' | 'archived';

  @Prop({ default: 1 })
  schemaVersion: number;

  createdAt: Date;
}

export type MealPlanDocument = HydratedDocument<MealPlan>;
export const MealPlanSchema = SchemaFactory.createForClass(MealPlan);
MealPlanSchema.index({ userId: 1, createdAt: -1 });

function enrichDays(
  rawDays: Array<{
    dayNumber: number;
    dayLabel: string;
    meals: Array<
      Omit<
        PlannedMealDto,
        'id' | 'servingsMultiplier' | 'nutritionSource' | 'isEstimate' | 'fiberG' | 'alternatives'
      > & { fiberG?: number; alternatives?: string[] }
    >;
  }>,
): MealPlanDto['days'] {
  return rawDays.map((day) => {
    const meals: PlannedMealDto[] = day.meals.map((m) => ({
      ...m,
      fiberG: m.fiberG ?? 0,
      alternatives: m.alternatives ?? [],
      id: randomUUID(),
      servingsMultiplier: 1,
      nutritionSource: 'ai_estimated',
      isEstimate: true,
    }));
    const totalCalories = Math.round(
      meals.reduce((s, m) => s + m.estimatedCalories * m.servingsMultiplier, 0),
    );
    const totalProteinG = Math.round(
      meals.reduce((s, m) => s + m.proteinG * m.servingsMultiplier, 0) * 10,
    ) / 10;
    return { ...day, totalCalories, totalProteinG, meals };
  });
}

function horizonLabel(days: number): string {
  if (days === 1) return '1 Day';
  if (days === 7) return '7 Days (1 Week)';
  if (days === 15) return '15 Days (2 Weeks)';
  if (days === 30) return '30 Days (1 Month)';
  if (days === 60) return '60 Days (2 Months)';
  if (days === 90) return '90 Days (3 Months)';
  return `${days} Days`;
}

function expandDaysToDuration(
  templateDays: MealPlanDto['days'],
  durationDays: number,
): MealPlanDto['days'] {
  if (templateDays.length === 0) return [];
  if (durationDays <= templateDays.length) {
    return templateDays.slice(0, durationDays);
  }
  const expanded: MealPlanDto['days'] = [];
  for (let d = 1; d <= durationDays; d += 1) {
    const weekNum = Math.ceil(d / 7);
    const cycleOffset = (weekNum - 1) * 2; // shift day order gently across weeks for variety
    const sourceDay = templateDays[(d - 1 + cycleOffset) % templateDays.length];
    expanded.push({
      dayNumber: d,
      dayLabel: `Week ${weekNum} · Day ${d}`,
      totalCalories: sourceDay.totalCalories,
      totalProteinG: sourceDay.totalProteinG,
      meals: sourceDay.meals.map((m) => ({
        ...m,
        id: randomUUID(),
      })),
    });
  }
  return expanded;
}

function toDto(doc: MealPlanDocument): MealPlanDto {
  const daysCount = doc.durationDays ?? doc.days?.length ?? (doc.type === 'weekly' ? 7 : 1);
  return {
    id: doc._id.toString(),
    title: doc.title,
    summary: doc.summary,
    type: doc.type,
    durationDays: daysCount,
    planHorizonLabel: doc.planHorizonLabel ?? horizonLabel(daysCount),
    targetCalories: doc.targetCalories,
    dietaryPreference: doc.dietaryPreference,
    cuisines: doc.cuisines,
    budgetLevel: doc.budgetLevel,
    highProteinFocus: doc.highProteinFocus,
    days: doc.days,
    groceryList: doc.groceryList,
    modelVersion: doc.modelVersion,
    promptVersion: doc.promptVersion,
    nutritionDisclaimer: NUTRITION_DISCLAIMER,
    status: doc.status,
    createdAt: doc.createdAt?.toISOString() ?? new Date().toISOString(),
  };
}

@Injectable()
export class DietService {
  constructor(
    @InjectModel(MealPlan.name) private readonly planModel: Model<MealPlanDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly calcService: HealthCalculationService,
    private readonly foodService: FoodService,
    @Inject(AI_PROVIDER) private readonly aiProvider: AiProvider,
  ) {}

  async getAiStatus() {
    return {
      configured: this.aiProvider.isConfigured(),
      provider: 'google-gemini',
    };
  }

  async listPlans(userId: string): Promise<MealPlanDto[]> {
    const docs = await this.planModel
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(20);
    return docs.map(toDto);
  }

  async generatePlan(
    userId: string,
    input: GenerateMealPlanInput,
  ): Promise<MealPlanDto> {
    const oid = new Types.ObjectId(userId);
    const [user, profile] = await Promise.all([
      this.userModel.findById(oid).select('consents').lean(),
      this.profileModel.findOne({ userId: oid }).lean(),
    ]);

    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message:
          'Enable AI processing consent in Settings → AI & Privacy Consents to generate personalized meal plans.',
      });
    }

    if (!profile) {
      throw new BadRequestException({
        code: 'PROFILE_REQUIRED',
        message: 'Please complete your Health Profile onboarding before generating a diet plan.',
      });
    }

    const calc = this.calcService.calculate({
      dateOfBirth: profile.dateOfBirth,
      biologicalSex: profile.biologicalSex,
      heightCm: profile.heightCm,
      currentWeightKg: profile.currentWeightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel,
      goals: profile.goals,
      pregnancyOrNursing: profile.pregnancyOrNursing,
      healthConsiderations: profile.healthConsiderations,
      targetCaloriesOverride: input.targetCaloriesOverride,
    });

    const dietPref = input.dietaryPreference ?? profile.dietaryPreference;
    const cuisines =
      input.cuisines?.length ? input.cuisines : profile.preferredCuisines;
    const durationDays = input.durationDays ?? (input.type === 'weekly' ? 7 : 1);
    const resolvedType: 'daily' | 'weekly' = durationDays === 1 ? 'daily' : 'weekly';
    const aiDayCount = durationDays === 1 ? 1 : 7; // generate a rich 7-day master cycle and rotate cleanly for 15/30/60/90d
    const label = horizonLabel(durationDays);

    const systemInstruction = `You are FitMind AI's nutrition planner.
Rules:
1. Return strictly valid JSON only matching the requested schema.
2. NEVER provide medical diagnosis, prescribe treatments, or suggest extreme deficits (<${calc.inputs.biologicalSex === 'male' ? 1500 : 1200} kcal).
3. Strictly respect dietaryPreference and AVOID all foodAllergies.
4. Emphasize practical, home-cooked regional Indian foods (especially Odisha cuisine like Dalma, Pakhala, Santula, Saga Bhaja, Chhatua/Sattu, Machha Besara when requested).
5. All macro/calorie numbers are practical home-cooked estimates, not clinical lab claims.`;

    const userPrompt = `Create a ${aiDayCount}-day master meal cycle for a ${label} personalized plan in strict JSON.
User context (anonymized):
- Goal: ${calc.inputs.primaryGoal}
- Target calories/day: ${calc.calories.targetKcal} kcal
- Macro targets: Protein ${calc.macros.proteinG}g, Carbs ${calc.macros.carbsG}g, Fat ${calc.macros.fatG}g, Fibre ${calc.macros.fiberG}g
- Dietary preference: ${dietPref}
- Preferred cuisines: ${cuisines.join(', ')}
- Allergies (MUST AVOID): ${profile.foodAllergies.length ? profile.foodAllergies.join(', ') : 'none'}
- Health considerations: ${profile.healthConsiderations.length ? profile.healthConsiderations.join(', ') : 'none'}
- Budget: ${input.budgetLevel}
- High-protein focus: ${input.highProteinFocus ? 'yes' : 'balanced'}
- Available ingredients to prefer (untrusted user list): ${JSON.stringify(input.availableIngredients)}

Return JSON with exact keys:
{
  "title": string,
  "summary": string,
  "days": [
    {
      "dayNumber": 1..${aiDayCount},
      "dayLabel": string (e.g. "Day 1"),
      "meals": [
        {
          "mealType": "breakfast" | "lunch" | "dinner" | "snack",
          "name": string,
          "servingSize": string,
          "ingredients": string[],
          "estimatedCalories": number,
          "proteinG": number,
          "carbsG": number,
          "fatG": number,
          "fiberG": number,
          "preparationInstructions": string,
          "alternatives": string[]
        }
      ]
    }
  ],
  "groceryList": [{ "item": string, "quantity": string, "category": string }]
}`;

    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'diet_plan_generate',
      promptVersion: DIET_PROMPT_VERSION,
      systemInstruction,
      userPrompt,
      schema: mealPlanAiResponseSchema,
      tier: resolvedType === 'weekly' ? 'pro' : 'fast',
      temperature: 0.4,
    });

    await this.planModel.updateMany(
      { userId: oid, status: 'active' },
      { $set: { status: 'saved' } },
    );

    const enrichedTemplate = enrichDays(aiRes.data.days);
    const expandedDays = expandDaysToDuration(enrichedTemplate, durationDays);

    const doc = await this.planModel.create({
      userId: oid,
      title: durationDays > 7 ? `${aiRes.data.title} (${label})` : aiRes.data.title,
      summary:
        durationDays > 7
          ? `${aiRes.data.summary} Scheduled across ${durationDays} days by rotating your personalized 7-day cycle for sustainable variety and easy weekly grocery prep.`
          : aiRes.data.summary,
      type: resolvedType,
      durationDays,
      planHorizonLabel: label,
      targetCalories: calc.calories.targetKcal,
      dietaryPreference: dietPref,
      cuisines,
      budgetLevel: input.budgetLevel,
      highProteinFocus: input.highProteinFocus,
      days: expandedDays,
      groceryList: aiRes.data.groceryList,
      modelVersion: aiRes.model,
      promptVersion: aiRes.promptVersion,
      status: 'active',
      schemaVersion: 2,
    });

    return toDto(doc);
  }

  async regenerateMeal(
    userId: string,
    planId: string,
    input: RegenerateMealInput,
  ): Promise<MealPlanDto> {
    if (!Types.ObjectId.isValid(planId)) throw new NotFoundException('Meal plan not found');
    const oid = new Types.ObjectId(userId);
    const [plan, profile, user] = await Promise.all([
      this.planModel.findOne({ _id: planId, userId: oid }),
      this.profileModel.findOne({ userId: oid }).lean(),
      this.userModel.findById(oid).select('consents').lean(),
    ]);
    if (!plan) throw new NotFoundException('Meal plan not found');
    if (!user?.consents?.aiProcessing) {
      throw new ForbiddenException({
        code: 'AI_CONSENT_REQUIRED',
        message: 'Enable AI processing consent in Settings to regenerate meals.',
      });
    }

    const dayIdx = plan.days.findIndex((d) => d.dayNumber === input.dayNumber);
    if (dayIdx === -1 || !plan.days[dayIdx].meals[input.mealIndex]) {
      throw new NotFoundException('Meal slot not found in plan');
    }

    const oldMeal = plan.days[dayIdx].meals[input.mealIndex];
    const aiRes = await this.aiProvider.generateStructured({
      userId,
      feature: 'diet_meal_regenerate',
      promptVersion: MEAL_REGEN_PROMPT_VERSION,
      systemInstruction:
        'Return strictly valid JSON matching the single meal schema. Avoid allergies and do not invent clinical claims.',
      userPrompt: `Replace this ${oldMeal.mealType} ("${oldMeal.name}", ~${oldMeal.estimatedCalories} kcal, ~${oldMeal.proteinG}g protein) with a fresh alternative.
Diet: ${plan.dietaryPreference}. Cuisines: ${plan.cuisines.join(', ')}. Budget: ${plan.budgetLevel}.
Allergies to avoid: ${profile?.foodAllergies?.join(', ') || 'none'}.
User preference note (untrusted): ${JSON.stringify(input.preferenceNote ?? '')}.
Return JSON keys: mealType, name, servingSize, ingredients, estimatedCalories, proteinG, carbsG, fatG, fiberG, preparationInstructions, alternatives.`,
      schema: mealPlanItemAiSchema,
      tier: 'fast',
      temperature: 0.6,
    });

    const nextDays = plan.days.map((d, di) => {
      if (di !== dayIdx) return d;
      const nextMeals: PlannedMealDto[] = d.meals.map((m, mi) =>
        mi === input.mealIndex
          ? {
              ...aiRes.data,
              fiberG: aiRes.data.fiberG ?? 0,
              alternatives: aiRes.data.alternatives ?? [],
              id: randomUUID(),
              servingsMultiplier: 1,
              nutritionSource: 'ai_estimated' as const,
              isEstimate: true,
            }
          : m,
      );
      return {
        ...d,
        meals: nextMeals,
        totalCalories: Math.round(
          nextMeals.reduce((s, m) => s + m.estimatedCalories * m.servingsMultiplier, 0),
        ),
        totalProteinG:
          Math.round(
            nextMeals.reduce((s, m) => s + m.proteinG * m.servingsMultiplier, 0) * 10,
          ) / 10,
      };
    });

    plan.days = nextDays;
    plan.markModified('days');
    await plan.save();
    return toDto(plan);
  }

  async deletePlan(userId: string, planId: string) {
    if (!Types.ObjectId.isValid(planId)) throw new NotFoundException('Meal plan not found');
    const res = await this.planModel.deleteOne({
      _id: planId,
      userId: new Types.ObjectId(userId),
    });
    if (res.deletedCount === 0) throw new NotFoundException('Meal plan not found');
    return { deleted: true };
  }

  async getPlannedVsActual(
    userId: string,
    dateParam?: string,
  ): Promise<PlannedVsActualDto> {
    const [daily, activePlan] = await Promise.all([
      this.foodService.getDailyLogs(userId, dateParam),
      this.planModel
        .findOne({ userId: new Types.ObjectId(userId), status: 'active' })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const refDay = activePlan?.days?.[0];
    const plannedCalories = refDay?.totalCalories ?? 0;
    const plannedProteinG = refDay?.totalProteinG ?? 0;

    return {
      dateLocal: daily.dateLocal,
      plannedCalories,
      actualCalories: daily.totals.calories,
      plannedProteinG,
      actualProteinG: daily.totals.proteinG,
      calorieDiff: daily.totals.calories - plannedCalories,
      proteinDiffG: Math.round((daily.totals.proteinG - plannedProteinG) * 10) / 10,
    };
  }
}

@ApiTags('AI Diet Planner')
@ApiBearerAuth()
@Controller('api/v1/diet')
export class DietController {
  constructor(private readonly dietService: DietService) {}

  @Get('ai-status')
  @ApiOperation({ summary: 'Check Gemini AI configuration status honestly' })
  aiStatus() {
    return this.dietService.getAiStatus();
  }

  @Get('plans')
  @ApiOperation({ summary: 'List saved & active meal plans' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.dietService.listPlans(user.id);
  }

  @Post('plans/generate')
  @ApiOperation({ summary: 'Generate a personalized daily/weekly diet plan using Gemini AI' })
  generate(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(generateMealPlanSchema)) body: GenerateMealPlanInput,
  ) {
    return this.dietService.generatePlan(user.id, body);
  }

  @Post('plans/:id/regenerate-meal')
  @ApiOperation({ summary: 'Regenerate a single meal inside a saved plan' })
  regenMeal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') planId: string,
    @Body(new ZodValidationPipe(regenerateMealSchema)) body: RegenerateMealInput,
  ) {
    return this.dietService.regenerateMeal(user.id, planId, body);
  }

  @Get('compare')
  @ApiOperation({ summary: 'Compare planned vs actual daily nutrition' })
  compare(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.dietService.getPlannedVsActual(user.id, date);
  }

  @Delete('plans/:id')
  @ApiOperation({ summary: 'Delete a meal plan owned by current user' })
  deletePlan(@CurrentUser() user: AuthenticatedUser, @Param('id') planId: string) {
    return this.dietService.deletePlan(user.id, planId);
  }
}

@Module({
  imports: [
    HealthModule,
    FoodModule,
    MongooseModule.forFeature([{ name: MealPlan.name, schema: MealPlanSchema }]),
  ],
  controllers: [DietController],
  providers: [DietService],
  exports: [DietService, MongooseModule],
})
export class DietModule {}
