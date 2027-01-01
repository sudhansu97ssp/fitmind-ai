import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Module,
} from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { HydratedDocument, Model, Types } from 'mongoose';
import { z } from 'zod';
import {
  createChallengeSchema,
  createSocialGroupSchema,
  logChallengeProgressSchema,
  type CreateChallengeInput,
  type CreateSocialGroupInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { User, UserDocument } from '../users/schemas/user.schema';

@Schema({ collection: 'social_groups', timestamps: true })
export class SocialGroup {
  _id: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ type: String, required: true, default: 'friends' })
  type: 'couple' | 'friends' | 'family';
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  createdBy: Types.ObjectId;
  @Prop({ required: true, unique: true, index: true }) inviteCode: string;
  createdAt: Date;
}
export type SocialGroupDocument = HydratedDocument<SocialGroup>;
export const SocialGroupSchema = SchemaFactory.createForClass(SocialGroup);

@Schema({ collection: 'group_memberships', timestamps: { createdAt: true, updatedAt: false } })
export class GroupMembership {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'SocialGroup', required: true, index: true })
  groupId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ type: String, required: true, default: 'member' })
  role: 'owner' | 'member';
  @Prop({ default: true }) shareProgressOnly: boolean;
  createdAt: Date;
}
export type GroupMembershipDocument = HydratedDocument<GroupMembership>;
export const GroupMembershipSchema = SchemaFactory.createForClass(GroupMembership);
GroupMembershipSchema.index({ groupId: 1, userId: 1 }, { unique: true });

@Schema({ collection: 'challenges', timestamps: true })
export class Challenge {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'SocialGroup', default: undefined, index: true })
  groupId?: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  createdBy: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ type: String, required: true })
  metricType: CreateChallengeInput['metricType'];
  @Prop({ required: true, min: 1 }) targetValue: number;
  @Prop({ required: true, min: 1, max: 90 }) durationDays: number;
  @Prop({ type: Date, required: true }) startsAt: Date;
  @Prop({ type: Date, required: true }) endsAt: Date;
  createdAt: Date;
}
export type ChallengeDocument = HydratedDocument<Challenge>;
export const ChallengeSchema = SchemaFactory.createForClass(Challenge);

@Schema({ collection: 'challenge_participants', timestamps: { createdAt: true, updatedAt: false } })
export class ChallengeParticipant {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Challenge', required: true, index: true })
  challengeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true }) displayName: string;
  @Prop({ default: 0, min: 0 }) totalValue: number;
  createdAt: Date;
}
export type ChallengeParticipantDocument = HydratedDocument<ChallengeParticipant>;
export const ChallengeParticipantSchema = SchemaFactory.createForClass(ChallengeParticipant);
ChallengeParticipantSchema.index({ challengeId: 1, userId: 1 }, { unique: true });

@Schema({ collection: 'challenge_progress', timestamps: { createdAt: true, updatedAt: false } })
export class ChallengeProgress {
  _id: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Challenge', required: true, index: true })
  challengeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;
  @Prop({ required: true, min: 1 }) valueDelta: number;
  @Prop({ type: String, default: '' }) note: string;
  createdAt: Date;
}
export type ChallengeProgressDocument = HydratedDocument<ChallengeProgress>;
export const ChallengeProgressSchema = SchemaFactory.createForClass(ChallengeProgress);

const joinByCodeSchema = z.object({
  inviteCode: z.string().trim().min(4).max(20),
});

function generateInviteCode(): string {
  return randomBytes(4).toString('hex').toUpperCase();
}

function validateSafeChallengeGoal(input: CreateChallengeInput) {
  const perDay = input.targetValue / input.durationDays;
  if (input.metricType === 'steps' && perDay > 35000) {
    throw new BadRequestException(
      'Step goal exceeds safe daily guidance (max 35,000 steps/day). Choose a sustainable target.',
    );
  }
  if (input.metricType === 'water_ml' && perDay > 6000) {
    throw new BadRequestException(
      'Hydration goal exceeds safe daily guidance (max 6,000 ml/day). Avoid overhydration.',
    );
  }
  if (input.metricType === 'workouts' && perDay > 2) {
    throw new BadRequestException(
      'Workout goal exceeds safe recovery limits (max 2 sessions/day). Remember to include rest days.',
    );
  }
}

@Injectable()
export class SocialService {
  constructor(
    @InjectModel(SocialGroup.name) private readonly groupModel: Model<SocialGroupDocument>,
    @InjectModel(GroupMembership.name) private readonly memberModel: Model<GroupMembershipDocument>,
    @InjectModel(Challenge.name) private readonly challengeModel: Model<ChallengeDocument>,
    @InjectModel(ChallengeParticipant.name)
    private readonly participantModel: Model<ChallengeParticipantDocument>,
    @InjectModel(ChallengeProgress.name)
    private readonly progressModel: Model<ChallengeProgressDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  private async getDisplayName(userId: string): Promise<string> {
    const u = await this.userModel.findById(userId).select('name').lean();
    return u?.name?.trim().split(/\s+/)[0] || 'Member';
  }

  async listGroups(userId: string) {
    const oid = new Types.ObjectId(userId);
    const memberships = await this.memberModel.find({ userId: oid }).lean();
    const groupIds = memberships.map((m) => m.groupId);
    if (groupIds.length === 0) return [];

    const [groups, allMembers] = await Promise.all([
      this.groupModel.find({ _id: { $in: groupIds } }).sort({ createdAt: -1 }).lean(),
      this.memberModel.find({ groupId: { $in: groupIds } }).lean(),
    ]);

    const roleMap = new Map(memberships.map((m) => [m.groupId.toString(), m.role]));
    const countMap = new Map<string, number>();
    for (const m of allMembers) {
      const k = m.groupId.toString();
      countMap.set(k, (countMap.get(k) ?? 0) + 1);
    }

    return groups.map((g) => ({
      id: g._id.toString(),
      name: g.name,
      type: g.type,
      inviteCode: g.inviteCode,
      role: roleMap.get(g._id.toString()) ?? 'member',
      memberCount: countMap.get(g._id.toString()) ?? 1,
      privacyNote: 'Only opt-in challenge totals are visible. Private health profiles, weight, food, sleep, and medical records are never shared.',
      createdAt: g.createdAt.toISOString(),
    }));
  }

  async createGroup(userId: string, input: CreateSocialGroupInput) {
    const oid = new Types.ObjectId(userId);
    let inviteCode = generateInviteCode();
    for (let i = 0; i < 4; i += 1) {
      const exists = await this.groupModel.exists({ inviteCode });
      if (!exists) break;
      inviteCode = generateInviteCode();
    }
    const group = await this.groupModel.create({
      name: input.name,
      type: input.type,
      createdBy: oid,
      inviteCode,
    });
    await this.memberModel.create({
      groupId: group._id,
      userId: oid,
      role: 'owner',
      shareProgressOnly: true,
    });
    return {
      id: group._id.toString(),
      name: group.name,
      type: group.type,
      inviteCode: group.inviteCode,
      role: 'owner' as const,
      memberCount: 1,
      privacyNote: 'Only opt-in challenge totals are visible. Private health profiles, weight, food, sleep, and medical records are never shared.',
      createdAt: group.createdAt.toISOString(),
    };
  }

  async joinGroup(userId: string, inviteCode: string) {
    const oid = new Types.ObjectId(userId);
    const group = await this.groupModel.findOne({ inviteCode: inviteCode.trim().toUpperCase() });
    if (!group) throw new NotFoundException('Invalid or expired invite code');
    await this.memberModel.updateOne(
      { groupId: group._id, userId: oid },
      { $setOnInsert: { role: 'member', shareProgressOnly: true } },
      { upsert: true },
    );
    return { joined: true, groupId: group._id.toString(), name: group.name, type: group.type };
  }

  async leaveGroup(userId: string, groupId: string) {
    if (!Types.ObjectId.isValid(groupId)) throw new NotFoundException('Group not found');
    const oid = new Types.ObjectId(userId);
    const gid = new Types.ObjectId(groupId);
    const res = await this.memberModel.deleteOne({ groupId: gid, userId: oid });
    if (res.deletedCount === 0) throw new NotFoundException('Membership not found');

    const groupChallenges = await this.challengeModel.find({ groupId: gid }).select('_id').lean();
    const challengeIds = groupChallenges.map((c) => c._id);
    if (challengeIds.length > 0) {
      await Promise.all([
        this.participantModel.deleteMany({ challengeId: { $in: challengeIds }, userId: oid }),
        this.progressModel.deleteMany({ challengeId: { $in: challengeIds }, userId: oid }),
      ]);
    }
    return { left: true };
  }

  async listChallenges(userId: string) {
    const oid = new Types.ObjectId(userId);
    const memberships = await this.memberModel.find({ userId: oid }).select('groupId').lean();
    const groupIds = memberships.map((m) => m.groupId);

    const challenges = await this.challengeModel
      .find({
        $or: [
          { createdBy: oid },
          ...(groupIds.length ? [{ groupId: { $in: groupIds } }] : []),
        ],
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    if (challenges.length === 0) return [];
    const challengeIds = challenges.map((c) => c._id);
    const participants = await this.participantModel
      .find({ challengeId: { $in: challengeIds } })
      .sort({ totalValue: -1 })
      .lean();

    const byChallenge = new Map<string, typeof participants>();
    for (const p of participants) {
      const k = p.challengeId.toString();
      const arr = byChallenge.get(k) ?? [];
      arr.push(p);
      byChallenge.set(k, arr);
    }

    return challenges.map((c) => {
      const parts = byChallenge.get(c._id.toString()) ?? [];
      const me = parts.find((p) => p.userId.toString() === userId);
      const leaderboard = parts.map((p) => {
        const pct = Math.min(100, Math.round((p.totalValue / c.targetValue) * 100));
        return {
          displayName: p.displayName,
          totalValue: p.totalValue,
          progressPct: pct,
          isMe: p.userId.toString() === userId,
          badge: pct >= 100 ? 'Goal Reached' : pct >= 50 ? 'Halfway' : null,
        };
      });
      return {
        id: c._id.toString(),
        groupId: c.groupId?.toString() ?? null,
        title: c.title,
        metricType: c.metricType,
        targetValue: c.targetValue,
        durationDays: c.durationDays,
        startsAt: c.startsAt.toISOString(),
        endsAt: c.endsAt.toISOString(),
        isCreator: c.createdBy.toString() === userId,
        joined: Boolean(me),
        myProgress: me?.totalValue ?? 0,
        leaderboard,
      };
    });
  }

  async createChallenge(userId: string, input: CreateChallengeInput) {
    validateSafeChallengeGoal(input);
    const oid = new Types.ObjectId(userId);
    let groupObjectId: Types.ObjectId | undefined;
    if (input.groupId) {
      if (!Types.ObjectId.isValid(input.groupId)) throw new BadRequestException('Invalid groupId');
      groupObjectId = new Types.ObjectId(input.groupId);
      const member = await this.memberModel.exists({ groupId: groupObjectId, userId: oid });
      if (!member) throw new ForbiddenException('You must be a member of this group to create a challenge.');
    }

    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + input.durationDays * 86400000);
    const challenge = await this.challengeModel.create({
      groupId: groupObjectId,
      createdBy: oid,
      title: input.title,
      metricType: input.metricType,
      targetValue: input.targetValue,
      durationDays: input.durationDays,
      startsAt,
      endsAt,
    });

    const displayName = await this.getDisplayName(userId);
    await this.participantModel.create({
      challengeId: challenge._id,
      userId: oid,
      displayName,
      totalValue: 0,
    });

    return {
      id: challenge._id.toString(),
      groupId: challenge.groupId?.toString() ?? null,
      title: challenge.title,
      metricType: challenge.metricType,
      targetValue: challenge.targetValue,
      durationDays: challenge.durationDays,
      startsAt: challenge.startsAt.toISOString(),
      endsAt: challenge.endsAt.toISOString(),
      isCreator: true,
      joined: true,
      myProgress: 0,
      leaderboard: [{ displayName, totalValue: 0, progressPct: 0, isMe: true, badge: null }],
    };
  }

  async joinChallenge(userId: string, challengeId: string) {
    if (!Types.ObjectId.isValid(challengeId)) throw new NotFoundException('Challenge not found');
    const oid = new Types.ObjectId(userId);
    const challenge = await this.challengeModel.findById(challengeId).lean();
    if (!challenge) throw new NotFoundException('Challenge not found');

    if (challenge.groupId) {
      const member = await this.memberModel.exists({ groupId: challenge.groupId, userId: oid });
      if (!member) throw new ForbiddenException('Join the private group first to opt in to this challenge.');
    } else if (challenge.createdBy.toString() !== userId) {
      throw new ForbiddenException('This personal challenge is private.');
    }

    const displayName = await this.getDisplayName(userId);
    await this.participantModel.updateOne(
      { challengeId: challenge._id, userId: oid },
      { $setOnInsert: { displayName, totalValue: 0 } },
      { upsert: true },
    );
    return { joined: true };
  }

  async logProgress(
    userId: string,
    challengeId: string,
    input: { valueDelta: number; note?: string },
  ) {
    if (!Types.ObjectId.isValid(challengeId)) throw new NotFoundException('Challenge not found');
    const oid = new Types.ObjectId(userId);
    const cid = new Types.ObjectId(challengeId);
    const participant = await this.participantModel.findOne({ challengeId: cid, userId: oid });
    if (!participant) {
      throw new ForbiddenException('Opt in to this challenge before logging progress.');
    }

    await this.progressModel.create({
      challengeId: cid,
      userId: oid,
      valueDelta: input.valueDelta,
      note: input.note ?? '',
    });
    participant.totalValue = Math.round((participant.totalValue + input.valueDelta) * 100) / 100;
    await participant.save();
    return { totalValue: participant.totalValue };
  }

  async deleteChallenge(userId: string, challengeId: string) {
    if (!Types.ObjectId.isValid(challengeId)) throw new NotFoundException('Challenge not found');
    const oid = new Types.ObjectId(userId);
    const cid = new Types.ObjectId(challengeId);
    const challenge = await this.challengeModel.findById(cid);
    if (!challenge) throw new NotFoundException('Challenge not found');
    if (challenge.createdBy.toString() !== userId) {
      throw new ForbiddenException('Only the challenge creator can delete it.');
    }
    await Promise.all([
      this.challengeModel.deleteOne({ _id: cid }),
      this.participantModel.deleteMany({ challengeId: cid }),
      this.progressModel.deleteMany({ challengeId: cid }),
    ]);
    return { deleted: true };
  }
}

@ApiTags('Social Groups')
@ApiBearerAuth()
@Controller('api/v1/social-groups')
export class SocialGroupsController {
  constructor(private readonly service: SocialService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listGroups(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSocialGroupSchema)) body: CreateSocialGroupInput,
  ) {
    return this.service.createGroup(user.id, body);
  }

  @Post('join')
  join(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinByCodeSchema)) body: { inviteCode: string },
  ) {
    return this.service.joinGroup(user.id, body.inviteCode);
  }

  @Delete(':id/leave')
  leave(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.leaveGroup(user.id, id);
  }
}

@ApiTags('Challenges')
@ApiBearerAuth()
@Controller('api/v1/challenges')
export class ChallengesController {
  constructor(private readonly service: SocialService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listChallenges(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createChallengeSchema)) body: CreateChallengeInput,
  ) {
    return this.service.createChallenge(user.id, body);
  }

  @Post(':id/join')
  join(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.joinChallenge(user.id, id);
  }

  @Post(':id/progress')
  progress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(logChallengeProgressSchema))
    body: { valueDelta: number; note?: string },
  ) {
    return this.service.logProgress(user.id, id, body);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.deleteChallenge(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SocialGroup.name, schema: SocialGroupSchema },
      { name: GroupMembership.name, schema: GroupMembershipSchema },
      { name: Challenge.name, schema: ChallengeSchema },
      { name: ChallengeParticipant.name, schema: ChallengeParticipantSchema },
      { name: ChallengeProgress.name, schema: ChallengeProgressSchema },
    ]),
  ],
  controllers: [SocialGroupsController, ChallengesController],
  providers: [SocialService],
  exports: [SocialService, MongooseModule],
})
export class SocialModule {}
