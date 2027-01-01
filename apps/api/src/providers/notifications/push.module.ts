import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.config';

export interface PushSendResult {
  sent: boolean;
  provider: 'fcm' | 'fcm_not_configured';
  error?: string;
}

export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushNotificationProvider {
  isConfigured(): boolean;
  sendToTokens(tokens: string[], title: string, body: string): Promise<PushSendResult>;
}

@Injectable()
export class FcmPushProvider implements PushNotificationProvider {
  private readonly logger = new Logger(FcmPushProvider.name);

  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  isConfigured(): boolean {
    const projectId = this.config.get('FIREBASE_PROJECT_ID', { infer: true });
    const clientEmail = this.config.get('FIREBASE_CLIENT_EMAIL', { infer: true });
    const privateKey = this.config.get('FIREBASE_PRIVATE_KEY', { infer: true });
    return Boolean(projectId && clientEmail && privateKey);
  }

  async sendToTokens(tokens: string[], title: string, _body: string): Promise<PushSendResult> {
    if (!this.isConfigured()) {
      // Honest status: never simulate FCM delivery success
      this.logger.warn(`FCM not configured — skipped push delivery for "${title}" (${tokens.length} devices)`);
      return {
        sent: false,
        provider: 'fcm_not_configured',
        error: 'Firebase Cloud Messaging credentials are not configured.',
      };
    }

    // Real FCM HTTP v1 dispatch goes here once Firebase service account creds are supplied
    return {
      sent: false,
      provider: 'fcm_not_configured',
      error: 'Firebase service account token exchange pending live project credentials.',
    };
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PUSH_PROVIDER,
      useClass: FcmPushProvider,
    },
  ],
  exports: [PUSH_PROVIDER],
})
export class PushModule {}
