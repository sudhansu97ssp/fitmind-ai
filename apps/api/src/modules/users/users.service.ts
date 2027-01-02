import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, Model, Types } from 'mongoose';
import type {
  AuthUserDto,
  Consents,
  UpdateConsentsInput,
  UpdateUserInput,
} from '@fitmind/shared';
import { User, UserDocument } from './schemas/user.schema';
import {
  HealthProfile,
  HealthProfileDocument,
} from '../health/schemas/health-profile.schema';
import { AuditService } from '../audit/audit.module';

export function toAuthUserDto(user: UserDocument): AuthUserDto {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    planTier: user.planTier,
    emailVerified: Boolean(user.emailVerifiedAt),
    onboardingCompleted: Boolean(user.onboardingCompleted),
    consents: {
      aiProcessing: Boolean(user.consents?.aiProcessing),
      healthDocs: Boolean(user.consents?.healthDocs),
      photoStorage: Boolean(user.consents?.photoStorage),
      sensitiveHealthFields: Boolean(user.consents?.sensitiveHealthFields),
      marketing: Boolean(user.consents?.marketing),
    },
    createdAt: user.createdAt?.toISOString() ?? new Date().toISOString(),
    lastLoginAt: user.lastLoginAt?.toISOString(),
  };
}

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(HealthProfile.name)
    private readonly profileModel: Model<HealthProfileDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async getMe(userId: string): Promise<AuthUserDto> {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');
    return toAuthUserDto(user);
  }

  async updateMe(
    userId: string,
    input: UpdateUserInput,
    meta: { ipPrefix: string; correlationId: string },
  ): Promise<AuthUserDto> {
    const user = await this.userModel.findByIdAndUpdate(
      userId,
      { $set: input },
      { new: true, runValidators: true },
    );
    if (!user) throw new NotFoundException('User not found');

    if (input.name) {
      await this.profileModel.updateOne(
        { userId: new Types.ObjectId(userId) },
        { $set: { name: input.name } },
      );
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'user.profile_updated',
      resourceType: 'User',
      resourceId: userId,
      metadata: { fields: Object.keys(input) },
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return toAuthUserDto(user);
  }

  async getConsents(userId: string): Promise<Consents> {
    const user = await this.userModel.findById(userId).select('consents');
    if (!user) throw new NotFoundException('User not found');
    return toAuthUserDto(user).consents;
  }

  async updateConsents(
    userId: string,
    input: UpdateConsentsInput,
    meta: { ipPrefix: string; correlationId: string },
  ): Promise<Consents> {
    const setObj: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === 'boolean') {
        setObj[`consents.${k}`] = v;
      }
    }

    const user = await this.userModel.findByIdAndUpdate(
      userId,
      { $set: setObj },
      { new: true },
    );
    if (!user) throw new NotFoundException('User not found');

    // If user revokes sensitive health fields consent, remove optional sensitive field
    if (input.sensitiveHealthFields === false) {
      await this.profileModel.updateOne(
        { userId: new Types.ObjectId(userId) },
        { $unset: { pregnancyOrNursing: '' } },
      );
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'user.consents_updated',
      resourceType: 'User',
      resourceId: userId,
      metadata: { changes: input },
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return toAuthUserDto(user).consents;
  }

  async exportMyData(
    userId: string,
    meta: { ipPrefix: string; correlationId: string },
  ) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    const oid = new Types.ObjectId(userId);
    const [
      profile,
      weightLogs,
      bodyMeasurements,
      calcSnapshots,
      foodLogs,
      waterLogs,
      mealPlans,
      aiConversations,
      aiRecommendations,
      voiceLogs,
      foodRecognitionJobs,
      healthEvents,
      notifications,
      activityLogs,
      workouts,
      sleepLogs,
      habits,
      journalEntries,
      groceryItems,
      recipes,
      healthDocuments,
      digitalTwinSnapshots,
      healthScenarios,
      proactiveAlerts,
      healthPatternInsights,
      pantryItems,
      pantryTransactions,
      restaurantMeals,
      recoveryAssessments,
      calendarConnections,
      calendarEvents,
      groupMemberships,
      challengeParticipants,
      challengeProgress,
      workoutFormAnalyses,
      healthObservations,
      aiExecutionRecords,
      aiMemoryItems,
      aiWorkflowRuns,
    ] = await Promise.all([
      this.profileModel.findOne({ userId: oid }).lean(),
      this.connection.collection('weight_logs').find({ userId: oid }).sort({ loggedAt: -1 }).toArray(),
      this.connection.collection('body_measurements').find({ userId: oid }).sort({ recordedAt: -1 }).toArray(),
      this.connection.collection('health_calculation_snapshots').find({ userId: oid }).sort({ calculatedAt: -1 }).toArray(),
      this.connection.collection('food_logs').find({ userId: oid }).sort({ loggedAt: -1 }).toArray(),
      this.connection.collection('water_logs').find({ userId: oid }).sort({ loggedAt: -1 }).toArray(),
      this.connection.collection('meal_plans').find({ userId: oid }).sort({ createdAt: -1 }).toArray(),
      this.connection.collection('ai_conversations').find({ userId: oid }).sort({ lastMessageAt: -1 }).toArray(),
      this.connection.collection('ai_recommendations').find({ userId: oid }).sort({ generatedAt: -1 }).toArray(),
      this.connection.collection('voice_logs').find({ userId: oid }).sort({ createdAt: -1 }).toArray(),
      this.connection.collection('food_recognition_jobs').find({ userId: oid }).sort({ createdAt: -1 }).toArray(),
      this.connection.collection('health_events').find({ userId: oid }).sort({ occurredAt: -1 }).toArray(),
      this.connection.collection('notifications').find({ userId: oid }).sort({ scheduledFor: -1 }).toArray(),
      this.connection.collection('activity_logs').find({ userId: oid }).toArray(),
      this.connection.collection('workouts').find({ userId: oid }).toArray(),
      this.connection.collection('sleep_logs').find({ userId: oid }).toArray(),
      this.connection.collection('habits').find({ userId: oid }).toArray(),
      this.connection.collection('health_journals').find({ userId: oid }).toArray(),
      this.connection.collection('grocery_items').find({ userId: oid }).toArray(),
      this.connection.collection('recipes').find({ userId: oid }).toArray(),
      this.connection.collection('health_documents').find({ userId: oid }).toArray(),
      this.connection.collection('digital_twin_snapshots').find({ userId: oid }).toArray(),
      this.connection.collection('health_scenarios').find({ userId: oid }).toArray(),
      this.connection.collection('proactive_alerts').find({ userId: oid }).toArray(),
      this.connection.collection('health_pattern_insights').find({ userId: oid }).toArray(),
      this.connection.collection('pantry_items').find({ userId: oid }).toArray(),
      this.connection.collection('pantry_transactions').find({ userId: oid }).toArray(),
      this.connection.collection('restaurant_meals').find({ userId: oid }).toArray(),
      this.connection.collection('recovery_assessments').find({ userId: oid }).toArray(),
      this.connection.collection('calendar_connections').find({ userId: oid }).toArray(),
      this.connection.collection('calendar_events').find({ userId: oid }).toArray(),
      this.connection.collection('group_memberships').find({ userId: oid }).toArray(),
      this.connection.collection('challenge_participants').find({ userId: oid }).toArray(),
      this.connection.collection('challenge_progress').find({ userId: oid }).toArray(),
      this.connection.collection('workout_form_analyses').find({ userId: oid }).toArray(),
      this.connection.collection('health_observations').find({ userId: oid }).toArray(),
      this.connection.collection('ai_execution_records').find({ userId: oid }).toArray(),
      this.connection.collection('user_ai_context').find({ userId: oid }).toArray(),
      this.connection.collection('ai_workflow_runs').find({ userId: oid }).toArray(),
    ]);

    await this.audit.record({
      actorUserId: userId,
      action: 'user.data_exported',
      resourceType: 'User',
      resourceId: userId,
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return {
      exportedAt: new Date().toISOString(),
      version: 11,
      account: toAuthUserDto(user),
      healthProfile: profile
        ? { ...profile, _id: profile._id.toString(), userId: profile.userId.toString() }
        : null,
      weightLogs,
      bodyMeasurements,
      calculationHistory: calcSnapshots,
      foodLogs,
      waterLogs,
      mealPlans,
      aiConversations,
      aiRecommendations,
      voiceLogs,
      foodRecognitionJobs,
      healthEvents,
      notifications,
      activityLogs,
      workouts,
      sleepLogs,
      habits,
      journalEntries,
      groceryItems,
      recipes,
      healthDocuments,
      digitalTwinSnapshots,
      healthScenarios,
      proactiveAlerts,
      healthPatternInsights,
      pantryItems,
      pantryTransactions,
      restaurantMeals,
      recoveryAssessments,
      calendarConnections,
      calendarEvents,
      groupMemberships,
      challengeParticipants,
      challengeProgress,
      workoutFormAnalyses,
      healthObservations,
      aiExecutionRecords,
      aiMemoryItems,
      aiWorkflowRuns,
    };
  }

  async deleteMyAccount(
    userId: string,
    meta: { ipPrefix: string; correlationId: string },
  ): Promise<{ deleted: true }> {
    const oid = new Types.ObjectId(userId);
    await Promise.all([
      this.profileModel.deleteOne({ userId: oid }),
      this.connection.collection('weight_logs').deleteMany({ userId: oid }),
      this.connection.collection('body_measurements').deleteMany({ userId: oid }),
      this.connection.collection('health_calculation_snapshots').deleteMany({ userId: oid }),
      this.connection.collection('food_logs').deleteMany({ userId: oid }),
      this.connection.collection('food_favorites').deleteMany({ userId: oid }),
      this.connection.collection('food_items').deleteMany({ ownerUserId: oid }),
      this.connection.collection('water_logs').deleteMany({ userId: oid }),
      this.connection.collection('water_goals').deleteMany({ userId: oid }),
      this.connection.collection('meal_plans').deleteMany({ userId: oid }),
      this.connection.collection('ai_conversations').deleteMany({ userId: oid }),
      this.connection.collection('ai_messages').deleteMany({ userId: oid }),
      this.connection.collection('ai_recommendations').deleteMany({ userId: oid }),
      this.connection.collection('ai_usage_logs').deleteMany({ userId: oid }),
      this.connection.collection('voice_logs').deleteMany({ userId: oid }),
      this.connection.collection('food_recognition_jobs').deleteMany({ userId: oid }),
      this.connection.collection('health_events').deleteMany({ userId: oid }),
      this.connection.collection('notifications').deleteMany({ userId: oid }),
      this.connection.collection('notification_preferences').deleteMany({ userId: oid }),
      this.connection.collection('notification_subscriptions').deleteMany({ userId: oid }),
      this.connection.collection('outbox_events').deleteMany({ userId: oid }),
      this.connection.collection('activity_logs').deleteMany({ userId: oid }),
      this.connection.collection('workouts').deleteMany({ userId: oid }),
      this.connection.collection('sleep_logs').deleteMany({ userId: oid }),
      this.connection.collection('habits').deleteMany({ userId: oid }),
      this.connection.collection('habit_logs').deleteMany({ userId: oid }),
      this.connection.collection('health_journals').deleteMany({ userId: oid }),
      this.connection.collection('grocery_items').deleteMany({ userId: oid }),
      this.connection.collection('recipes').deleteMany({ userId: oid }),
      this.connection.collection('health_documents').deleteMany({ userId: oid }),
      this.connection.collection('digital_twin_snapshots').deleteMany({ userId: oid }),
      this.connection.collection('health_scenarios').deleteMany({ userId: oid }),
      this.connection.collection('proactive_alerts').deleteMany({ userId: oid }),
      this.connection.collection('health_pattern_insights').deleteMany({ userId: oid }),
      this.connection.collection('pantry_items').deleteMany({ userId: oid }),
      this.connection.collection('pantry_transactions').deleteMany({ userId: oid }),
      this.connection.collection('restaurant_meals').deleteMany({ userId: oid }),
      this.connection.collection('recovery_assessments').deleteMany({ userId: oid }),
      this.connection.collection('calendar_connections').deleteMany({ userId: oid }),
      this.connection.collection('calendar_events').deleteMany({ userId: oid }),
      this.connection.collection('group_memberships').deleteMany({ userId: oid }),
      this.connection.collection('challenge_participants').deleteMany({ userId: oid }),
      this.connection.collection('challenge_progress').deleteMany({ userId: oid }),
      this.connection.collection('challenges').deleteMany({ createdBy: oid, groupId: { $exists: false } }),
      this.connection.collection('workout_form_analyses').deleteMany({ userId: oid }),
      this.connection.collection('health_observations').deleteMany({ userId: oid }),
      this.connection.collection('ai_execution_records').deleteMany({ userId: oid }),
      this.connection.collection('user_ai_context').deleteMany({ userId: oid }),
      this.connection.collection('ai_workflow_runs').deleteMany({ userId: oid }),
    ]);
    const res = await this.userModel.deleteOne({ _id: oid });
    if (res.deletedCount === 0) {
      throw new NotFoundException('User not found');
    }

    await this.audit.record({
      actorUserId: null,
      action: 'user.account_deleted',
      resourceType: 'User',
      resourceId: userId,
      metadata: { initiatedBy: 'self' },
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return { deleted: true };
  }
}
