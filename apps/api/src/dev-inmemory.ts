import 'reflect-metadata';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { MongoMemoryServer } from 'mongodb-memory-server';

function loadLocalEnv() {
  const envPath = resolve(__dirname, '../.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

/**
 * Local development runner using an ephemeral MongoDB instance ONLY when
 * MONGODB_URI is not yet configured. Strictly blocked in production.
 */
async function startDev() {
  loadLocalEnv();

  if (process.env.NODE_ENV === 'production') {
    throw new Error('dev-inmemory runner MUST NOT be used in production');
  }

  const logger = new Logger('DevInMemory');
  let mongod: MongoMemoryServer | undefined;

  const existingUri = process.env.MONGODB_URI ?? '';
  const isPlaceholder = !existingUri || /<username>|<password>|<cluster>/i.test(existingUri);
  if (isPlaceholder) {
    // Also check root .env in case user copied .env.example with placeholders
    mongod = await MongoMemoryServer.create({
      instance: { launchTimeout: 30000 },
    });
    process.env.MONGODB_URI = mongod.getUri('fitmind_dev');
    logger.warn(
      'MONGODB_URI not set (or still contains placeholder values) — running local ephemeral MongoDB (data resets on restart). Add your real MongoDB Atlas URI to apps/api/.env or root .env.',
    );
  }

  process.env.NODE_ENV = process.env.NODE_ENV ?? 'development';
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ?? 'local-dev-jwt-secret-change-in-production-32b';
  process.env.COOKIE_SECRET =
    process.env.COOKIE_SECRET ?? 'local-dev-cookie-secret-change-in-production-32b';
  process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
  process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:5173';
  process.env.FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  process.env.PORT = process.env.PORT ?? '4000';
  process.env.HOST = process.env.HOST ?? '0.0.0.0';

  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });

  app.use(helmet());
  app.use(cookieParser(process.env.COOKIE_SECRET));
  app.enableCors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id'],
  });
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('FitMind AI API (Local Dev)')
    .setDescription('Personal Health, Nutrition & Weight Management Platform — REST API v1')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swaggerConfig));

  const port = Number(process.env.PORT);
  await app.listen(port, process.env.HOST);
  logger.log(
    `FitMind AI API ready on http://localhost:${port} (Gemini key configured: ${Boolean(process.env.GEMINI_API_KEY)})`,
  );

  const shutdown = async () => {
    await app.close();
    if (mongod) await mongod.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startDev().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Dev server startup error:', err);
  process.exit(1);
});
