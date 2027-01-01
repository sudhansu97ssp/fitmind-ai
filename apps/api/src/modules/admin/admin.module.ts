import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Req,
  Module,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Connection, Model } from 'mongoose';
import { CurrentUser, Roles, type AuthenticatedUser } from '../../common/decorators';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { getIpPrefix } from '../../common/security.util';
import { AuditService } from '../audit/audit.module';
import { User, UserDocument } from '../users/schemas/user.schema';

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async getOverview() {
    const [totalUsers, activeUsers, suspendedUsers, foodCatalogCount, aiAgg, notifAgg] =
      await Promise.all([
        this.userModel.countDocuments(),
        this.userModel.countDocuments({ status: 'active' }),
        this.userModel.countDocuments({ status: 'suspended' }),
        this.connection.collection('food_items').countDocuments(),
        this.connection
          .collection('ai_usage_logs')
          .aggregate<{ calls: number; tokens: number; cost: number }>([
            {
              $group: {
                _id: null,
                calls: { $sum: 1 },
                tokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
                cost: { $sum: '$estimatedCostUsd' },
              },
            },
          ])
          .toArray(),
        this.connection
          .collection('notifications')
          .aggregate<{ _id: string; count: number }>([
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ])
          .toArray(),
      ]);

    const notificationStats: Record<string, number> = {};
    for (const row of notifAgg) notificationStats[row._id] = row.count;

    return {
      database: this.connection.readyState === 1 ? 'connected' : 'disconnected',
      users: { total: totalUsers, active: activeUsers, suspended: suspendedUsers },
      foodCatalogCount,
      ai: {
        totalCalls: aiAgg[0]?.calls ?? 0,
        totalTokens: aiAgg[0]?.tokens ?? 0,
        estimatedCostUsd: Number((aiAgg[0]?.cost ?? 0).toFixed(5)),
      },
      notifications: notificationStats,
      uptimeSec: Math.floor(process.uptime()),
    };
  }

  async listUsers() {
    const users = await this.userModel
      .find()
      .select('name email role status planTier emailVerifiedAt onboardingCompleted lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      planTier: u.planTier,
      emailVerified: Boolean(u.emailVerifiedAt),
      onboardingCompleted: Boolean(u.onboardingCompleted),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt?.toISOString() ?? null,
    }));
  }

  async setUserStatus(
    actorId: string,
    targetId: string,
    status: string,
    meta: { ipPrefix: string; correlationId: string },
  ) {
    if (!['active', 'suspended'].includes(status)) {
      throw new BadRequestException('Status must be active or suspended');
    }
    const updated = await this.userModel
      .findByIdAndUpdate(targetId, { $set: { status } }, { new: true })
      .select('email status role');
    if (!updated) throw new NotFoundException('User not found');

    await this.audit.record({
      actorUserId: actorId,
      action: 'admin.user_status_changed',
      resourceType: 'User',
      resourceId: targetId,
      metadata: { status },
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return { id: updated._id.toString(), email: updated.email, status: updated.status };
  }

  async getAiUsageBreakdown() {
    return this.connection
      .collection('ai_usage_logs')
      .aggregate([
        {
          $group: {
            _id: { feature: '$feature', model: '$model', status: '$status' },
            calls: { $sum: 1 },
            inputTokens: { $sum: '$inputTokens' },
            outputTokens: { $sum: '$outputTokens' },
            estimatedCostUsd: { $sum: '$estimatedCostUsd' },
          },
        },
        { $sort: { calls: -1 } },
      ])
      .toArray();
  }

  async getAuditLogs() {
    const logs = await this.connection
      .collection('audit_logs')
      .find()
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();
    return logs.map((l) => ({
      id: l._id.toString(),
      action: l.action,
      resourceType: l.resourceType,
      resourceId: l.resourceId,
      ipPrefix: l.ipPrefix,
      createdAt: l.createdAt,
    }));
  }
}

@ApiTags('Admin Console')
@ApiBearerAuth()
@Roles('admin')
@Controller('api/v1/admin')
export class AdminController {
  constructor(private readonly service: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'System, user, AI, and notification overview (Admin only)' })
  overview() {
    return this.service.getOverview();
  }

  @Get('users')
  users() {
    return this.service.listUsers();
  }

  @Patch('users/:id/status')
  setStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body('status') status: string,
    @Req() req: RequestWithContext,
  ) {
    return this.service.setUserStatus(actor.id, id, status, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Get('ai-usage')
  aiUsage() {
    return this.service.getAiUsageBreakdown();
  }

  @Get('audit-logs')
  auditLogs() {
    return this.service.getAuditLogs();
  }
}

@Module({
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
