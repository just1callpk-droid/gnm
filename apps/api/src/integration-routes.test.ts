import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import {
  buildApp,
  type AdminIntegrationService,
  type CatalogService,
} from './app.js';

const owner: Actor = {
  userId: 'owner_1',
  membershipId: 'membership_owner',
  permissions: ['integrations.manage', 'catalog.view', 'catalog.manage'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};

const catalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

function integrations(calls: Array<Record<string, unknown>>): AdminIntegrationService {
  return {
    async status(orgId, actor) {
      calls.push({ method: 'status', orgId, actor });
      return [{ provider: 'google-search-console', status: 'CONNECTED' }];
    },
    async authorizeSearchConsole(orgId, actor) {
      calls.push({ method: 'authorize', orgId, actor });
      return { authorizationUrl: 'https://accounts.google.test/authorize' };
    },
    async completeSearchConsole(orgId, actor, input) {
      calls.push({ method: 'complete', orgId, actor, input });
    },
    async createMediaUpload(orgId, actor, input) {
      calls.push({ method: 'media-upload', orgId, actor, input });
      return { uploadUrl: 'https://r2.test/upload', publicUrl: 'https://media.test/file.webp', expiresAt: '2026-12-03T10:15:00.000Z' };
    },
  };
}

describe('integration routes', () => {
  it('keeps status and authorization within the authenticated tenant', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      integrations: integrations(calls),
      resolveSession: async () => ({ orgId: 'org_a', actor: owner }),
    });

    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/integrations',
      headers: { authorization: 'Bearer owner' },
    });
    const authorize = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/integrations/search-console/authorize',
      headers: { authorization: 'Bearer owner' },
      payload: { orgId: 'org_b' },
    });
    const media = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/integrations/media/upload',
      headers: { authorization: 'Bearer owner' },
      payload: { key: 'products/image.webp', orgId: 'org_b' },
    });

    expect(status.statusCode).toBe(200);
    expect(authorize.statusCode).toBe(200);
    expect(media.statusCode).toBe(200);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: 'status', orgId: 'org_a' }),
      expect.objectContaining({ method: 'authorize', orgId: 'org_a' }),
      expect.objectContaining({ method: 'media-upload', orgId: 'org_a', input: { key: 'products/image.webp' } }),
    ]));
    await app.close();
  });

  it('uses the configured tenant and redirects after the OAuth callback', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog,
      integrations: integrations(calls),
      integrationOrgId: 'org_a',
      integrationCallbackUrl: 'https://store.example/admin?integration=connected',
      resolveSession: async () => null,
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/integrations/search-console/callback?code=oauth-code&state=${'s'.repeat(40)}`,
    });

    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('https://store.example/admin?integration=connected');
    expect(calls[0]).toMatchObject({
      method: 'complete',
      orgId: 'org_a',
      input: { code: 'oauth-code', state: 's'.repeat(40) },
    });
    await app.close();
  });
});
