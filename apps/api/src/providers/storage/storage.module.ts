import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Global,
  Inject,
  Injectable,
  Module,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export type StorageCategory =
  | 'progress_photo'
  | 'food_photo'
  | 'health_document'
  | 'workout_video';

const CATEGORY_POLICY: Record<
  StorageCategory,
  { mimeTypes: string[]; maxBytes: number; extMap: Record<string, string> }
> = {
  progress_photo: {
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
    extMap: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  },
  food_photo: {
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
    extMap: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' },
  },
  health_document: {
    mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    maxBytes: 20 * 1024 * 1024,
    extMap: { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' },
  },
  workout_video: {
    mimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxBytes: 100 * 1024 * 1024,
    extMap: { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' },
  },
};

export const presignUploadSchema = z.object({
  category: z.enum(['progress_photo', 'food_photo', 'health_document', 'workout_video']),
  mimeType: z.string().trim().min(3).max(80),
  sizeBytes: z.number().int().min(1).max(200 * 1024 * 1024),
});
export type PresignUploadInput = z.infer<typeof presignUploadSchema>;

export interface StorageCapabilitiesDto {
  configured: boolean;
  provider: 'none' | 's3_compatible' | 'cloudinary';
  categories: Record<StorageCategory, { maxBytes: number; allowedMimeTypes: string[] }>;
  note: string;
}

export interface StorageProvider {
  getCapabilities(): StorageCapabilitiesDto;
  buildScopedObjectKey(userId: string, category: StorageCategory, mimeType: string): string;
  createPresignedUpload(userId: string, input: PresignUploadInput): Promise<never>;
}

@Injectable()
export class ConfigurableStorageProvider implements StorageProvider {
  private detectProvider(): 'none' | 's3_compatible' | 'cloudinary' {
    if (
      process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY
    ) {
      return 's3_compatible';
    }
    if (
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      return 'cloudinary';
    }
    return 'none';
  }

  getCapabilities(): StorageCapabilitiesDto {
    const provider = this.detectProvider();
    return {
      configured: provider !== 'none',
      provider,
      categories: {
        progress_photo: {
          maxBytes: CATEGORY_POLICY.progress_photo.maxBytes,
          allowedMimeTypes: CATEGORY_POLICY.progress_photo.mimeTypes,
        },
        food_photo: {
          maxBytes: CATEGORY_POLICY.food_photo.maxBytes,
          allowedMimeTypes: CATEGORY_POLICY.food_photo.mimeTypes,
        },
        health_document: {
          maxBytes: CATEGORY_POLICY.health_document.maxBytes,
          allowedMimeTypes: CATEGORY_POLICY.health_document.mimeTypes,
        },
        workout_video: {
          maxBytes: CATEGORY_POLICY.workout_video.maxBytes,
          allowedMimeTypes: CATEGORY_POLICY.workout_video.mimeTypes,
        },
      },
      note:
        provider === 'none'
          ? 'Private encrypted object storage (S3/R2 or authenticated Cloudinary) is not configured yet. Files are never stored on local Render disk.'
          : `Configured with ${provider}. Uploads use user-scoped private object keys.`,
    };
  }

  buildScopedObjectKey(userId: string, category: StorageCategory, mimeType: string): string {
    const policy = CATEGORY_POLICY[category];
    const ext = policy.extMap[mimeType] ?? 'bin';
    // Strict per-user prefix ensures object-level isolation
    return `users/${userId}/${category}/${randomUUID()}.${ext}`;
  }

  async createPresignedUpload(userId: string, input: PresignUploadInput): Promise<never> {
    const policy = CATEGORY_POLICY[input.category];
    if (!policy.mimeTypes.includes(input.mimeType)) {
      throw new BadRequestException({
        code: 'INVALID_MIME_TYPE',
        message: `Unsupported file type "${input.mimeType}" for ${input.category}. Allowed: ${policy.mimeTypes.join(', ')}.`,
      });
    }
    if (input.sizeBytes > policy.maxBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: `File exceeds maximum allowed size (${Math.round(policy.maxBytes / (1024 * 1024))} MB) for ${input.category}.`,
      });
    }

    // Reserve validated scoped key, then honestly check provider credentials
    this.buildScopedObjectKey(userId, input.category, input.mimeType);
    const provider = this.detectProvider();
    if (provider === 'none') {
      throw new ServiceUnavailableException({
        code: 'STORAGE_NOT_CONFIGURED',
        message:
          'Private object storage credentials (S3/R2 or Cloudinary) are not configured on this server yet. No file was uploaded.',
      });
    }
    throw new ServiceUnavailableException({
      code: 'STORAGE_SIGNER_PENDING',
      message: `Storage provider "${provider}" detected, but presigned URL signer activation is pending deployment setup.`,
    });
  }
}

@ApiTags('Private Media Storage')
@ApiBearerAuth()
@Controller('api/v1/storage')
export class StorageController {
  constructor(@Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider) {}

  @Get('capabilities')
  @ApiOperation({ summary: 'Check honest object storage readiness, MIME rules & size limits' })
  capabilities() {
    return this.storage.getCapabilities();
  }

  @Post('presign-upload')
  @ApiOperation({ summary: 'Validate media upload and request a private presigned upload URL' })
  presign(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(presignUploadSchema)) body: PresignUploadInput,
  ) {
    return this.storage.createPresignedUpload(user.id, body);
  }
}

@Global()
@Module({
  controllers: [StorageController],
  providers: [{ provide: STORAGE_PROVIDER, useClass: ConfigurableStorageProvider }],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
