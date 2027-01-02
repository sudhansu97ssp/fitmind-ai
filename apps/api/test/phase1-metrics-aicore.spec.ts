import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('Advanced Platform Enhancement Phase 1 (Metrics Registry, Reference Ranges, AI Core, Orchestrator v2)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  const mockAi: AiProvider = {
    isConfigured: () => true,
    async generateStructured(opts) {
      return {
        data: opts.schema.parse({
          dailySummary: 'Steady progress today across hydration and sleep.',
          nutritionRecommendations: [
            { id: 'n1', category: 'nutrition', title: 'Boost protein', action: 'Add dal or paneer at lunch.', priority: 'high' },
          ],
          activityRecommendations: [
            { id: 'a1', category: 'activity', title: 'Evening walk', action: 'Walk 25 minutes after dinner.', priority: 'medium' },
          ],
          hydrationObservation: 'Hydration is progressing cleanly.',
          recoverySuggestions: ['Keep consistent bedtime.'],
          habitImprovements: [],
          mealRecommendations: ['Odisha Dalma + brown rice'],
          reminderSuggestions: [],
          safetyWarnings: [],
        }),
        model: 'mock-gemini',
        promptVersion: opts.promptVersion,
        inputTokens: 100,
        outputTokens: 80,
        latencyMs: 12,
      };
    },
    async generateStructuredFromImage() {
      throw new Error('unused');
    },
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase1_test');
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
      .send({ name: 'Alice P1', email: 'alice-p1@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob P1', email: 'bob-p1@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice P1',
          dateOfBirth: '1994-03-10',
          biologicalSex: 'female',
          heightCm: 162,
          currentWeightKg: 68,
          targetWeightKg: 62,
          dietaryPreference: 'vegetarian',
          activityLevel: 'lightly_active',
          preferredCuisines: ['odisha'],
          goals: ['weight_loss'],
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
        consents: { aiProcessing: true, sensitiveHealthFields: false },
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('seeds metric definitions & versioned WHO + South Asian BMI reference ranges', async () => {
    const defs = await request(app.getHttpServer())
      .get('/api/v1/metrics/definitions')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(defs.body.data.length).toBeGreaterThanOrEqual(35);

    const saBmi = await request(app.getHttpServer())
      .get('/api/v1/metrics/reference-ranges?metricKey=bmi_south_asian')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(saBmi.body.data[0].highNormal).toBe(22.9);
    expect(saBmi.body.data[0].population).toBe('south_asian_adult');
  });

  it('retains reference range snapshot on observation, enforces sensitive consent, and isolates users', async () => {
    const obs = await request(app.getHttpServer())
      .post('/api/v1/metrics/observations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ metricKey: 'hba1c', valueNumeric: 5.9, unit: '%' })
      .expect(201);
    expect(obs.body.data.interpretation).toBe('borderline');
    expect(obs.body.data.referenceSnapshot.guidelineSource).toContain('ADA');

    // Sensitive reproductive metric blocked without sensitiveHealthFields consent
    await request(app.getHttpServer())
      .post('/api/v1/metrics/observations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ metricKey: 'cycle_length_days', valueNumeric: 28, unit: 'days' })
      .expect(403);

    // Bob cannot see or delete Alice's observation
    const bobList = await request(app.getHttpServer())
      .get('/api/v1/metrics/observations')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobList.body.data.length).toBe(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/metrics/observations/${obs.body.data.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);
  });

  it('exposes PromptRegistry & controlled AiToolRegistry with confirmation gate and audit logs', async () => {
    const prompts = await request(app.getHttpServer())
      .get('/api/v1/ai-core/prompts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(prompts.body.data.some((p: { version: string }) => p.version === 'orchestrator.v2')).toBe(true);

    const calcTool = await request(app.getHttpServer())
      .post('/api/v1/ai-core/tools/calculateHealthMetrics/invoke')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ input: {} })
      .expect(201);
    expect(calcTool.body.data.result.bmi.value).toBeGreaterThan(20);

    // Unconfirmed mutating tool strictly blocked
    await request(app.getHttpServer())
      .post('/api/v1/ai-core/tools/createReminder/invoke')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        input: {
          title: 'Water check',
          body: 'Drink 250ml',
          category: 'water',
          scheduledFor: new Date(Date.now() + 3600000).toISOString(),
        },
        confirmed: false,
      })
      .expect(400);

    // Confirmed mutating tool executes & logs audit record
    await request(app.getHttpServer())
      .post('/api/v1/ai-core/tools/createReminder/invoke')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        input: {
          title: 'Water check',
          body: 'Drink 250ml',
          category: 'water',
          scheduledFor: new Date(Date.now() + 3600000).toISOString(),
        },
        confirmed: true,
      })
      .expect(201);

    const execs = await request(app.getHttpServer())
      .get('/api/v1/ai-core/executions')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(execs.body.data.some((e: { status: string }) => e.status === 'blocked_confirmation')).toBe(true);
    expect(execs.body.data.some((e: { toolName: string; status: string }) => e.toolName === 'createReminder' && e.status === 'ok')).toBe(true);
  });

  it('Orchestrator v2 removes stale Milestone 7 text and includes GDPR export v9 data', async () => {
    const plan = await request(app.getHttpServer())
      .post('/api/v1/orchestrator/daily/refresh')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(plan.body.data.promptVersion).toBe('orchestrator.v2');
    expect(plan.body.data.dataGaps.join(' ')).not.toMatch(/Milestone 7/i);

    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(9);
    expect(exp.body.data.healthObservations.length).toBe(1);
    expect(exp.body.data.aiExecutionRecords.length).toBeGreaterThanOrEqual(3);
  });
});
