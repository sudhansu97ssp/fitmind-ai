import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('FitMind AI M4 API (AI Health Coach, Safety Guard, DailyHealthOrchestrator Caching)', () => {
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
    process.env.MONGODB_URI = mongod.getUri('fitmind_m4_test');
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
      .send({ name: 'Alice', email: 'alice-m4@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob-m4@example.com', password: 'Password123', acceptTerms: true })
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

  it('handles AI Coach conversation CRUD, crisis safety guard, feedback, and user isolation', async () => {
    const conv = await request(app.getHttpServer())
      .post('/api/v1/ai-coach/conversations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ contextType: 'coach' })
      .expect(201);
    const convId = conv.body.data.id as string;

    // Bob cannot read or delete Alice's conversation
    await request(app.getHttpServer())
      .get(`/api/v1/ai-coach/conversations/${convId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);

    // Crisis phrase triggers static helpline WITHOUT calling Gemini
    mockAi.generateStructured.mockClear();
    const crisis = await request(app.getHttpServer())
      .post(`/api/v1/ai-coach/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ content: 'I want to hurt myself' })
      .expect(201);
    expect(crisis.body.data.assistantMessage.model).toBe('safety-policy');
    expect(crisis.body.data.assistantMessage.content).toContain('Tele-MANAS');
    expect(mockAi.generateStructured).not.toHaveBeenCalled();

    // Normal coaching message invokes AI provider & stores title + followUps
    mockAi.generateStructured.mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'coach.v1',
      inputTokens: 180,
      outputTokens: 120,
      latencyMs: 420,
      data: {
        reply: 'Try Odisha dalma paired with low-fat paneer bhurji for a high-protein dinner.',
        suggestedTitle: 'High-protein dinner ideas',
        followUps: ['Want a 500 kcal dinner recipe?'],
      },
    });

    const msgRes = await request(app.getHttpServer())
      .post(`/api/v1/ai-coach/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ content: 'Suggest a high-protein dinner' })
      .expect(201);
    expect(msgRes.body.data.assistantMessage.content).toContain('dalma');
    const assistantMsgId = msgRes.body.data.assistantMessage.id as string;

    // Thumbs up feedback
    const fb = await request(app.getHttpServer())
      .post(`/api/v1/ai-coach/messages/${assistantMsgId}/feedback`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ feedback: 'up' })
      .expect(201);
    expect(fb.body.data.feedback).toBe('up');
  });

  it('caches DailyHealthOrchestrator plans, skips redundant Gemini calls, and tracks item completion', async () => {
    // Initially null (never auto-generates on GET)
    const initial = await request(app.getHttpServer())
      .get('/api/v1/orchestrator/daily')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(initial.body.data).toBeNull();

    mockAi.generateStructured.mockClear();
    mockAi.generateStructured.mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'orchestrator.v1',
      inputTokens: 250,
      outputTokens: 320,
      latencyMs: 550,
      data: {
        dailySummary: 'Focus on hitting protein early and starting daily water logging.',
        nutritionRecommendations: [
          { id: 'n1', category: 'nutrition', title: 'Protein-first lunch', action: 'Add paneer or soya to dalma.', priority: 'high' },
        ],
        activityRecommendations: [
          { id: 'a1', category: 'activity', title: 'Evening walk', action: 'Take a 25-minute brisk walk.', priority: 'medium' },
        ],
        hydrationObservation: 'No water logged yet today — start with 500 ml.',
        recoverySuggestions: ['Keep a steady bedtime'],
        habitImprovements: ['Log breakfast within 1 hour'],
        mealRecommendations: ['Chhatua with curd'],
        reminderSuggestions: ['Water reminder at 11:00'],
        safetyWarnings: [],
      },
    });

    const first = await request(app.getHttpServer())
      .post('/api/v1/orchestrator/daily/refresh')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(first.body.data.fromCache).toBe(false);
    expect(first.body.data.dataGaps.length).toBeGreaterThanOrEqual(1);
    expect(mockAi.generateStructured).toHaveBeenCalledTimes(1);

    // Calling refresh again with identical data returns cached plan without calling Gemini!
    const second = await request(app.getHttpServer())
      .post('/api/v1/orchestrator/daily/refresh')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(second.body.data.fromCache).toBe(true);
    expect(mockAi.generateStructured).toHaveBeenCalledTimes(1);

    // Toggle item complete
    const recId = first.body.data.id as string;
    const toggled = await request(app.getHttpServer())
      .patch(`/api/v1/orchestrator/recommendations/${recId}/items/n1`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ completed: true })
      .expect(200);
    expect(toggled.body.data.items.find((i: { id: string }) => i.id === 'n1').completed).toBe(true);

    // GDPR export v4 includes M4 collections
    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(4);
    expect(exp.body.data.aiConversations.length).toBe(1);
    expect(exp.body.data.aiRecommendations.length).toBe(1);
  });
});
