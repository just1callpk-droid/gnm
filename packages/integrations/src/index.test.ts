import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DisabledCampaignDeliveryProvider,
  SignedWebhookSyncConnector,
  buildSearchConsoleAuthorizationUrl,
  createR2PresignedUpload,
  decryptCredential,
  fetchExchangeRates,
  encryptCredential,
} from './index.js';

describe('integration credentials', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('encrypts credentials with authenticated encryption', () => {
    const key = randomBytes(32).toString('base64');
    const encrypted = encryptCredential('refresh-token-secret', key);
    expect(JSON.stringify(encrypted)).not.toContain('refresh-token-secret');
    expect(decryptCredential(encrypted, key)).toBe('refresh-token-secret');
  });

  it('builds a Search Console OAuth consent request with offline access', () => {
    const url = new URL(
      buildSearchConsoleAuthorizationUrl({
        clientId: 'google-client',
        redirectUri: 'https://admin.example.com/integrations/google/callback',
        state: 'signed-state',
      }),
    );
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('state')).toBe('signed-state');
    expect(url.searchParams.get('scope')).toContain('webmasters');
  });

  it('creates a short-lived R2 upload URL without exposing the secret', () => {
    const result = createR2PresignedUpload({
      accountId: 'account-id',
      accessKeyId: 'access-id',
      secretAccessKey: 'super-secret-r2-key',
      bucket: 'gnm-media',
      publicBaseUrl: 'https://media.giftsnmoments.com',
    }, {
      key: 'products/rose bouquet/image 1.webp',
      expiresInSeconds: 600,
      now: new Date('2026-12-03T10:00:00.000Z'),
    });
    expect(result.uploadUrl).toContain('X-Amz-Signature=');
    expect(result.uploadUrl).toContain('image%201.webp');
    expect(result.uploadUrl).not.toContain('super-secret-r2-key');
    expect(result.publicUrl).toBe('https://media.giftsnmoments.com/products/rose%20bouquet/image%201.webp');
    expect(result.expiresAt).toBe('2026-12-03T10:10:00.000Z');
  });

  it('fails closed when campaign delivery is not configured', async () => {
    await expect(new DisabledCampaignDeliveryProvider().deliver()).rejects.toMatchObject({
      code: 'CAMPAIGN_DELIVERY_NOT_CONFIGURED',
      status: 503,
    });
  });

  it('sends tenant-scoped ERP sync requests with a signature', async () => {
    const request = vi.fn(async () => new Response(JSON.stringify({ imported: 3 }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', request);
    const connector = new SignedWebhookSyncConnector<{ cursor: string }, { imported: number }>(
      'https://erp.example.test/gnm',
      'a-secret-with-at-least-thirty-two-characters',
    );
    await expect(connector.pull('org_a', { cursor: 'next' })).resolves.toEqual({ imported: 3 });
    expect(request).toHaveBeenCalledWith('https://erp.example.test/gnm/pull', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'x-gnm-signature': expect.stringMatching(/^sha256=/) }),
      body: JSON.stringify({ orgId: 'org_a', input: { cursor: 'next' } }),
    }));
  });
});

describe('fetchExchangeRates', () => {
  it('returns rates as decimal strings for the requested base', async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ result: 'success', base_code: 'AED', rates: { AED: 1, PKR: 75.812345678 } }));
    }) as unknown as typeof fetch;
    await expect(fetchExchangeRates('AED', fakeFetch)).resolves.toEqual({
      source: 'open.er-api.com',
      rates: { AED: '1.000000', PKR: '75.812346' },
    });
    expect(urls).toEqual(['https://open.er-api.com/v6/latest/AED']);
  });

  it('fails closed on an unexpected response', async () => {
    const fakeFetch = (async () => new Response(JSON.stringify({ result: 'error' }))) as unknown as typeof fetch;
    await expect(fetchExchangeRates('AED', fakeFetch)).rejects.toThrow(/exchange rate/i);
    const notOk = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
    await expect(fetchExchangeRates('AED', notOk)).rejects.toThrow(/exchange rate/i);
  });
});
