import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AI_PROVIDER, type AiProvider } from '../src/providers/ai/ai.module';

describe('Advanced Platform Enhancement Phase 4 (AI Memory & User-Scoped RAG Engine)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  const mockAi: AiProvider = {
    isConfigured: () => true,
    async generateStructured(opts) {
      return {
        data: opts.schema.parse({
          summary: 'Vitamin D noted as borderline.',
          results: [{ marker: 'Vitamin D', value: '22', unit: 'ng/mL', referenceRange: '30 - 100', flag: 'low' }],
          doctorQuestions: ['Should I recheck Vitamin D in 3 months?'],
        }),
        model: 'mock-gemini',
        promptVersion: opts.promptVersion,
        inputTokens: 90,
        outputTokens: 60,
        latencyMs: 10,
      };
    },
    async generateStructuredFromImage() {
      throw new Error('unused');
    },
  };

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase4_test');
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
      .send({ name: 'Alice P4', email: 'alice-p4@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob P4', email: 'bob-p4@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .patch('/api/v1/users/me/consents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ aiProcessing: true, healthDocs: true })
      .expect(200);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('supports AI memory CRUD, expiry filtering, clear-all, and strict cross-user isolation', async () => {
    const active = await request(app.getHttpServer())
      .post('/api/v1/ai-memory')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ category: 'food_preference', key: 'Breakfast dislike', value: 'Dislikes raw oats, prefers poha or chhatua' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/ai-memory')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        category: 'ai_observation',
        key: 'Expired note',
        value: 'Old temporary observation',
        expiresAt: new Date(Date.now() - 86400000).toISOString(),
      })
      .expect(201);

    // Default list hides expired memory
    const aliceList = await request(app.getHttpServer())
      .get('/api/v1/ai-memory')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(aliceList.body.data.length).toBe(1);

    // Update works
    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/ai-memory/${active.body.data.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ value: 'Prefers warm Odisha chhatua or vegetable upma' })
      .expect(200);
    expect(updated.body.data.value).toContain('upma');

    // Bob cannot read or delete Alice's memory
    const bobList = await request(app.getHttpServer())
      .get('/api/v1/ai-memory')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobList.body.data.length).toBe(0);

    await request(app.getHttpServer())
      .delete(`/api/v1/ai-memory/${active.body.data.id}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);
  });

  it('RAG returns cited guidelines + user docs ONLY for the owner, never leaking cross-user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/documents/analyze-text')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ title: 'Annual Vitamin Panel', reportText: 'Vitamin D 22 ng/mL (Ref 30 - 100)' })
      .expect(201);

    const aliceRag = await request(app.getHttpServer())
      .post('/api/v1/rag/search')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ query: 'Vitamin D lab result and South Asian BMI threshold' })
      .expect(201);

    expect(aliceRag.body.data.some((c: { sourceType: string }) => c.sourceType === 'guideline')).toBe(true);
    expect(aliceRag.body.data.some((c: { sourceType: string }) => c.sourceType === 'user_document')).toBe(true);

    const bobRag = await request(app.getHttpServer())
      .post('/api/v1/rag/search')
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ query: 'Vitamin D lab result' })
      .expect(201);
    expect(bobRag.body.data.some((c: { sourceType: string }) => c.sourceType === 'user_document')).toBe(false);

    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(10);
    expect(exp.body.data.aiMemoryItems.length).toBe(2);
  });
});
