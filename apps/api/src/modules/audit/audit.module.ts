import { Global, Injectable, Module } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { redactSensitive } from '../../common/security.util';
import { AuditLog, AuditLogDocument, AuditLogSchema } from './audit-log.schema';

export interface RecordAuditParams {
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipPrefix?: string;
  correlationId?: string;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  async record(params: RecordAuditParams): Promise<void> {
    await this.auditModel.create({
      actorUserId: params.actorUserId ? new Types.ObjectId(params.actorUserId) : null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      metadataRedacted: redactSensitive(params.metadata ?? {}),
      ipPrefix: params.ipPrefix ?? 'unknown',
      correlationId: params.correlationId ?? 'unknown',
    });
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }])],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
