import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('FitMind AI Extension Release 2 & 3 (Pantry, Restaurant, Recovery, Calendar, Social Challenges, Workout Form)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  const mockAiProvider: AiProvider = {
    isConfigured: () => true,
    async generateStructured(opts) {
      if (opts.feature === 'restaurant_meal_estimate') {
        return {
          data: opts.schema.parse({
            estimatedCalories: 720,
            proteinG: 26,
            carbsG: 68,
            fatG: 36,
            fiberG: 6,
            likelyIngredients: ['paneer', 'tomato gravy', 'cream', 'butter', 'wheat naan'],
            portionEstimate: '1 bowl + 2 naan',
            healthierAlternatives: ['Tandoori Roti instead of Butter Naan', 'Dal Tadka + Grilled Paneer'],
          }),
          model: 'mock-gemini',
          promptVersion: opts.promptVersion,
          inputTokens: 120,
          outputTokens: 90,
          latencyMs: 12,
        };
      }
      if (opts.feature === 'workout_form_cues') {
        return {
          data: opts.schema.parse({
            confidenceLabel: 'Moderate (text self-report only)',
            cues: ['Drive knees outward in line with toes', 'Keep mid-foot planted'],
            potentialIssues: ['Heel lift may indicate limited ankle mobility'],
            correctiveSuggestions: ['Try elevated heel goblet squats with lighter load'],
          }),
          model: 'mock-gemini',
          promptVersion: opts.promptVersion,
          inputTokens: 100,
          outputTokens: 80,
          latencyMs: 10,
        };
      }
      return {
        data: opts.schema.parse({
          suggestions: [
            {
              title: 'Odisha Dalma with Toor Dal',
              usesIngredients: ['Toor Dal'],
              prepNote: 'Simmer dal with vegetables and light cumin-ginger tempering.',
              substitutions: ['Moong Dal'],
            },
          ],
        }),
        model: 'mock-gemini',
        promptVersion: opts.promptVersion,
        inputTokens: 80,
        outputTokens: 70,
        latencyMs: 9,
      };
    },
    async generateStructuredFromImage() {
      throw new Error('Not used in R2/R3 test');
    },
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_ext_r2_r3_test');
    process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-at-least-32-chars-long!!';
    process.env.COOKIE_SECRET = 'test-cookie-secret-key-at-least-32-chars-long';
    process.env.COOKIE_SECURE = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.THROTTLE_LIMIT = '1000';
    delete process.env.GOOGLE_CALENDAR_OAUTH_ENABLED;

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_PROVIDER)
      .useValue(mockAiProvider)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser(process.env.COOKIE_SECRET));
    await app.init();

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice R23', email: 'alice-r23@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob R23', email: 'bob-r23@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .patch('/api/v1/users/me/consents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ aiProcessing: true })
      .expect(200);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('R2 Smart Pantry: adds items, adjusts qty, flags low stock, syncs to grocery, enforces AI consent', async () => {
    const added = await request(app.getHttpServer())
      .post('/api/v1/pantry')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        name: 'Toor Dal',
        quantity: 500,
        unit: 'g',
        category: 'Staples',
        lowStockThreshold: 250,
      })
      .expect(201);
    expect(added.body.data.isLowStock).toBe(false);

    const adjusted = await request(app.getHttpServer())
      .patch(`/api/v1/pantry/${added.body.data.id}/adjust`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ delta: -300, reason: 'consumed' })
      .expect(200);
    expect(adjusted.body.data.quantity).toBe(200);
    expect(adjusted.body.data.isLowStock).toBe(true);

    const sync = await request(app.getHttpServer())
      .post('/api/v1/pantry/sync-grocery')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(sync.body.data.added).toBe(1);

    // Bob has aiProcessing=false by default -> 403
    await request(app.getHttpServer())
      .post('/api/v1/pantry/suggest-meals')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    const meals = await request(app.getHttpServer())
      .post('/api/v1/pantry/suggest-meals')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(meals.body.data.suggestions.length).toBeGreaterThan(0);
  });

  it('R2 Restaurant Meal Assistant: estimates dish with disclaimer and logs to Food Tracker', async () => {
    const est = await request(app.getHttpServer())
      .post('/api/v1/restaurant-meals/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ restaurantName: 'Dalma Kitchen', dishName: 'Paneer Butter Masala + 2 Naan' })
      .expect(201);
    expect(est.body.data.estimatedCalories).toBe(720);
    expect(est.body.data.disclaimer).toMatch(/never exact calories/i);

    const logged = await request(app.getHttpServer())
      .post(`/api/v1/restaurant-meals/${est.body.data.id}/log`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mealType: 'dinner' })
      .expect(201);
    expect(logged.body.data.restaurantMeal.loggedFoodId).toBeDefined();
    expect(logged.body.data.foodLog.nutritionSource).toBe('ai_estimated');
  });

  it('R2 Recovery Intelligence: combines sleep, workouts, and journal with honest distinction note', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    await request(app.getHttpServer())
      .post('/api/v1/sleep/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ sleepStart: `${today}T00:00:00.000Z`, wakeTime: `${today}T07:30:00.000Z`, qualityScore: 4 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/journal')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mood: 4, energy: 4, stress: 2, hunger: 3, notes: 'Feeling steady' })
      .expect(201);

    const assess = await request(app.getHttpServer())
      .post('/api/v1/recovery/assess')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(assess.body.data.sleepAvgHours7d).toBe(7.5);
    expect(assess.body.data.reportedEnergyAvg).toBe(4);
    expect(assess.body.data.dataDistinctionNote).toMatch(/does not claim physiological HRV/i);
  });

  it('R3 Smart Calendar: returns honest 503 on Google OAuth and detects local scheduling conflicts', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/calendar/connect/google')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(503);

    const start1 = new Date(Date.now() + 86400000).toISOString();
    const start2 = new Date(Date.now() + 86400000 + 15 * 60000).toISOString();

    const ev1 = await request(app.getHttpServer())
      .post('/api/v1/calendar/events')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Evening Run', eventType: 'workout', startsAt: start1, durationMin: 45, recurrence: 'none', timezone: 'Asia/Kolkata' })
      .expect(201);
    expect(ev1.body.data.conflictWarning).toBeNull();

    const ev2 = await request(app.getHttpServer())
      .post('/api/v1/calendar/events')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Meal Prep', eventType: 'meal_prep', startsAt: start2, durationMin: 30, recurrence: 'weekly', timezone: 'Asia/Kolkata' })
      .expect(201);
    expect(ev2.body.data.conflictWarning).toContain('Evening Run');

    const done = await request(app.getHttpServer())
      .patch(`/api/v1/calendar/events/${ev1.body.data.id}/complete`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ completed: true })
      .expect(200);
    expect(done.body.data.completed).toBe(true);
  });

  it('R3 Social Challenges: private group invite, opt-in progress, safe goal guard, privacy-safe leaderboard, isolation', async () => {
    const group = await request(app.getHttpServer())
      .post('/api/v1/social-groups')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ name: 'Couple Walk Club', type: 'couple' })
      .expect(201);
    const code = group.body.data.inviteCode;

    // Unsafe goal rejected
    await request(app.getHttpServer())
      .post('/api/v1/challenges')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ groupId: group.body.data.id, title: 'Extreme Steps', metricType: 'steps', targetValue: 400000, durationDays: 7 })
      .expect(400);

    const challenge = await request(app.getHttpServer())
      .post('/api/v1/challenges')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ groupId: group.body.data.id, title: '7-Day Steps Goal', metricType: 'steps', targetValue: 50000, durationDays: 7 })
      .expect(201);
    const cid = challenge.body.data.id;

    // Bob joins group & opts in
    await request(app.getHttpServer())
      .post('/api/v1/social-groups/join')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ inviteCode: code })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/challenges/${cid}/join`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/challenges/${cid}/progress`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ valueDelta: 8000 })
      .expect(201);

    const listBob = await request(app.getHttpServer())
      .get('/api/v1/challenges')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    const board = listBob.body.data[0].leaderboard;
    expect(board.length).toBe(2);
    // Ensure NO private health/email fields leak
    expect(board[0].email).toBeUndefined();
    expect(board[0].weight).toBeUndefined();
    expect(board[0].userId).toBeUndefined();

    // Non-creator Bob cannot delete Alice's challenge
    await request(app.getHttpServer())
      .delete(`/api/v1/challenges/${cid}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);
  });

  it('R3 Workout Form Assistant: returns honest 503 on video upload and analyzes notes with non-diagnosis disclaimer', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/workout-form/upload-video')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(503);

    const res = await request(app.getHttpServer())
      .post('/api/v1/workout-form/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ exercise: 'squat', notes: 'Heels lift slightly at bottom of squat reps.' })
      .expect(201);
    expect(res.body.data.videoStored).toBe(false);
    expect(res.body.data.cues.length).toBeGreaterThan(0);
    expect(res.body.data.limitations).toMatch(/never diagnoses injuries/i);
  });

  it('GDPR export v8 includes R2/R3 user data', async () => {
    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(8);
    expect(exp.body.data.pantryItems.length).toBe(1);
    expect(exp.body.data.restaurantMeals.length).toBe(1);
    expect(exp.body.data.recoveryAssessments.length).toBe(1);
    expect(exp.body.data.calendarEvents.length).toBe(2);
    expect(exp.body.data.workoutFormAnalyses.length).toBe(1);
  });
});
