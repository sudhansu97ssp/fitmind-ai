import { BadGatewayException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('FitMind AI M3 API (Food DB/Logs, Water, AI Diet Planner, Isolation)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  const mockAi: jest.Mocked<AiProvider> = {
    isConfigured: jest.fn(() => true),
    generateStructured: jest.fn(),
    generateStructuredFromImage: jest.fn(),
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_m3_test');
    process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-at-least-32-chars-long!!';
    process.env.COOKIE_SECRET = 'test-cookie-secret-key-at-least-32-chars-long';
    process.env.COOKIE_SECURE = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.THROTTLE_LIMIT = '1000';

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_PROVIDER)
      .useValue(mockAi)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser(process.env.COOKIE_SECRET));
    await app.init();

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice', email: 'alice-m3@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob-m3@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice',
          dateOfBirth: '1994-03-15',
          biologicalSex: 'female',
          heightCm: 165,
          currentWeightKg: 70,
          targetWeightKg: 62,
          dietaryPreference: 'vegetarian',
          foodAllergies: ['peanut'],
          activityLevel: 'moderately_active',
          preferredCuisines: ['odisha'],
          goals: ['weight_loss'],
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
        consents: { aiProcessing: false },
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('seeds IFCT/Odisha foods, supports search, custom foods, favorites & food log totals', async () => {
    const search = await request(app.getHttpServer())
      .get('/api/v1/food/items/search?q=dalma&region=odisha')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(search.body.data.length).toBeGreaterThanOrEqual(1);
    const dalma = search.body.data[0];

    // Toggle favorite
    const fav = await request(app.getHttpServer())
      .post(`/api/v1/food/favorites/${dalma.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(fav.body.data.isFavorite).toBe(true);

    // Custom food owned by Alice is not visible to Bob
    await request(app.getHttpServer())
      .post('/api/v1/food/items/custom')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Alice Secret Smoothie',
        servingSizeG: 300,
        servingLabel: '1 glass',
        calories: 250,
        proteinG: 22,
        carbsG: 24,
        fatG: 7,
      })
      .expect(201);

    const bobSearch = await request(app.getHttpServer())
      .get('/api/v1/food/items/search?q=Alice+Secret')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobSearch.body.data.length).toBe(0);

    // Log food for Alice
    const logged = await request(app.getHttpServer())
      .post('/api/v1/food/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        foodItemId: dalma.id,
        name: dalma.name,
        mealType: 'lunch',
        servings: 1.5,
        servingLabel: dalma.servingLabel,
        calories: dalma.calories,
        proteinG: dalma.proteinG,
        carbsG: dalma.carbsG,
        fatG: dalma.fatG,
        fiberG: dalma.fiberG,
        nutritionSource: 'ifct_2017',
      })
      .expect(201);

    // Bob cannot delete Alice's food log
    await request(app.getHttpServer())
      .delete(`/api/v1/food/logs/${logged.body.data.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);

    const daily = await request(app.getHttpServer())
      .get('/api/v1/food/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(daily.body.data.totals.calories).toBe(Math.round(dalma.calories * 1.5));
  });

  it('tracks water intake, configurable goal, and history', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/water/goal')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ dailyTargetMl: 3000 })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/water/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ amountMl: 500 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/water/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ amountMl: 750 })
      .expect(201);

    const summary = await request(app.getHttpServer())
      .get('/api/v1/water/summary')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(summary.body.data.dailyTargetMl).toBe(3000);
    expect(summary.body.data.consumedMl).toBe(1250);
    expect(summary.body.data.progressPct).toBe(42);
  });

  it('enforces AI consent, validates structured Gemini diet plan output, and rejects invalid AI failures', async () => {
    // Blocked when aiProcessing consent is false
    await request(app.getHttpServer())
      .post('/api/v1/diet/plans/generate')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ type: 'daily', cuisines: ['odisha'] })
      .expect(403);

    // Enable AI consent
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/consents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ aiProcessing: true })
      .expect(200);

    // Invalid AI output propagates honestly as 502 (never fake data)
    mockAi.generateStructured.mockRejectedValueOnce(
      new BadGatewayException('AI_GENERATION_FAILED'),
    );
    await request(app.getHttpServer())
      .post('/api/v1/diet/plans/generate')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ type: 'daily', cuisines: ['odisha'] })
      .expect(502);

    // Valid structured Gemini plan persists & supports compare
    mockAi.generateStructured.mockResolvedValueOnce({
      model: 'gemini-2.5-flash',
      promptVersion: 'diet-plan.v1',
      inputTokens: 320,
      outputTokens: 610,
      latencyMs: 900,
      data: {
        title: 'Odisha High-Protein Veg Plan',
        summary: 'Balanced home-cooked Odisha meals avoiding peanuts.',
        days: [
          {
            dayNumber: 1,
            dayLabel: 'Day 1',
            meals: [
              {
                mealType: 'breakfast',
                name: 'Chhatua & Curd Bowl',
                servingSize: '1 bowl',
                ingredients: ['Roasted chana sattu', 'Curd', 'Cumin'],
                estimatedCalories: 350,
                proteinG: 18,
                carbsG: 42,
                fatG: 9,
                fiberG: 7,
                preparationInstructions: 'Whisk sattu with curd and roasted jeera.',
                alternatives: ['Besan chilla'],
              },
              {
                mealType: 'lunch',
                name: 'Dalma & Steamed Rice',
                servingSize: '1 plate',
                ingredients: ['Toor dal', 'Mixed veggies', 'Rice'],
                estimatedCalories: 520,
                proteinG: 20,
                carbsG: 80,
                fatG: 12,
                fiberG: 10,
                preparationInstructions: 'Pressure cook dal and seasonal vegetables with panch phoron.',
                alternatives: ['Moong khichdi'],
              },
              {
                mealType: 'dinner',
                name: 'Paneer Bhurji & 2 Rotis',
                servingSize: '1 plate',
                ingredients: ['Low-fat paneer', 'Whole wheat flour', 'Onion', 'Tomato'],
                estimatedCalories: 560,
                proteinG: 32,
                carbsG: 50,
                fatG: 22,
                fiberG: 8,
                preparationInstructions: 'Lightly saute paneer with spices and serve with phulkas.',
                alternatives: ['Soya chunks curry & roti'],
              },
            ],
          },
        ],
        groceryList: [{ item: 'Low-fat Paneer', quantity: '200g', category: 'Dairy' }],
      },
    });

    const gen = await request(app.getHttpServer())
      .post('/api/v1/diet/plans/generate')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ type: 'daily', cuisines: ['odisha'], budgetLevel: 'moderate' })
      .expect(201);

    expect(gen.body.data.title).toBe('Odisha High-Protein Veg Plan');
    expect(gen.body.data.days[0].meals[0].nutritionSource).toBe('ai_estimated');
    expect(gen.body.data.modelVersion).toBe('gemini-2.5-flash');

    const compare = await request(app.getHttpServer())
      .get('/api/v1/diet/compare')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(compare.body.data.plannedCalories).toBe(1430);
    expect(compare.body.data.actualCalories).toBeGreaterThan(0);

    // Export v3 contains M3 collections
    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.foodLogs.length).toBe(1);
    expect(exp.body.data.waterLogs.length).toBe(2);
    expect(exp.body.data.mealPlans.length).toBe(1);
  });
});
