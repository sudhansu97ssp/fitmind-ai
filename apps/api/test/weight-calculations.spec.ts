import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

describe('FitMind AI M2 API (Health Calculations, Weight Tracker, Body Measurements, Isolation)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_m2_test');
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
      .send({ name: 'Alice', email: 'alice-m2@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob-m2@example.com', password: 'Password123', acceptTerms: true })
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
          currentWeightKg: 74,
          targetWeightKg: 64,
          dietaryPreference: 'vegetarian',
          activityLevel: 'lightly_active',
          preferredCuisines: ['odisha'],
          goals: ['weight_loss'],
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('returns deterministic BMI/BMR/TDEE calculations and stores versioned history', async () => {
    const calc = await request(app.getHttpServer())
      .get('/api/v1/health/calculations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(calc.body.data.version).toBe('v1.0.0');
    expect(calc.body.data.bmi.value).toBeCloseTo(27.2, 1);
    expect(calc.body.data.calories.targetKcal).toBeGreaterThanOrEqual(1200);

    const history = await request(app.getHttpServer())
      .get('/api/v1/health/calculations/history')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(history.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('supports weight CRUD, trend/plateau summary, scenarios, and strict user isolation', async () => {
    // Log 14 days of steady progress for Alice
    const weights = [74.0, 73.9, 73.8, 73.7, 73.5, 73.5, 73.4, 73.3, 73.1, 73.0, 72.9, 72.8, 72.7, 72.6];
    let createdId = '';
    for (let i = 0; i < weights.length; i += 1) {
      const date = new Date(Date.UTC(2026, 11, 1 + i, 2, 0, 0));
      const res = await request(app.getHttpServer())
        .post('/api/v1/weight/logs')
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ weightKg: weights[i], loggedAt: date.toISOString(), note: `Day ${i + 1}` })
        .expect(201);
      createdId = res.body.data.id;
    }

    // Bob cannot edit or delete Alice's weight log
    await request(app.getHttpServer())
      .patch(`/api/v1/weight/logs/${createdId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .send({ weightKg: 99 })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/weight/logs/${createdId}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);

    // Edit Alice's latest entry
    await request(app.getHttpServer())
      .patch(`/api/v1/weight/logs/${createdId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ weightKg: 72.5 })
      .expect(200);

    // Summary reflects real trend, averages, plateau status, and scenarios
    const summary = await request(app.getHttpServer())
      .get('/api/v1/weight/summary')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(summary.body.data.startingWeightKg).toBe(74);
    expect(summary.body.data.currentWeightKg).toBe(72.5);
    expect(summary.body.data.totalChangeKg).toBe(-1.5);
    expect(summary.body.data.goalCompletionPct).toBe(15);
    expect(summary.body.data.plateau.status).toBe('on_track');
    expect(summary.body.data.weeklyAverages.length).toBeGreaterThanOrEqual(2);
    expect(summary.body.data.scenarios.length).toBeGreaterThanOrEqual(2);

    // Bob's summary must be empty
    const bobSummary = await request(app.getHttpServer())
      .get('/api/v1/weight/summary')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobSummary.body.data.entriesCount).toBe(0);
  });

  it('logs body measurements and returns honest 503 for unconfigured photo storage', async () => {
    const meas = await request(app.getHttpServer())
      .post('/api/v1/weight/measurements')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ waistCm: 84, hipCm: 100, bodyFatPct: 30.5 })
      .expect(201);

    expect(meas.body.data.waistCm).toBe(84);

    await request(app.getHttpServer())
      .post('/api/v1/weight/photos')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(503);

    // Export includes M2 collections
    const exported = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exported.body.data.weightLogs.length).toBe(14);
    expect(exported.body.data.bodyMeasurements.length).toBe(1);
    expect(exported.body.data.calculationHistory.length).toBeGreaterThanOrEqual(1);
  });
});
