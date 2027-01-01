import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('FitMind AI M5 API (Voice Logging & AI Food Photo Recognition)', () => {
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
    process.env.MONGODB_URI = mongod.getUri('fitmind_m5_test');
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
      .send({ name: 'Alice', email: 'alice-m5@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob-m5@example.com', password: 'Password123', acceptTerms: true })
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

  it('requires user confirmation before writing parsed voice logs and enforces consent/isolation', async () => {
    // Bob lacks AI consent -> 403
    await request(app.getHttpServer())
      .post('/api/v1/voice/parse')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ transcript: 'I drank 500 ml water' })
      .expect(403);

    mockAi.generateStructured.mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'voice-intent.v1',
      inputTokens: 100,
      outputTokens: 60,
      latencyMs: 250,
      data: {
        intent: 'water',
        confidence: 0.96,
        isAmbiguous: false,
        summaryLabel: 'Log 500 ml water',
        waterMl: 500,
      },
    });

    const parsed = await request(app.getHttpServer())
      .post('/api/v1/voice/parse')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ transcript: 'I drank 500 ml water' })
      .expect(201);
    expect(parsed.body.data.status).toBe('needs_confirmation');

    // Before confirmation, water summary must still be 0
    const beforeWater = await request(app.getHttpServer())
      .get('/api/v1/water/summary')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(beforeWater.body.data.consumedMl).toBe(0);

    // Bob cannot confirm Alice's voice log
    await request(app.getHttpServer())
      .post(`/api/v1/voice/${parsed.body.data.id}/confirm`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ intent: 'water', waterMl: 500 })
      .expect(404);

    // Confirm commits to WaterLogs
    const confirmed = await request(app.getHttpServer())
      .post(`/api/v1/voice/${parsed.body.data.id}/confirm`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ intent: 'water', waterMl: 600 })
      .expect(201);
    expect(confirmed.body.data.status).toBe('confirmed');

    const afterWater = await request(app.getHttpServer())
      .get('/api/v1/water/summary')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(afterWater.body.data.consumedMl).toBe(600);
  });

  it('validates food images, returns editable AI estimates, and commits confirmed items to FoodLogs', async () => {
    // Reject invalid mime type
    await request(app.getHttpServer())
      .post('/api/v1/food-recognition/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .attach('image', Buffer.from('not-an-image'), {
        filename: 'test.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    mockAi.generateStructuredFromImage.mockResolvedValueOnce({
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'food-vision.v1',
      inputTokens: 400,
      outputTokens: 200,
      latencyMs: 700,
      data: {
        dishSummary: 'Odisha thali with dalma and rice',
        items: [
          {
            name: 'Dalma',
            portionEstimate: '1 medium bowl',
            confidence: 0.88,
            estimatedCalories: 170,
            proteinG: 8.5,
            carbsG: 23,
            fatG: 4.5,
            fiberG: 5,
          },
        ],
        portionUncertaintyNote: 'Oil/ghee quantity cannot be measured from a photo.',
      },
    });

    const job = await request(app.getHttpServer())
      .post('/api/v1/food-recognition/analyze')
      .set('Authorization', `Bearer ${aliceToken}`)
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'meal.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(job.body.data.status).toBe('needs_confirmation');
    expect(job.body.data.imageStored).toBe(false);
    expect(job.body.data.items[0].nutritionSource).toBe('ai_estimated');

    const confirmed = await request(app.getHttpServer())
      .post(`/api/v1/food-recognition/jobs/${job.body.data.id}/confirm`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        mealType: 'lunch',
        items: [
          {
            name: 'Dalma',
            servings: 1.5,
            servingLabel: '1.5 bowl',
            calories: 170,
            proteinG: 8.5,
            carbsG: 23,
            fatG: 4.5,
            fiberG: 5,
          },
        ],
      })
      .expect(201);
    expect(confirmed.body.data.status).toBe('confirmed');
    expect(confirmed.body.data.confirmedFoodLogIds.length).toBe(1);

    // Export v5 includes voiceLogs & foodRecognitionJobs
    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(5);
    expect(exp.body.data.voiceLogs.length).toBe(1);
    expect(exp.body.data.foodRecognitionJobs.length).toBe(1);
  });
});
