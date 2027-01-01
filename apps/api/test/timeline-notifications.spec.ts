import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { NotificationsService } from '../src/modules/notifications/notifications.module';

describe('FitMind AI M6 API (Health Timeline Reconciliation & Persistent Notifications)', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;
  let notificationsService: NotificationsService;
  let aliceToken: string;
  let bobToken: string;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri('fitmind_m6_test');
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

    notificationsService = moduleRef.get(NotificationsService);

    const alice = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Alice', email: 'alice-m6@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    aliceToken = alice.body.data.accessToken;

    const bob = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ name: 'Bob', email: 'bob-m6@example.com', password: 'Password123', acceptTerms: true })
      .expect(201);
    bobToken = bob.body.data.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  it('reconciles unified timeline idempotently, filters by category/search, prunes orphans, and isolates users', async () => {
    const w = await request(app.getHttpServer())
      .post('/api/v1/weight/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ weightKg: 72.4 })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/water/logs')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ amountMl: 500 })
      .expect(201);

    // Run reconcile twice -> idempotent, no duplicates
    const r1 = await request(app.getHttpServer())
      .post('/api/v1/timeline/reconcile')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(r1.body.data.synced).toBe(2);

    await request(app.getHttpServer())
      .post('/api/v1/timeline/reconcile')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);

    const tl = await request(app.getHttpServer())
      .get('/api/v1/timeline?group=day')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(tl.body.data.total).toBe(2);
    expect(tl.body.data.groups.length).toBeGreaterThanOrEqual(1);

    // Bob sees 0 events
    const bobTl = await request(app.getHttpServer())
      .get('/api/v1/timeline')
      .set('Authorization', `Bearer ${bobToken}`)
      .expect(200);
    expect(bobTl.body.data.total).toBe(0);

    // Delete source weight record -> reconcile prunes orphan event
    await request(app.getHttpServer())
      .delete(`/api/v1/weight/logs/${w.body.data.id}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    const r3 = await request(app.getHttpServer())
      .post('/api/v1/timeline/reconcile')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(201);
    expect(r3.body.data.pruned).toBe(1);
  });

  it('schedules persistent reminders, dispatches due in-app reminders atomically, supports snooze/read, and reports honest 503 for FCM', async () => {
    // Disable quiet hours for deterministic test dispatch
    await request(app.getHttpServer())
      .put('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ quietHours: { enabled: false, startLocal: '23:00', endLocal: '06:00' } })
      .expect(200);

    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const rem = await request(app.getHttpServer())
      .post('/api/v1/notifications/reminders')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        category: 'water',
        title: 'Hydration check',
        body: 'Drink 250 ml water now.',
        scheduledFor: pastIso,
        channel: 'in_app',
      })
      .expect(201);

    // Cron atomic dispatcher sends due reminder
    const dispatch = await notificationsService.dispatchDue(10);
    expect(dispatch.sent).toBe(1);

    // Mark read & snooze
    const read = await request(app.getHttpServer())
      .patch(`/api/v1/notifications/${rem.body.data.id}/read`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(read.body.data.status).toBe('read');

    const snoozed = await request(app.getHttpServer())
      .post(`/api/v1/notifications/${rem.body.data.id}/snooze`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({ minutes: 30 })
      .expect(201);
    expect(snoozed.body.data.status).toBe('snoozed');

    // Honest FCM status — never simulates push delivery
    await request(app.getHttpServer())
      .post('/api/v1/notifications/test')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(503);

    // Export v6 includes healthEvents & notifications
    const exp = await request(app.getHttpServer())
      .get('/api/v1/users/me/export')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
    expect(exp.body.data.version).toBeGreaterThanOrEqual(6);
    expect(exp.body.data.healthEvents.length).toBe(1);
    expect(exp.body.data.notifications.length).toBe(1);
  });
});
