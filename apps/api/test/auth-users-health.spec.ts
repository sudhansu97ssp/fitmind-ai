import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { User, UserDocument } from '../src/modules/users/schemas/user.schema';

describe('FitMind AI M1 API (Auth, Users, Health Profile, Isolation, Health Checks)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let userModel: Model<UserDocument>;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_test');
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

    userModel = moduleRef.get<Model<UserDocument>>(getModelToken(User.name));
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  function extractRefreshCookie(setCookieHeader?: string[] | string): string | undefined {
    const arr = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];
    const found = arr.find((c) => c.startsWith('fitmind_refresh='));
    if (!found) return undefined;
    return found.split(';')[0];
  }

  it('GET /api/health and /api/ready return healthy status', async () => {
    const live = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/ready').expect(200);
    expect(ready.body.status).toBe('ready');
    expect(ready.body.database).toBe('connected');
  });

  it('registers a user, rotates refresh tokens, and detects reuse attacks', async () => {
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Alice Runner',
        email: 'alice@example.com',
        password: 'Password123',
        acceptTerms: true,
      })
      .expect(201);

    expect(reg.body.success).toBe(true);
    expect(reg.body.data.accessToken).toBeDefined();
    expect(reg.body.data.user.email).toBe('alice@example.com');
    expect(reg.body.data.user.passwordHash).toBeUndefined();

    const firstCookie = extractRefreshCookie(reg.headers['set-cookie']);
    expect(firstCookie).toBeDefined();

    // Rotate refresh token
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie!)
      .expect(200);

    const secondCookie = extractRefreshCookie(refreshed.headers['set-cookie']);
    expect(secondCookie).toBeDefined();
    expect(secondCookie).not.toBe(firstCookie);

    // Presenting old revoked refresh token triggers reuse detection & revokes family!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookie!)
      .expect(401);

    // The rotated token from the same compromised family must now also fail!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', secondCookie!)
      .expect(401);
  });

  it('rejects duplicate registration and invalid login credentials', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Duplicate Alice',
        email: 'alice@example.com',
        password: 'Password123',
        acceptTerms: true,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'alice@example.com',
        password: 'WrongPassword1',
      })
      .expect(401);
  });

  it('enforces user isolation, onboarding, consents, export, and GDPR deletion', async () => {
    // Login as Alice
    const aliceLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'Password123' })
      .expect(200);
    const aliceToken = aliceLogin.body.data.accessToken as string;

    // Register Bob
    const bobReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Bob Lifter',
        email: 'bob@example.com',
        password: 'Password123',
        acceptTerms: true,
      })
      .expect(201);
    const bobToken = bobReg.body.data.accessToken as string;

    // Alice completes onboarding (without sensitiveHealthFields consent first)
    const onboard = await request(app.getHttpServer())
      .post('/api/v1/health/onboarding')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        profile: {
          name: 'Alice Runner',
          dateOfBirth: '1995-05-20',
          biologicalSex: 'female',
          heightCm: 165,
          currentWeightKg: 68,
          targetWeightKg: 60,
          dietaryPreference: 'vegetarian',
          foodAllergies: ['peanut'],
          activityLevel: 'moderately_active',
          preferredCuisines: ['odisha', 'south_indian'],
          goals: ['weight_loss', 'balanced_nutrition'],
          pregnancyOrNursing: true,
          timezone: 'Asia/Kolkata',
          units: 'metric',
        },
        consents: {
          aiProcessing: true,
          sensitiveHealthFields: false,
        },
      })
      .expect(201);

    // pregnancyOrNursing must NOT be stored without sensitiveHealthFields consent
    expect(onboard.body.data.pregnancyOrNursing).toBeUndefined();
    expect(onboard.body.data.preferredCuisines).toContain('odisha');

    // Bob's profile must remain null (strict isolation)
    const bobProfile = await request(app.getHttpServer())
      .get('/api/v1/health/profile')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobProfile.body.data).toBeNull();

    // Bob cannot revoke Alice's session
    const aliceSessions = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    const aliceSid = aliceSessions.body.data[0].id as string;

    await request(app.getHttpServer())
      .delete(`/api/v1/auth/sessions/${aliceSid}`)
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(404);

    // Alice exports data
    const exportRes = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exportRes.body.data.account.email).toBe('alice@example.com');
    expect(exportRes.body.data.healthProfile.currentWeightKg).toBe(68);

    // Suspended user is blocked
    await userModel.updateOne({ email: 'bob@example.com' }, { $set: { status: 'suspended' } });
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(403);

    // Alice deletes her account
    await request(app.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(401);
  });
});
