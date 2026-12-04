import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createHash,
  randomBytes,
} from 'node:crypto';
import { AppError } from '@gnm/shared';

export interface EncryptedCredential {
  version: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

function encryptionKey(encodedKey: string): Buffer {
  const key = Buffer.from(encodedKey, 'base64');
  if (key.length !== 32) throw new AppError('INVALID_ENCRYPTION_KEY', 500, 'Encryption key must be 32 bytes');
  return key;
}

export function encryptCredential(plaintext: string, encodedKey: string): EncryptedCredential {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(encodedKey), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    version: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptCredential(value: EncryptedCredential, encodedKey: string): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(encodedKey), Buffer.from(value.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export interface SearchConsoleAuthorizationInput {
  clientId: string;
  redirectUri: string;
  state: string;
}

export function buildSearchConsoleAuthorizationUrl(input: SearchConsoleAuthorizationInput): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', input.clientId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', input.state);
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/webmasters.readonly');
  return url.toString();
}

export interface SyncConnector<TInput, TResult> {
  readonly provider: string;
  pull(orgId: string, input: TInput): Promise<TResult>;
  push(orgId: string, input: TInput): Promise<TResult>;
}

export class SignedWebhookSyncConnector<TInput, TResult> implements SyncConnector<TInput, TResult> {
  readonly provider = 'signed-webhook-erp';

  constructor(
    private readonly endpoint: string,
    private readonly secret: string,
  ) {
    if (!endpoint.startsWith('https://')) {
      throw new AppError('INVALID_SYNC_ENDPOINT', 500, 'Sync endpoint must use HTTPS');
    }
    if (secret.length < 32) {
      throw new AppError('INVALID_SYNC_SECRET', 500, 'Sync secret must be at least 32 characters');
    }
  }

  pull(orgId: string, input: TInput): Promise<TResult> {
    return this.send('pull', orgId, input);
  }

  push(orgId: string, input: TInput): Promise<TResult> {
    return this.send('push', orgId, input);
  }

  private async send(operation: 'pull' | 'push', orgId: string, input: TInput): Promise<TResult> {
    const body = JSON.stringify({ orgId, input });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac('sha256', this.secret).update(`${timestamp}.${body}`).digest('hex');
    const response = await fetch(`${this.endpoint.replace(/\/$/, '')}/${operation}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-gnm-timestamp': timestamp,
        'x-gnm-signature': `sha256=${signature}`,
      },
      body,
    });
    if (!response.ok) throw new AppError('ERP_SYNC_FAILED', 502, 'ERP connector rejected the sync request');
    return await response.json() as TResult;
  }
}

export interface CampaignDelivery {
  campaignId: string;
  orgId: string;
  channel: 'EMAIL' | 'SMS' | 'PUSH';
  subject?: string;
  content: string;
  recipients: Array<{ customerId: string; destination: string }>;
}

export interface CampaignDeliveryResult {
  providerMessageId: string;
  accepted: number;
}

export interface CampaignDeliveryProvider {
  readonly provider: string;
  deliver(input: CampaignDelivery): Promise<CampaignDeliveryResult>;
}

export class DisabledCampaignDeliveryProvider implements CampaignDeliveryProvider {
  readonly provider = 'disabled';

  async deliver(): Promise<CampaignDeliveryResult> {
    throw new AppError('CAMPAIGN_DELIVERY_NOT_CONFIGURED', 503, 'Campaign delivery is not configured');
  }
}

export class WebhookCampaignDeliveryProvider implements CampaignDeliveryProvider {
  readonly provider = 'signed-webhook';

  constructor(
    private readonly endpoint: string,
    private readonly secret: string,
  ) {
    if (!endpoint.startsWith('https://')) {
      throw new AppError('INVALID_DELIVERY_ENDPOINT', 500, 'Campaign delivery endpoint must use HTTPS');
    }
    if (secret.length < 32) {
      throw new AppError('INVALID_DELIVERY_SECRET', 500, 'Campaign delivery secret must be at least 32 characters');
    }
  }

  async deliver(input: CampaignDelivery): Promise<CampaignDeliveryResult> {
    const body = JSON.stringify(input);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = createHmac('sha256', this.secret).update(`${timestamp}.${body}`).digest('hex');
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-gnm-timestamp': timestamp,
        'x-gnm-signature': `sha256=${signature}`,
      },
      body,
    });
    if (!response.ok) {
      throw new AppError('CAMPAIGN_DELIVERY_FAILED', 502, 'Campaign provider rejected the delivery');
    }
    const result = await response.json() as { providerMessageId?: unknown; accepted?: unknown };
    if (typeof result.providerMessageId !== 'string' || !Number.isInteger(result.accepted) || Number(result.accepted) < 0) {
      throw new AppError('INVALID_DELIVERY_RESPONSE', 502, 'Campaign provider returned an invalid response');
    }
    return { providerMessageId: result.providerMessageId, accepted: Number(result.accepted) };
  }
}

export interface R2UploadConfiguration {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
}

export interface R2UploadInput {
  key: string;
  expiresInSeconds?: number;
  now?: Date;
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeObjectKey(key: string): string {
  const normalized = key.replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\\')) {
    throw new AppError('INVALID_MEDIA_KEY', 400, 'Media key is invalid');
  }
  return normalized.split('/').map(awsEncode).join('/');
}

/** Creates a Cloudflare R2 SigV4 PUT URL without uploading or exposing the secret key. */
export function createR2PresignedUpload(
  config: R2UploadConfiguration,
  input: R2UploadInput,
): { uploadUrl: string; publicUrl: string; expiresAt: string } {
  const expiresInSeconds = input.expiresInSeconds ?? 900;
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 60 || expiresInSeconds > 3600) {
    throw new AppError('INVALID_UPLOAD_EXPIRY', 400, 'Upload expiry must be between 60 and 3600 seconds');
  }
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const scope = `${date}/${region}/${service}/aws4_request`;
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const encodedKey = safeObjectKey(input.key);
  const canonicalUri = `/${awsEncode(config.bucket)}/${encodedKey}`;
  const queryParameters: Array<readonly [string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${config.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', expiresInSeconds.toString()],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const query = queryParameters
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${awsEncode(key)}=${awsEncode(value)}`)
    .join('&');
  const canonicalRequest = ['PUT', canonicalUri, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, date), region), service),
    'aws4_request',
  );
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  const publicBaseUrl = config.publicBaseUrl.replace(/\/$/, '');
  return {
    uploadUrl: `https://${host}${canonicalUri}?${query}&X-Amz-Signature=${signature}`,
    publicUrl: `${publicBaseUrl}/${encodedKey}`,
    expiresAt: new Date(now.getTime() + expiresInSeconds * 1000).toISOString(),
  };
}

export interface ExchangeRateSnapshot {
  source: string;
  /** Units of each currency per 1 base unit, as decimal strings (6 places). */
  rates: Record<string, string>;
}

/**
 * Fetches daily reference rates for `base` from the free open.er-api.com feed (no API key).
 * Rates are returned as strings so callers convert them to integer micros, never doing money math on floats.
 */
export async function fetchExchangeRates(base: string, fetchImpl: typeof fetch = fetch): Promise<ExchangeRateSnapshot> {
  if (!/^[A-Z]{3}$/.test(base)) throw new AppError('INVALID_CURRENCY', 400, 'Base currency must be an ISO code');
  const response = await fetchImpl(`https://open.er-api.com/v6/latest/${base}`, {
    signal: AbortSignal.timeout(10_000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new AppError('EXCHANGE_RATE_FETCH_FAILED', 502, 'Exchange rate feed is unavailable');
  const body = (await response.json()) as { result?: unknown; rates?: unknown };
  if (body.result !== 'success' || !body.rates || typeof body.rates !== 'object') {
    throw new AppError('EXCHANGE_RATE_FETCH_FAILED', 502, 'Exchange rate feed returned an unexpected response');
  }
  const rates: Record<string, string> = {};
  for (const [currency, value] of Object.entries(body.rates as Record<string, unknown>)) {
    if (/^[A-Z]{3}$/.test(currency) && typeof value === 'number' && Number.isFinite(value) && value > 0) {
      rates[currency] = value.toFixed(6);
    }
  }
  return { source: 'open.er-api.com', rates };
}
export * from './email.js';
