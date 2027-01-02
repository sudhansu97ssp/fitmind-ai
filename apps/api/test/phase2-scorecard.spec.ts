import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { HealthCalculationService } from '../src/modules/health/health-calculation.service';

describe('Advanced Platform Enhancement Phase 2 (Asian BMI, WHR/WHtR, Health Scorecard)', () => {
  const calc = new HealthCalculationService();
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase2_test');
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
      .send({ name: 'Alice P2', email: 'alice-p2@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice P2',
          dateOfBirth: '1995-01-01',
          biologicalSex: 'female',
          heightCm: 162,
          currentWeightKg: 64,
          targetWeightKg: 59,
          dietaryPreference: 'vegetarian',
          activityLevel: 'lightly_active',
          preferredCuisines: ['odisha'],
          goals: ['weight_loss'],
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
        consents: { sensitiveHealthFields: false },
      })
      .expect(201);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('computes Asian/South Asian BMI thresholds alongside WHtR and WHR', () => {
    // 64 kg / 1.62^2 = 24.4 -> WHO "normal", Asian "overweight" (>= 23.0)!
    const res = calc.calculate({
      dateOfBirth: '1995-01-01',
      biologicalSex: 'female',
      heightCm: 162,
      currentWeightKg: 64,
      targetWeightKg: 59,
      activityLevel: 'lightly_active',
      goals: ['weight_loss'],
      measurements: { waistCm: 84, hipCm: 96, neckCm: 34 },
      now: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(res.bmi.category).toBe('normal');
    expect(res.asianBmi?.category).toBe('overweight');
    expect(res.asianBmi?.guidelineSource).toContain('ICMR-NIN');
    expect(res.bodyComposition?.waistToHeightRatio).toBeCloseTo(0.52, 2);
    expect(res.bodyComposition?.waistToHipRatio).toBeCloseTo(0.88, 2);
  });

  it('never treats missing domains as normal and gates reproductive health by consent', async () => {
    const sc1 = await request(app.getHttpServer())
      .get('/api/v1/scorecard')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    // No misleading single composite score
    expect(sc1.body.data.overallScore).toBeUndefined();
    const cardio = sc1.body.data.domains.find((d: { domain: string }) => d.domain === 'cardiovascular');
    expect(cardio.status).toBe('not_measured');
    expect(cardio.completenessPct).toBe(0);
    expect(sc1.body.data.domains.some((d: { domain: string }) => d.domain === 'reproductive_health')).toBe(false);

    // Add borderline HbA1c -> metabolic shifts from not_measured to attention
    await request(app.getHttpServer())
      .post('/api/v1/metrics/observations')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ metricKey: 'hba1c', valueNumeric: 5.9, unit: '%' })
      .expect(201);

    // Enable sensitiveHealthFields -> reproductive domain appears
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/consents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ sensitiveHealthFields: true })
      .expect(200);

    const sc2 = await request(app.getHttpServer())
      .get('/api/v1/scorecard')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const metabolic = sc2.body.data.domains.find((d: { domain: string }) => d.domain === 'metabolic');
    expect(metabolic.status).toBe('attention');
    expect(sc2.body.data.domains.some((d: { domain: string }) => d.domain === 'reproductive_health')).toBe(true);
  });
});
