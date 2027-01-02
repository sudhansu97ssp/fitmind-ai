import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv, type EnvConfig } from './config/env.config';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { CorrelationIdMiddleware } from './common/correlation-id.middleware';
import { ResponseEnvelopeInterceptor } from './common/response-envelope.interceptor';
import { HealthCheckModule } from './health-check/health-check.module';
import { EmailModule } from './providers/email/email.module';
import { AiModule } from './providers/ai/ai.module';
import { PushModule } from './providers/notifications/push.module';
import { StorageModule } from './providers/storage/storage.module';
import { AuditModule } from './modules/audit/audit.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health';
import { WeightModule } from './modules/weight/weight.module';
import { FoodModule } from './modules/food/food.module';
import { WaterModule } from './modules/water/water.module';
import { DietModule } from './modules/diet/diet.module';
import { AiCoachModule } from './modules/ai-coach/ai-coach.module';
import { OrchestratorModule } from './modules/orchestrator/orchestrator.module';
import { VoiceModule } from './modules/voice/voice.module';
import { FoodRecognitionModule } from './modules/food-recognition/food-recognition.module';
import { TimelineModule } from './modules/timeline/timeline.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { MovementModule } from './modules/activity/activity.module';
import { HabitsJournalModule } from './modules/habits-journal/habits-journal.module';
import { GroceryModule } from './modules/grocery/grocery.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AdminModule } from './modules/admin/admin.module';
import { DigitalTwinModule } from './modules/digital-twin/digital-twin.module';
import { SimulationsModule } from './modules/simulations/simulations.module';
import { ProactiveAssistantModule } from './modules/proactive-assistant/proactive-assistant.module';
import { PatternsModule } from './modules/patterns/patterns.module';
import { PantryModule } from './modules/pantry/pantry.module';
import { RestaurantModule } from './modules/restaurant/restaurant.module';
import { RecoveryModule } from './modules/recovery/recovery.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { SocialModule } from './modules/social/social.module';
import { WorkoutFormModule } from './modules/workout-form/workout-form.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { AiCoreModule } from './modules/ai-core/ai-core.module';
import { ScorecardModule } from './modules/scorecard/scorecard.module';
import { AiMemoryModule } from './modules/ai-memory/ai-memory.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { AiObservabilityModule } from './modules/ai-eval/ai-eval.module';
import { JwtAuthGuard, RolesGuard } from './modules/auth/guards/auth.guards';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env'],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        autoIndex: config.get('NODE_ENV', { infer: true }) !== 'production',
        serverSelectionTimeoutMS: 8000,
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) => [
        {
          ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
          limit: config.get('THROTTLE_LIMIT', { infer: true }),
        },
      ],
    }),
    EmailModule,
    AiModule,
    PushModule,
    StorageModule,
    AuditModule,
    OutboxModule,
    UsersModule,
    HealthCheckModule,
    AuthModule,
    HealthModule,
    WeightModule,
    FoodModule,
    WaterModule,
    DietModule,
    AiCoachModule,
    OrchestratorModule,
    VoiceModule,
    FoodRecognitionModule,
    TimelineModule,
    NotificationsModule,
    MovementModule,
    HabitsJournalModule,
    GroceryModule,
    DocumentsModule,
    ReportsModule,
    AdminModule,
    DigitalTwinModule,
    SimulationsModule,
    ProactiveAssistantModule,
    PatternsModule,
    PantryModule,
    RestaurantModule,
    RecoveryModule,
    CalendarModule,
    SocialModule,
    WorkoutFormModule,
    MetricsModule,
    AiCoreModule,
    ScorecardModule,
    AiMemoryModule,
    WorkflowsModule,
    AiObservabilityModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
