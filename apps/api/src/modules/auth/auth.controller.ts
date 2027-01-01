import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
  type VerifyEmailInput,
} from '@fitmind/shared';
import type { EnvConfig } from '../../config/env.config';
import {
  CurrentUser,
  Public,
  type AuthenticatedUser,
} from '../../common/decorators';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { getIpPrefix } from '../../common/security.util';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { REFRESH_COOKIE_NAME } from '../users/users.controller';
import { AuthService, type RequestMeta } from './auth.service';

@ApiTags('Auth')
@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  private buildMeta(req: RequestWithContext): RequestMeta {
    return {
      userAgent: req.headers['user-agent'] ?? '',
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    };
  }

  private getCookieOptions(expires?: Date): CookieOptions {
    const secure = this.config.get('COOKIE_SECURE', { infer: true });
    const sameSite = this.config.get('COOKIE_SAME_SITE', { infer: true });
    const domain = this.config.get('COOKIE_DOMAIN', { infer: true });
    return {
      httpOnly: true,
      secure: Boolean(secure),
      sameSite,
      path: '/api/v1/auth',
      ...(domain ? { domain } : {}),
      ...(expires ? { expires } : {}),
    };
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('register')
  @ApiOperation({ summary: 'Register a new FitMind AI user account' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body, this.buildMeta(req));
    res.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      this.getCookieOptions(result.refreshExpiresAt),
    );
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, this.buildMeta(req));
    res.cookie(
      REFRESH_COOKIE_NAME,
      result.refreshToken,
      this.getCookieOptions(result.refreshExpiresAt),
    );
    return { accessToken: result.accessToken, user: result.user };
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token cookie and issue new access token' })
  async refresh(
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = (req as unknown as { cookies?: Record<string, string> }).cookies;
    const rawToken = cookies?.[REFRESH_COOKIE_NAME];
    try {
      const result = await this.authService.refresh(rawToken, this.buildMeta(req));
      res.cookie(
        REFRESH_COOKIE_NAME,
        result.refreshToken,
        this.getCookieOptions(result.refreshExpiresAt),
      );
      return { accessToken: result.accessToken, user: result.user };
    } catch (err) {
      res.clearCookie(REFRESH_COOKIE_NAME, this.getCookieOptions());
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current session and clear refresh cookie' })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.logout(
      user.id,
      user.sessionId,
      this.buildMeta(req),
    );
    res.clearCookie(REFRESH_COOKIE_NAME, this.getCookieOptions());
    return result;
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active sessions for current user' })
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  @Delete('sessions/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific active session owned by current user' })
  revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') sessionId: string,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.revokeSession(user.id, sessionId, this.buildMeta(req));
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email address using token' })
  verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: VerifyEmailInput,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.verifyEmail(body, this.buildMeta(req));
  }

  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Resend email verification link' })
  resendVerification(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.resendVerification(user.id);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset link' })
  forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.forgotPassword(body, this.buildMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using single-use token' })
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Req() req: RequestWithContext,
  ) {
    return this.authService.resetPassword(body, this.buildMeta(req));
  }

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Check configured OAuth providers honestly' })
  providers() {
    return {
      google: this.authService.getGoogleOAuthStatus(),
    };
  }

  @Public()
  @Get('google')
  @ApiOperation({ summary: 'Redirect to Google OAuth 2.0 consent screen' })
  googleStart(@Res() res: Response) {
    const url = this.authService.getGoogleAuthorizationUrl();
    return res.redirect(url);
  }
}
