import { Controller, Get, HttpCode, HttpStatus, ServiceUnavailableException, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Public } from '../common/decorators';

@ApiTags('Health')
@Controller('api')
export class HealthCheckController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Public()
  @Get('health')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Liveness probe' })
  live() {
    return {
      status: 'ok',
      service: 'fitmind-api',
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking MongoDB connectivity' })
  ready() {
    const isConnected = this.connection.readyState === 1;
    if (!isConnected) {
      throw new ServiceUnavailableException({
        code: 'DB_NOT_READY',
        message: 'MongoDB connection is not ready',
      });
    }
    return {
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  controllers: [HealthCheckController],
})
export class HealthCheckModule {}
