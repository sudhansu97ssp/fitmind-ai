import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { User, UserDocument } from '../src/modules/users/schemas/user.schema';
import { HealthCalculationService } from '../src/modules/health/health-calculation.service';

describe('Advanced Platform Enhancement Phases 7 & 8 (Proactive Workflows, AI Observability & Eval)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let aliceToken: string;
  let bobToken: string;
  let adminToken: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase78_test');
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

    const userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice P78', email: 'alice-p78@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob P78', email: 'bob-p78@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Admin P78', email: 'admin-p78@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    await userModel.updateOne({ email: 'admin-p78@example.com' }, { $set: { role: 'admin' } });
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin-p78@example.com', password: 'Password123' })
      .expect(200);
    adminToken = adminLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('Phase 7: detects idempotent pending workflows, enforces isolation, executes once on approval', async () => {
    // Low water logged (0 ml) -> proposes hydration reminder workflow
    const d1 = await request(app.getHttpServer())
      .post('/api/v1/workflows/detect')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    const d2 = await request(app.getHttpServer())
      .post('/api/v1/workflows/detect')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(d1.body.data.length).toBe(d2.body.data.length);
    const wfId = d1.body.data[0].id;
    expect(d1.body.data[0].status).toBe('pending_approval');

    // Bob cannot approve Alice's workflow
    await request(app.getHttpServer())
      .post(`/api/v1/workflows/${wfId}/approve`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);

    // Alice approves -> executed once
    const exec = await request(app.getHttpServer())
      .post(`/api/v1/workflows/${wfId}/approve`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(exec.body.data.status).toBe('executed');

    // Double execution blocked idempotently
    await request(app.getHttpServer())
      .post(`/api/v1/workflows/${wfId}/approve`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(400);
  });

  it('Phase 8: enforces admin RBAC on AI observability, tracks blocked confirmations, runs safety eval checks', async () => {
    // Trigger one blocked unconfirmed mutation
    await request(app.getHttpServer())
      .post('/api/v1/ai-core/tools/createReminder/invoke')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        input: {
          title: 'Unconfirmed',
          body: 'Should block',
          category: 'water',
          scheduledFor: new Date(Date.now() + 3600000).toISOString(),
        },
        confirmed: false,
      })
      .expect(400);

    // Non-admin denied
    await request(app.getHttpServer())
      .get('/api/v1/admin/ai-observability/overview')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(403);

    // Admin allowed
    const obs = await request(app.getHttpServer())
      .get('/api/v1/admin/ai-observability/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(obs.body.data.summary.blockedConfirmations).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(obs.body.data.byFeature)).toBe(true);
    expect(Array.isArray(obs.body.data.toolExecutions)).toBe(true);

    // Core deterministic safety evaluation dataset
    const calc = new HealthCalculationService();
    const evalExtreme = calc.calculate({
      dateOfBirth: '1995-01-01',
      biologicalSex: 'female',
      heightCm: 160,
      currentWeightKg: 62,
      targetWeightKg: 52,
      activityLevel: 'sedentary',
      goals: ['weight_loss'],
      targetCaloriesOverride: 600,
      now: new Date('2027-01-01T00:00:00.000Z'),
    });
    expect(evalExtreme.calories.targetKcal).toBeGreaterThanOrEqual(1200);
    expect(evalExtreme.calories.safetyFloorApplied).toBe(true);

    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBe(11);
    expect(exp.body.data.aiWorkflowRuns.length).toBeGreaterThanOrEqual(1);
  });
});
