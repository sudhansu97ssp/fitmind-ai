import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { PlanTier, UserRole, UserStatus } from '@fitmind/shared';

@Schema({ _id: false })
export class RefreshSession {
  @Prop({ required: true })
  id: string;

  @Prop({ required: true })
  familyId: string;

  @Prop({ required: true })
  tokenHash: string;

  @Prop({ default: 'Web browser' })
  deviceLabel: string;

  @Prop({ default: '' })
  userAgent: string;

  @Prop({ default: 'unknown' })
  ipPrefix: string;

  @Prop({ required: true })
  createdAt: Date;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ type: String, default: null })
  replacedById: string | null;
}

const RefreshSessionSchema = SchemaFactory.createForClass(RefreshSession);

@Schema({ _id: false })
export class VerificationToken {
  @Prop({ required: true })
  tokenHash: string;

  @Prop({ required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  usedAt: Date | null;
}

const VerificationTokenSchema = SchemaFactory.createForClass(VerificationToken);

@Schema({ _id: false })
export class UserConsents {
  @Prop({ default: false })
  aiProcessing: boolean;

  @Prop({ default: false })
  healthDocs: boolean;

  @Prop({ default: false })
  photoStorage: boolean;

  @Prop({ default: false })
  sensitiveHealthFields: boolean;

  @Prop({ default: false })
  marketing: boolean;
}

const UserConsentsSchema = SchemaFactory.createForClass(UserConsents);

@Schema({ collection: 'users', timestamps: true })
export class User {
  _id: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 100 })
  name: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, default: null, select: false })
  passwordHash: string | null;

  @Prop({ type: String, default: undefined })
  googleSub?: string;

  @Prop({ type: String, enum: ['user', 'admin'], default: 'user' })
  role: UserRole;

  @Prop({ type: String, enum: ['active', 'suspended', 'pending_delete'], default: 'active' })
  status: UserStatus;

  @Prop({ type: String, enum: ['free', 'premium'], default: 'free' })
  planTier: PlanTier;

  @Prop({ type: Number, default: null })
  aiQuotaOverride: number | null;

  @Prop({ type: Date, default: null })
  emailVerifiedAt: Date | null;

  @Prop({ type: VerificationTokenSchema, default: null, select: false })
  emailVerificationToken: VerificationToken | null;

  @Prop({ type: VerificationTokenSchema, default: null, select: false })
  passwordResetToken: VerificationToken | null;

  @Prop({ type: [RefreshSessionSchema], default: [], select: false })
  refreshSessions: RefreshSession[];

  @Prop({ type: UserConsentsSchema, default: () => ({}) })
  consents: UserConsents;

  @Prop({ type: Boolean, default: false })
  onboardingCompleted: boolean;

  @Prop({ type: Date, default: null })
  lastLoginAt: Date | null;

  @Prop({ default: 1 })
  schemaVersion: number;

  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.index({ status: 1, role: 1 });
UserSchema.index({ 'refreshSessions.tokenHash': 1 });
UserSchema.index(
  { googleSub: 1 },
  { unique: true, partialFilterExpression: { googleSub: { $type: 'string' } } },
);
