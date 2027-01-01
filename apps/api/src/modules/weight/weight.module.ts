import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthModule } from '../health';
import {
  BodyMeasurement,
  BodyMeasurementSchema,
} from './schemas/body-measurement.schema';
import { WeightLog, WeightLogSchema } from './schemas/weight-log.schema';
import { WeightController } from './weight.controller';
import { WeightService } from './weight.service';

@Module({
  imports: [
    HealthModule,
    MongooseModule.forFeature([
      { name: WeightLog.name, schema: WeightLogSchema },
      { name: BodyMeasurement.name, schema: BodyMeasurementSchema },
    ]),
  ],
  controllers: [WeightController],
  providers: [WeightService],
  exports: [MongooseModule, WeightService],
})
export class WeightModule {}
