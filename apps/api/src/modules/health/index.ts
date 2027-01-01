import { Module } from '@nestjs/common';
import { HealthProfileController, HealthProfileService } from './health.module';

@Module({
  controllers: [HealthProfileController],
  providers: [HealthProfileService],
  exports: [HealthProfileService],
})
export class HealthModule {}
