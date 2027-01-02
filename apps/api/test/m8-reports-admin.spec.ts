import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { Model } from 'mongoose';
import request from 'supertest';
import { User, UserDocument } from '../src/modules/users/schemas/user.schema';

describe('FitMind AI M8 API (Reports, CSV/PDF Exports & Admin RBAC)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let userModel: Model<UserDocument>;
  let userToken: string;
  let adminToken: string;
  let userId: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_m8_test');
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

    const u = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Regular User', email: 'user-m8@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    userToken = u.body.data.accessToken;
    userId = u.body.data.user.id;

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Admin User', email: 'admin-m8@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    await userModel.updateOne({ email: 'admin-m8@example.com' }, { $set: { role: 'admin' } });

    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin-m8@example.com', password: 'Password123' })
      .expect(200);
    adminToken = adminLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('serves real daily/weekly/monthly analytics and valid CSV + PDF exports', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/water/logs')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ amountMl: 750 })
      .expect(201);

    const daily = await request(app.getHttpServer())
      .get('/api/v1/analytics/daily')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(daily.body.data.waterMl).toBe(750);

    const weekly = await request(app.getHttpServer())
      .get('/api/v1/analytics/weekly')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(weekly.body.data.rangeDays).toBe(7);

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/export/csv?days=7')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    expect(csvRes.text).toContain('date,calories_kcal,protein_g,carbs_g,fat_g,water_ml');

    const pdfRes = await request(app.getHttpServer())
      .get('/api/v1/reports/export/pdf?days=7')
      .set('Authorization', `Bearer ${userToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const pdfText = (pdfRes.body as Buffer).toString('utf8');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('/Count 2'); // multi-page executive summary + detailed tables
    expect(pdfText).toContain('Regular User');
    expect(pdfText).toContain('MEMBER PROFILE');
    expect(pdfText).toContain('DAILY HEALTH LOG BREAKDOWN');
    expect(pdfText).toContain('DATA INTEGRITY');
    expect(pdfText).toContain('Page 1 of 2');
    expect(pdfText).toContain('%%EOF');
  });

  it('enforces strict RBAC on Admin endpoints and audits user status changes', async () => {
    // Non-admin strictly denied
    await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    // Admin allowed
    const overview = await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(overview.body.data.users.total).toBe(2);

    // Admin suspends user -> audited
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${userId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended' })
      .expect(200);

    // Suspended user is immediately blocked
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    const audits = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(audits.body.data.some((a: { action: string }) => a.action === 'admin.user_status_changed')).toBe(true);
  });
});
