import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection } from 'mongoose';
import { Roles } from '../../common/decorators';

@Injectable()
export class AiObservabilityService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async getOverview() {
    const [byFeature, byModel, totals, toolStats] = await Promise.all([
      this.connection
        .collection('ai_usage_logs')
        .aggregate([
          {
            $group: {
              _id: '$feature',
              requests: { $sum: 1 },
              errors: { $sum: { $cond: [{ $ne: ['$status', 'ok'] }, 1, 0] } },
              avgLatencyMs: { $avg: '$latencyMs' },
              totalTokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
              estimatedCostUsd: { $sum: '$estimatedCostUsd' },
            },
          },
          { $sort: { requests: -1 } },
        ])
        .toArray(),
      this.connection
        .collection('ai_usage_logs')
        .aggregate([
          {
            $group: {
              _id: '$model',
              requests: { $sum: 1 },
              totalTokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
              estimatedCostUsd: { $sum: '$estimatedCostUsd' },
            },
          },
          { $sort: { requests: -1 } },
        ])
        .toArray(),
      this.connection
        .collection('ai_usage_logs')
        .aggregate([
          {
            $group: {
              _id: null,
              requests: { $sum: 1 },
              failures: { $sum: { $cond: [{ $ne: ['$status', 'ok'] }, 1, 0] } },
              avgLatencyMs: { $avg: '$latencyMs' },
              totalTokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
              estimatedCostUsd: { $sum: '$estimatedCostUsd' },
            },
          },
        ])
        .toArray(),
      this.connection
        .collection('ai_execution_records')
        .aggregate([
          {
            $group: {
              _id: { toolName: '$toolName', status: '$status' },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1 } },
        ])
        .toArray(),
    ]);

    const t = totals[0] ?? { requests: 0, failures: 0, avgLatencyMs: 0, totalTokens: 0, estimatedCostUsd: 0 };
    const blockedConfirmations = toolStats
      .filter((s) => s._id?.status === 'blocked_confirmation')
      .reduce((sum, s) => sum + Number(s.count ?? 0), 0);

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalRequests: t.requests,
        failures: t.failures,
        errorRatePct: t.requests > 0 ? Math.round((t.failures / t.requests) * 1000) / 10 : 0,
        avgLatencyMs: Math.round(t.avgLatencyMs ?? 0),
        totalTokens: t.totalTokens,
        estimatedCostUsd: Number((t.estimatedCostUsd ?? 0).toFixed(6)),
        blockedConfirmations,
      },
      byFeature: byFeature.map((f) => ({
        feature: f._id,
        requests: f.requests,
        errors: f.errors,
        avgLatencyMs: Math.round(f.avgLatencyMs ?? 0),
        totalTokens: f.totalTokens,
        estimatedCostUsd: Number((f.estimatedCostUsd ?? 0).toFixed(6)),
      })),
      byModel: byModel.map((m) => ({
        model: m._id,
        requests: m.requests,
        totalTokens: m.totalTokens,
        estimatedCostUsd: Number((m.estimatedCostUsd ?? 0).toFixed(6)),
      })),
      toolExecutions: toolStats.map((s) => ({
        toolName: s._id?.toolName,
        status: s._id?.status,
        count: s.count,
      })),
    };
  }
}

@ApiTags('Admin — AI Observability & Evaluation')
@ApiBearerAuth()
@Roles('admin')
@Controller('api/v1/admin/ai-observability')
export class AiObservabilityController {
  constructor(private readonly service: AiObservabilityService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Admin-only AI token, cost, latency, failure, and tool safety observability' })
  overview() {
    return this.service.getOverview();
  }
}

@Module({
  controllers: [AiObservabilityController],
  providers: [AiObservabilityService],
})
export class AiObservabilityModule {}
