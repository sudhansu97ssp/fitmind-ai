import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.config';

export interface SendEmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: 'resend' | 'console_not_sent';
  messageId?: string;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailProvider {
  send(payload: SendEmailPayload): Promise<EmailSendResult>;
}

@Injectable()
export class ConfigurableEmailProvider implements EmailProvider {
  private readonly logger = new Logger(ConfigurableEmailProvider.name);

  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async send(payload: SendEmailPayload): Promise<EmailSendResult> {
    const provider = this.config.get('EMAIL_PROVIDER', { infer: true });
    const apiKey = this.config.get('RESEND_API_KEY', { infer: true });
    const from = this.config.get('EMAIL_FROM', { infer: true });

    if (provider === 'resend' && apiKey) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [payload.to],
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
        }),
      });

      if (!response.ok) {
        const body = await response.text();
        this.logger.error(`Resend email failed (${response.status}): ${body}`);
        return { delivered: false, provider: 'resend' };
      }

      const data = (await response.json()) as { id?: string };
      return { delivered: true, provider: 'resend', messageId: data.id };
    }

    // Honest behavior: never pretend a real email was delivered when unconfigured
    if (this.config.get('NODE_ENV', { infer: true }) !== 'test') {
      this.logger.warn(
        `EMAIL_PROVIDER not configured for live delivery. Would send "${payload.subject}" to ${payload.to}.`,
      );
    }
    return { delivered: false, provider: 'console_not_sent' };
  }
}

@Global()
@Module({
  providers: [
    {
      provide: EMAIL_PROVIDER,
      useClass: ConfigurableEmailProvider,
    },
  ],
  exports: [EMAIL_PROVIDER],
})
export class EmailModule {}
