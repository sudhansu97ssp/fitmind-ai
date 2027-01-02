import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';

describe('Advanced Platform Enhancement Phase 6 (Private Storage Provider & Validation)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let token: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_phase6_test');
    process.env.JWT_ACCESS_SECRET = 'test-jwt-secret-key-at-least-32-chars-long!!';
    process.env.COOKIE_SECRET = 'test-cookie-secret-key-at-least-32-chars-long';
    process.env.COOKIE_SECURE = 'false';
    process.env.EMAIL_PROVIDER = 'console';
    process.env.SWAGGER_ENABLED = 'false';
    process.env.THROTTLE_LIMIT = '1000';
    delete process.env.S3_BUCKET;
    delete process.env.CLOUDINARY_CLOUD_NAME;

    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser(process.env.COOKIE_SECRET));
    await app.init();

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice P6', email: 'alice-p6@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    token = res.body.data.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('reports honest storage capabilities and enforces MIME/size limits before returning 503', async () => {
    const caps = await request(app.getHttpServer())
      .get('/api/v1/storage/capabilities')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(caps.body.data.configured).toBe(false);
    expect(caps.body.data.provider).toBe('none');
    expect(caps.body.data.categories.health_document.allowedMimeTypes).toContain('application/pdf');

    // Disallowed MIME strictly rejected
    await request(app.getHttpServer())
      .post('/api/v1/storage/presign-upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'progress_photo', mimeType: 'application/x-msdownload', sizeBytes: 1024 })
      .expect(400);

    // Oversized file strictly rejected
    await request(app.getHttpServer())
      .post('/api/v1/storage/presign-upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'health_document', mimeType: 'application/pdf', sizeBytes: 50 * 1024 * 1024 })
      .expect(400);

    // Valid file returns honest 503 when credentials are not configured
    await request(app.getHttpServer())
      .post('/api/v1/storage/presign-upload')
      .set('Authorization', `Bearer ${token}`)
      .send({ category: 'progress_photo', mimeType: 'image/jpeg', sizeBytes: 1024 * 500 })
      .expect(503);
  });
});
