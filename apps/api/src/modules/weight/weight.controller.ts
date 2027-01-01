import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createBodyMeasurementSchema,
  createWeightLogSchema,
  updateWeightLogSchema,
  type CreateBodyMeasurementInput,
  type CreateWeightLogInput,
  type UpdateWeightLogInput,
} from '@fitmind/shared';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { getIpPrefix } from '../../common/security.util';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { WeightService } from './weight.service';

@ApiTags('Weight & Body Measurements')
@ApiBearerAuth()
@Controller('api/v1/weight')
export class WeightController {
  constructor(private readonly weightService: WeightService) {}

  @Get('logs')
  @ApiOperation({ summary: 'List historical weight logs (newest first)' })
  listLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 120;
    return this.weightService.listLogs(user.id, Number.isFinite(parsed) ? parsed : 120);
  }

  @Post('logs')
  @ApiOperation({ summary: 'Create a new weight entry' })
  createLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWeightLogSchema)) body: CreateWeightLogInput,
    @Req() req: RequestWithContext,
  ) {
    return this.weightService.createLog(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Patch('logs/:id')
  @ApiOperation({ summary: 'Edit a weight entry owned by current user' })
  updateLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateWeightLogSchema)) body: UpdateWeightLogInput,
  ) {
    return this.weightService.updateLog(user.id, id, body);
  }

  @Delete('logs/:id')
  @ApiOperation({ summary: 'Delete a weight entry owned by current user' })
  deleteLog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.weightService.deleteLog(user.id, id);
  }

  @Get('summary')
  @ApiOperation({
    summary: 'Get trend-based weight summary, weekly/monthly averages, plateau analysis & conservative scenarios',
  })
  getSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.weightService.getSummary(user.id);
  }

  @Get('measurements')
  @ApiOperation({ summary: 'List body measurement history' })
  listMeasurements(@CurrentUser() user: AuthenticatedUser) {
    return this.weightService.listMeasurements(user.id);
  }

  @Post('measurements')
  @ApiOperation({ summary: 'Log new body measurements' })
  createMeasurement(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBodyMeasurementSchema))
    body: CreateBodyMeasurementInput,
  ) {
    return this.weightService.createMeasurement(user.id, body);
  }

  @Delete('measurements/:id')
  @ApiOperation({ summary: 'Delete a body measurement record owned by current user' })
  deleteMeasurement(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.weightService.deleteMeasurement(user.id, id);
  }

  @Post('photos')
  @ApiOperation({ summary: 'Upload progress photo (requires private object storage)' })
  uploadPhoto() {
    return this.weightService.getPhotoUploadStatus();
  }
}
