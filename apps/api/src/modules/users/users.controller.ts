import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  updateConsentsSchema,
  updateUserSchema,
  type UpdateConsentsInput,
  type UpdateUserInput,
} from '@fitmind/shared';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { RequestWithContext } from '../../common/correlation-id.middleware';
import { getIpPrefix } from '../../common/security.util';
import { UsersService } from './users.service';

export const REFRESH_COOKIE_NAME = 'fitmind_refresh';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('api/v1/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user account' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user account details' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
    @Req() req: RequestWithContext,
  ) {
    return this.usersService.updateMe(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Get('me/consents')
  @ApiOperation({ summary: 'Get privacy & AI consents' })
  getConsents(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getConsents(user.id);
  }

  @Patch('me/consents')
  @ApiOperation({ summary: 'Update privacy & AI consents' })
  updateConsents(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateConsentsSchema)) body: UpdateConsentsInput,
    @Req() req: RequestWithContext,
  ) {
    return this.usersService.updateConsents(user.id, body, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Get('me/export')
  @ApiOperation({ summary: 'Export all user data as JSON (GDPR)' })
  exportData(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.usersService.exportMyData(user.id, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
  }

  @Delete('me')
  @ApiOperation({ summary: 'Delete authenticated user account and owned data' })
  async deleteAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.usersService.deleteMyAccount(user.id, {
      ipPrefix: getIpPrefix(req.ip),
      correlationId: req.correlationId ?? 'unknown',
    });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return result;
  }
}
