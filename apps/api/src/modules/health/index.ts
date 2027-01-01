import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthCalculationService } from './health-calculation.service';
import { HealthProfileController, HealthProfileService } from './health.module';
import {
  HealthCalculationSnapshot,
  HealthCalculationSnapshotSchema,
} from './schemas/health-calculation-snapshot.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      {
        name: HealthCalculationSnapshot.name,
        schema: HealthCalculationSnapshotSchema,
      },
    ]),
  ],
  controllers: [HealthProfileController],
  providers: [HealthProfileService, HealthCalculationService],
  exports: [HealthProfileService, HealthCalculationService, MongooseModule],
})
export class HealthModule {}
