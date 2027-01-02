import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('Advanced Platform Enhancement Phase 3 (8 Specialist Agents & Cross-Agent Reasoning)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  const mockAi: AiProvider = {
    isConfigured: () => true,
    async generateStructured(opts) {
      return {
        data: opts.schema.parse({
          answer: 'Based strictly on your logged data, your deficit cannot be confirmed without food logs.',
          confirmedFacts: ['Weight profile recorded at 74 kg targeting 68 kg.'],
          possibleExplanations: ['Calorie intake may be close to maintenance on unlogged days.'],
          missingInformation: ['No food entries logged today.', 'No sleep logs recorded this week.'],
          actionPlan: [
            { agent: 'nutrition', title: 'Log meals for 7 days', step: 'Track portion sizes honestly to verify actual calorie intake.' },
          ],
        }),
        model: 'mock-gemini',
        promptVersion: opts.promptVersion,
        inputTokens: 140,
        outputTokens: 110,
        latencyMs: 14,
      };
    },
    async generateStructuredFromImage() {
      throw new Error('unused');
    },
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase3_test');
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
      .send({ name: 'Alice P3', email: 'alice-p3@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob P3', email: 'bob-p3@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice P3',
          dateOfBirth: '1993-08-20',
          biologicalSex: 'female',
          heightCm: 164,
          currentWeightKg: 74,
          targetWeightKg: 68,
          dietaryPreference: 'vegetarian',
          activityLevel: 'moderately_active',
          preferredCuisines: ['odisha'],
          goals: ['weight_loss'],
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
        consents: { aiProcessing: true },
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('lists all 8 specialist agents', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/ai-core/agents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(res.body.data.length).toBe(8);
  });

  it('enforces AI consent, routes single-agent vs multi-agent queries, and logs tool executions', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/ai-core/agents/analyze')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ question: 'What should I eat for dinner?' })
      .expect(403);

    const single = await request(app.getHttpServer())
      .post('/api/v1/ai-core/agents/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'Suggest a high protein dinner with dal' })
      .expect(201);
    expect(single.body.data.mode).toBe('single_agent');
    expect(single.body.data.selectedAgents).toEqual(['nutrition']);

    const multi = await request(app.getHttpServer())
      .post('/api/v1/ai-core/agents/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ question: 'Why has my weight not reduced despite going to the gym regularly?' })
      .expect(201);
    expect(multi.body.data.mode).toBe('multi_agent');
    expect(multi.body.data.selectedAgents).toEqual(
      expect.arrayContaining(['health_intelligence', 'nutrition', 'fitness', 'recovery', 'predictive']),
    );
    expect(multi.body.data.confirmedFacts.length).toBeGreaterThan(0);
    expect(multi.body.data.possibleExplanations.length).toBeGreaterThan(0);
    expect(multi.body.data.missingInformation.length).toBeGreaterThan(0);
    expect(multi.body.data.toolsExecuted.length).toBeGreaterThanOrEqual(4);
    expect(multi.body.data.safetyDisclaimer).toMatch(/never medical diagnoses/i);

    const execs = await request(app.getHttpServer())
      .get('/api/v1/ai-core/executions')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(execs.body.data.length).toBeGreaterThanOrEqual(4);
  });
});
