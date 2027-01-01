import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

describe('FitMind AI Extension Release 1 (Digital Twin, What-if Simulator, Proactive Assistant, Pattern Detection)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_ext_r1_test');
    process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-at-least-32-chars-long!!';
    process.env.COOKIE_SECRET = 'test-cookie-secret-key-at-least-32-chars-long';
    process.env.COOKIE_SECURE = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.THROTTLE_LIMIT = '1000';

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser(process.env.COOKIE_SECRET));
    await app.init();

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice R1', email: 'alice-r1@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice R1',
          dateOfBirth: '1993-04-12',
          biologicalSex: 'female',
          heightCm: 164,
          currentWeightKg: 72,
          targetWeightKg: 64,
          dietaryPreference: 'vegetarian',
          activityLevel: 'lightly_active',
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

  it('computes Digital Twin snapshot without treating missing days as zero', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/digital-twin?period=30d')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(res.body.data.metrics.caloriesKcal.average).toBeNull();
    expect(res.body.data.metrics.caloriesKcal.coveragePct).toBe(0);
    expect(res.body.data.dataQuality).toBe('insufficient');
    expect(res.body.data.dataGaps.length).toBeGreaterThan(0);
  });

  it('runs deterministic What-if Simulator and clamps extreme calories to clinical safety floor', async () => {
    const sim = await request(app.getHttpServer())
      .post('/api/v1/simulations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        title: 'Extreme cut test',
        additionalStepsPerDay: 3000,
        calorieAdjustmentKcal: -700,
        workoutsPerWeek: 4,
        horizonWeeks: 8,
      })
      .expect(201);

    expect(sim.body.data.simulated.safetyFloorApplied).toBe(true);
    expect(sim.body.data.projection.length).toBe(9);
  });

  it('dedupes Proactive Assistant alerts and enforces insufficient-data guard in Pattern Detection', async () => {
    const eval1 = await request(app.getHttpServer())
      .post('/api/v1/proactive-assistant/evaluate')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    const eval2 = await request(app.getHttpServer())
      .post('/api/v1/proactive-assistant/evaluate')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(eval1.body.data.length).toBe(eval2.body.data.length);
    expect(eval1.body.data.some((a: { category: string }) => a.category === 'missing_data')).toBe(true);

    const patterns = await request(app.getHttpServer())
      .post('/api/v1/patterns/detect')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(patterns.body.data.every((p: { strength: string }) => p.strength === 'insufficient_data')).toBe(true);
  });
});
