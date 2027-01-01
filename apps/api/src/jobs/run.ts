import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { NotificationsService } from '../modules/notifications/notifications.module';
import { OutboxService } from '../modules/outbox/outbox.module';
import { TimelineService } from '../modules/timeline/timeline.module';

/**
 * Standalone CLI runner for Render Cron Jobs (no exposed HTTP cron routes needed).
 * Usage: node apps/api/dist/jobs/run.js <outbox-dispatch|notifications-dispatch>
 */
async function runJob() {
  const jobName = process.argv[2];
  const logger = new Logger('CronJobRunner');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    if (jobName === 'outbox-dispatch') {
      const outbox = app.get(OutboxService);
      const timeline = app.get(TimelineService);
      const events = await outbox.claimNextBatch(25);
      for (const evt of events) {
        try {
          await timeline.reconcileUserTimeline(evt.userId.toString());
          await outbox.markDone(evt._id);
        } catch (err) {
          await outbox.markFailed(evt, err instanceof Error ? err.message : 'Outbox failed');
        }
      }
      logger.log(`outbox-dispatch processed ${events.length} event(s).`);
    } else if (jobName === 'notifications-dispatch') {
      const notifications = app.get(NotificationsService);
      const result = await notifications.dispatchDue(25);
      logger.log(`notifications-dispatch result: ${JSON.stringify(result)}`);
    } else {
      throw new Error(`Unknown cron job name: "${jobName}"`);
    }
  } finally {
    await app.close();
  }
}

runJob().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Cron job failed:', err);
  process.exit(1);
});
