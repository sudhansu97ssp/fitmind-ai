import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import type {
  AuthSessionDto,
  AuthUserDto,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from '@fitmind/shared';
import type { EnvConfig } from '../../config/env.config';
import {
  generateOpaqueToken,
  parseDeviceLabel,
  sha256Hex,
} from '../../common/security.util';
import {
  EMAIL_PROVIDER,
  type EmailProvider,
} from '../../providers/email/email.module';
import { AuditService } from '../audit/audit.module';
import {
  RefreshSession,
  User,
  UserDocument,
} from '../users/schemas/user.schema';
import { toAuthUserDto } from '../users/users.service';

export interface RequestMeta {
  userAgent: string;
  ipPrefix: string;
  correlationId: string;
}

export interface AuthTokenResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUserDto;
}

const BCRYPT_ROUNDS = 12;
const MAX_ACTIVE_SESSIONS = 15;
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService<EnvConfig, true>,
    private readonly audit: AuditService,
    @Inject(EMAIL_PROVIDER) private readonly emailProvider: EmailProvider,
  ) {}

  async register(input: RegisterInput, meta: RequestMeta): Promise<AuthTokenResult> {
    const existing = await this.userModel.findOne({ email: input.email }).lean();
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const rawVerifyToken = generateOpaqueToken(32);

    const initialAdmin = this.config
      .get('INITIAL_ADMIN_EMAIL', { infer: true })
      ?.trim()
      .toLowerCase();
    const role = initialAdmin && initialAdmin === input.email ? 'admin' : 'user';

    const user = await this.userModel.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role,
      status: 'active',
      planTier: 'free',
      emailVerificationToken: {
        tokenHash: sha256Hex(rawVerifyToken),
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
        usedAt: null,
      },
      lastLoginAt: new Date(),
    });

    const frontendUrl = this.config.get('FRONTEND_URL', { infer: true });
    const verifyUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;

    await this.emailProvider.send({
      to: user.email,
      subject: 'Verify your FitMind AI account',
      html: `<p>Welcome to FitMind AI, ${user.name}.</p><p>Verify your email: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
      text: `Welcome to FitMind AI, ${user.name}. Verify your email: ${verifyUrl}`,
    });

    const sessionBundle = await this.issueSession(user, meta);

    await this.audit.record({
      actorUserId: user._id.toString(),
      action: 'auth.registered',
      resourceType: 'User',
      resourceId: user._id.toString(),
      metadata: { role },
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return sessionBundle;
  }

  async login(input: LoginInput, meta: RequestMeta): Promise<AuthTokenResult> {
    const user = await this.userModel
      .findOne({ email: input.email })
      .select('+passwordHash +refreshSessions');

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      await this.audit.record({
        actorUserId: user._id.toString(),
        action: 'auth.login_failed',
        resourceType: 'User',
        resourceId: user._id.toString(),
        ipPrefix: meta.ipPrefix,
        correlationId: meta.correlationId,
      });
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (user.status === 'suspended') {
      throw new ForbiddenException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Please contact support.',
      });
    }

    user.lastLoginAt = new Date();
    const sessionBundle = await this.issueSession(user, meta);

    await this.audit.record({
      actorUserId: user._id.toString(),
      action: 'auth.login_succeeded',
      resourceType: 'User',
      resourceId: user._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return sessionBundle;
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: 'REFRESH_MISSING',
        message: 'Refresh token is missing',
      });
    }

    const tokenHash = sha256Hex(rawRefreshToken);
    const user = await this.userModel
      .findOne({ 'refreshSessions.tokenHash': tokenHash })
      .select('+refreshSessions');

    if (!user) {
      throw new UnauthorizedException({
        code: 'REFRESH_INVALID',
        message: 'Session expired or invalid',
      });
    }

    if (user.status === 'suspended') {
      throw new ForbiddenException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended.',
      });
    }

    const existing = user.refreshSessions.find((s) => s.tokenHash === tokenHash);
    if (!existing) {
      throw new UnauthorizedException({
        code: 'REFRESH_INVALID',
        message: 'Session expired or invalid',
      });
    }

    // Reuse detection: revoked token presented again -> revoke entire family!
    if (existing.revokedAt) {
      const now = new Date();
      for (const s of user.refreshSessions) {
        if (s.familyId === existing.familyId && !s.revokedAt) {
          s.revokedAt = now;
        }
      }
      await user.save();

      await this.audit.record({
        actorUserId: user._id.toString(),
        action: 'auth.refresh_reuse_detected',
        resourceType: 'User',
        resourceId: user._id.toString(),
        metadata: { familyId: existing.familyId },
        ipPrefix: meta.ipPrefix,
        correlationId: meta.correlationId,
      });

      throw new UnauthorizedException({
        code: 'REFRESH_REUSED',
        message: 'Security warning: session was revoked. Please sign in again.',
      });
    }

    if (existing.expiresAt.getTime() < Date.now()) {
      existing.revokedAt = new Date();
      await user.save();
      throw new UnauthorizedException({
        code: 'REFRESH_EXPIRED',
        message: 'Session expired. Please sign in again.',
      });
    }

    // Rotate within same familyId
    const newSessionId = randomUUID();
    const newRawRefresh = generateOpaqueToken(48);
    const ttlDays = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const refreshExpiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    existing.revokedAt = new Date();
    existing.replacedById = newSessionId;

    user.refreshSessions.push({
      id: newSessionId,
      familyId: existing.familyId,
      tokenHash: sha256Hex(newRawRefresh),
      deviceLabel: parseDeviceLabel(meta.userAgent),
      userAgent: meta.userAgent.slice(0, 240),
      ipPrefix: meta.ipPrefix,
      createdAt: new Date(),
      expiresAt: refreshExpiresAt,
      revokedAt: null,
      replacedById: null,
    });

    this.pruneSessions(user);
    await user.save();

    const accessToken = await this.signAccessToken(user, newSessionId);
    return {
      accessToken,
      refreshToken: newRawRefresh,
      refreshExpiresAt,
      user: toAuthUserDto(user),
    };
  }

  async logout(
    userId: string,
    sessionId: string,
    meta: RequestMeta,
  ): Promise<{ loggedOut: true }> {
    const user = await this.userModel.findById(userId).select('+refreshSessions');
    if (user) {
      const target = user.refreshSessions.find((s) => s.id === sessionId);
      if (target && !target.revokedAt) {
        target.revokedAt = new Date();
        await user.save();
      }
      await this.audit.record({
        actorUserId: userId,
        action: 'auth.logout',
        resourceType: 'User',
        resourceId: userId,
        metadata: { sessionId },
        ipPrefix: meta.ipPrefix,
        correlationId: meta.correlationId,
      });
    }
    return { loggedOut: true };
  }

  async listSessions(userId: string, currentSessionId: string): Promise<AuthSessionDto[]> {
    const user = await this.userModel.findById(userId).select('+refreshSessions');
    if (!user) throw new NotFoundException('User not found');

    const now = Date.now();
    return user.refreshSessions
      .filter((s) => !s.revokedAt && s.expiresAt.getTime() > now)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel,
        userAgent: s.userAgent,
        ipPrefix: s.ipPrefix,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: s.id === currentSessionId,
      }));
  }

  async revokeSession(
    userId: string,
    targetSessionId: string,
    meta: RequestMeta,
  ): Promise<{ revoked: true }> {
    const user = await this.userModel.findById(userId).select('+refreshSessions');
    if (!user) throw new NotFoundException('User not found');

    const target = user.refreshSessions.find((s) => s.id === targetSessionId);
    if (!target) {
      throw new NotFoundException({
        code: 'SESSION_NOT_FOUND',
        message: 'Session not found',
      });
    }

    target.revokedAt = new Date();
    await user.save();

    await this.audit.record({
      actorUserId: userId,
      action: 'auth.session_revoked',
      resourceType: 'RefreshSession',
      resourceId: targetSessionId,
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return { revoked: true };
  }

  async verifyEmail(input: VerifyEmailInput, meta: RequestMeta): Promise<{ verified: true }> {
    const tokenHash = sha256Hex(input.token);
    const user = await this.userModel
      .findOne({ 'emailVerificationToken.tokenHash': tokenHash })
      .select('+emailVerificationToken');

    if (
      !user ||
      !user.emailVerificationToken ||
      user.emailVerificationToken.usedAt ||
      user.emailVerificationToken.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException({
        code: 'INVALID_VERIFICATION_TOKEN',
        message: 'Verification link is invalid or expired',
      });
    }

    user.emailVerifiedAt = new Date();
    user.emailVerificationToken.usedAt = new Date();
    await user.save();

    await this.audit.record({
      actorUserId: user._id.toString(),
      action: 'auth.email_verified',
      resourceType: 'User',
      resourceId: user._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return { verified: true };
  }

  async resendVerification(userId: string): Promise<{ emailSent: boolean }> {
    const user = await this.userModel
      .findById(userId)
      .select('+emailVerificationToken');
    if (!user) throw new NotFoundException('User not found');
    if (user.emailVerifiedAt) {
      return { emailSent: false };
    }

    const rawVerifyToken = generateOpaqueToken(32);
    user.emailVerificationToken = {
      tokenHash: sha256Hex(rawVerifyToken),
      expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
      usedAt: null,
    };
    await user.save();

    const frontendUrl = this.config.get('FRONTEND_URL', { infer: true });
    const verifyUrl = `${frontendUrl}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;

    const res = await this.emailProvider.send({
      to: user.email,
      subject: 'Verify your FitMind AI account',
      html: `<p>Verify your email: <a href="${verifyUrl}">${verifyUrl}</a></p>`,
      text: `Verify your email: ${verifyUrl}`,
    });

    return { emailSent: res.delivered };
  }

  async forgotPassword(
    input: ForgotPasswordInput,
    meta: RequestMeta,
  ): Promise<{ message: string }> {
    const genericMsg = {
      message: 'If an account matches that email, a password reset link has been prepared.',
    };

    const user = await this.userModel
      .findOne({ email: input.email })
      .select('+passwordResetToken');
    if (!user || user.status === 'suspended') {
      return genericMsg;
    }

    const rawToken = generateOpaqueToken(32);
    user.passwordResetToken = {
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      usedAt: null,
    };
    await user.save();

    const frontendUrl = this.config.get('FRONTEND_URL', { infer: true });
    const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await this.emailProvider.send({
      to: user.email,
      subject: 'Reset your FitMind AI password',
      html: `<p>Reset your password (expires in 1 hour): <a href="${resetUrl}">${resetUrl}</a></p>`,
      text: `Reset your password (expires in 1 hour): ${resetUrl}`,
    });

    await this.audit.record({
      actorUserId: user._id.toString(),
      action: 'auth.password_reset_requested',
      resourceType: 'User',
      resourceId: user._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return genericMsg;
  }

  async resetPassword(
    input: ResetPasswordInput,
    meta: RequestMeta,
  ): Promise<{ reset: true }> {
    const tokenHash = sha256Hex(input.token);
    const user = await this.userModel
      .findOne({ 'passwordResetToken.tokenHash': tokenHash })
      .select('+passwordResetToken +passwordHash +refreshSessions');

    if (
      !user ||
      !user.passwordResetToken ||
      user.passwordResetToken.usedAt ||
      user.passwordResetToken.expiresAt.getTime() < Date.now()
    ) {
      throw new BadRequestException({
        code: 'INVALID_RESET_TOKEN',
        message: 'Password reset link is invalid or expired',
      });
    }

    user.passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
    user.passwordResetToken.usedAt = new Date();

    // Revoke all existing sessions after password reset
    const now = new Date();
    for (const session of user.refreshSessions) {
      if (!session.revokedAt) {
        session.revokedAt = now;
      }
    }
    await user.save();

    await this.audit.record({
      actorUserId: user._id.toString(),
      action: 'auth.password_reset_completed',
      resourceType: 'User',
      resourceId: user._id.toString(),
      ipPrefix: meta.ipPrefix,
      correlationId: meta.correlationId,
    });

    return { reset: true };
  }

  getGoogleOAuthStatus() {
    const clientId = this.config.get('GOOGLE_CLIENT_ID', { infer: true });
    const clientSecret = this.config.get('GOOGLE_CLIENT_SECRET', { infer: true });
    const callbackUrl = this.config.get('GOOGLE_CALLBACK_URL', { infer: true });
    return {
      configured: Boolean(clientId && clientSecret && callbackUrl),
    };
  }

  getGoogleAuthorizationUrl(): string {
    const clientId = this.config.get('GOOGLE_CLIENT_ID', { infer: true });
    const callbackUrl = this.config.get('GOOGLE_CALLBACK_URL', { infer: true });
    if (!clientId || !callbackUrl || !this.config.get('GOOGLE_CLIENT_SECRET', { infer: true })) {
      throw new ServiceUnavailableException({
        code: 'OAUTH_NOT_CONFIGURED',
        message:
          'Google OAuth is not configured on this server yet. Please use email and password.',
      });
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  private async issueSession(
    user: UserDocument,
    meta: RequestMeta,
  ): Promise<AuthTokenResult> {
    const sessionId = randomUUID();
    const familyId = randomUUID();
    const rawRefresh = generateOpaqueToken(48);
    const ttlDays = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const refreshExpiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

    const newSession: RefreshSession = {
      id: sessionId,
      familyId,
      tokenHash: sha256Hex(rawRefresh),
      deviceLabel: parseDeviceLabel(meta.userAgent),
      userAgent: meta.userAgent.slice(0, 240),
      ipPrefix: meta.ipPrefix,
      createdAt: new Date(),
      expiresAt: refreshExpiresAt,
      revokedAt: null,
      replacedById: null,
    };

    if (!user.refreshSessions) {
      user.refreshSessions = [];
    }
    user.refreshSessions.push(newSession);
    this.pruneSessions(user);
    await user.save();

    const accessToken = await this.signAccessToken(user, sessionId);
    return {
      accessToken,
      refreshToken: rawRefresh,
      refreshExpiresAt,
      user: toAuthUserDto(user),
    };
  }

  private signAccessToken(user: UserDocument, sessionId: string): Promise<string> {
    return this.jwtService.signAsync({
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
      sid: sessionId,
    });
  }

  private pruneSessions(user: UserDocument): void {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    user.refreshSessions = user.refreshSessions.filter(
      (s) => s.expiresAt.getTime() > cutoff,
    );
    if (user.refreshSessions.length > MAX_ACTIVE_SESSIONS) {
      user.refreshSessions = user.refreshSessions
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, MAX_ACTIVE_SESSIONS);
    }
  }
}
