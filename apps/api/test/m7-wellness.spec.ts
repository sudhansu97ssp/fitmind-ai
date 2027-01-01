import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('FitMind AI M7 API (Activity, Workouts, Sleep, Habits, Journal, Grocery, Documents)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;

  const mockAi: jest.Mocked<AiProvider> = {
    isConfigured: jest.fn(() => true),
    generateStructured: jest.fn(),
    generateStructuredFromImage: jest.fn(),
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_m7_test');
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
      .send({ name: 'Alice', email: 'alice-m7@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('prevents duplicate external activity records and tracks workouts + sleep duration', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/activity/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ steps: 8000, distanceKm: 5.8, activeMinutes: 55, externalProvider: 'health_connect', externalRecordId: 'hc-1' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/activity/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ steps: 8000, externalProvider: 'health_connect', externalRecordId: 'hc-1' })
      .expect(409);

    const wo = await request(app.getHttpServer())
      .post('/api/v1/workouts')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Upper Body Strength', category: 'strength', durationMin: 50, exercises: [{ name: 'Push-ups', sets: 3, reps: 15, weightKg: 0 }] })
      .expect(201);
    expect(wo.body.data.title).toBe('Upper Body Strength');

    const sleep = await request(app.getHttpServer())
      .post('/api/v1/sleep/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        sleepStart: '2026-12-31T17:30:00.000Z',
        wakeTime: '2027-01-01T01:00:00.000Z',
        qualityScore: 4,
      })
      .expect(201);
    expect(sleep.body.data.durationMin).toBe(450);
  });

  it('tracks habits & streaks, journal entries, groceries, and consent-gated document extraction', async () => {
    const habit = await request(app.getHttpServer())
      .post('/api/v1/habits')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Drink 2.5L water', category: 'hydration' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/habits/${habit.body.data.id}/toggle`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);

    const habitsList = await request(app.getHttpServer())
      .get('/api/v1/habits')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(habitsList.body.data[0].completedToday).toBe(true);
    expect(habitsList.body.data[0].currentStreak).toBe(1);

    await request(app.getHttpServer())
      .post('/api/v1/journal')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ mood: 4, energy: 4, stress: 2, hunger: 3, notes: 'Felt energized after Dalma lunch.' })
      .expect(201);

    const g = await request(app.getHttpServer())
      .post('/api/v1/grocery')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ item: 'Moong Dal', quantity: '1 kg', category: 'Lentils', estimatedCostInr: 140 })
      .expect(201);
    expect(g.body.data.item).toBe('Moong Dal');

    // Document extraction blocked without consent
    await request(app.getHttpServer())
      .post('/api/v1/documents/analyze-text')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'CBC Lab', reportText: 'Hemoglobin 13.8 g/dL (Ref 12.0 - 15.5)' })
      .expect(403);

    // Binary PDF upload returns honest 503
    await request(app.getHttpServer())
      .post('/api/v1/documents/upload')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(503);

    // Grant both consents & analyze
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/consents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ healthDocs: true, aiProcessing: true })
      .expect(200);

    mockAi.generateStructured.mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'doc-extract.v1',
      inputTokens: 120,
      outputTokens: 90,
      latencyMs: 300,
      data: {
        summary: 'CBC values listed in reference range.',
        results: [{ marker: 'Hemoglobin', value: '13.8', unit: 'g/dL', referenceRange: '12.0 - 15.5', flag: 'normal' }],
        doctorQuestions: ['Are any follow-up labs recommended?'],
      },
    });

    const doc = await request(app.getHttpServer())
      .post('/api/v1/documents/analyze-text')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'CBC Lab', reportText: 'Hemoglobin 13.8 g/dL (Ref 12.0 - 15.5)' })
      .expect(201);
    expect(doc.body.data.results[0].flag).toBe('normal');
  });
});
