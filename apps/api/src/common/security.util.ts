import { createHash, randomBytes } from 'crypto';

export function generateOpaqueToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function getIpPrefix(ip?: string): string {
  if (!ip) return 'unknown';
  if (ip.includes(':')) {
    return ip.split(':').slice(0, 4).join(':') + '::';
  }
  const parts = ip.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0` : 'unknown';
}

export function parseDeviceLabel(userAgent?: string): string {
  if (!userAgent) return 'Unknown device';
  if (/mobile|android|iphone|ipad/i.test(userAgent)) return 'Mobile browser';
  if (/edg/i.test(userAgent)) return 'Edge browser';
  if (/chrome/i.test(userAgent)) return 'Chrome browser';
  if (/firefox/i.test(userAgent)) return 'Firefox browser';
  if (/safari/i.test(userAgent)) return 'Safari browser';
  return 'Web browser';
}

const REDACT_KEYS = new Set([
  'password',
  'newPassword',
  'passwordHash',
  'token',
  'refreshToken',
  'accessToken',
  'authorization',
  'cookie',
  'secret',
  'apiKey',
]);

export function redactSensitive<T>(input: T): T {
  if (!input || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitive(item)) as unknown as T;
  }
  const output: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (REDACT_KEYS.has(k)) {
      output[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      output[k] = redactSensitive(v);
    } else {
      output[k] = v;
    }
  }
  return output as T;
}
