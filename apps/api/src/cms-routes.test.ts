import { describe, expect, it } from 'vitest';
import type { Actor } from '@gnm/shared';
import { buildApp, type AdminCmsService, type CatalogService } from './app.js';

const editor: Actor = {
  userId: 'editor_1', membershipId: 'membership_1',
  permissions: ['content.manage', 'audit.view'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};
const catalog: CatalogService = {
  async list() { return []; }, async get() { return null; },
  async create() { throw new Error('not used'); }, async update() { throw new Error('not used'); },
};

describe('CMS routes', () => {
  it('uses session tenancy for pages, redirects, and audit history', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const cms: AdminCmsService = {
      async listPages(orgId, actor) { calls.push({ method: 'pages', orgId, actor }); return []; },
      async createPage(orgId, actor, input) { calls.push({ method: 'createPage', orgId, actor, input }); return { id: 'page_1', ...input }; },
      async updatePage() { throw new Error('not used'); },
      async getPublishedPage() { return null; },
      async listPublishedPages() { return { pages: [], total: 0 }; },
      async listRedirects() { return []; },
      async createRedirect(orgId, actor, input) { calls.push({ method: 'redirect', orgId, actor, input }); return { id: 'redirect_1', ...input }; },
      async listAudit(orgId, actor, input) { calls.push({ method: 'audit', orgId, actor, input }); return []; },
    };
    const app = await buildApp({ catalog, cms, resolveSession: async () => ({ orgId: 'org_a', actor: editor }) });
    const page = await app.inject({ method: 'POST', url: '/api/v1/admin/content/pages', headers: { authorization: 'Bearer editor' }, payload: { title: 'About us', slug: 'about-us', locale: 'en-AE', body: '<p>About</p>', status: 'PUBLISHED', orgId: 'org_b' } });
    expect(page.statusCode).toBe(201);
    const audit = await app.inject({ method: 'GET', url: '/api/v1/admin/audit?limit=20&orgId=org_b', headers: { authorization: 'Bearer editor' } });
    expect(audit.statusCode).toBe(200);
    expect(calls).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: 'createPage', orgId: 'org_a' }),
      expect.objectContaining({ method: 'audit', orgId: 'org_a' }),
    ]));
    await app.close();
  });

  it('lists published pages under a prefix for the resolved storefront only', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const cms: AdminCmsService = {
      async listPages() { return []; },
      async createPage() { throw new Error('not used'); },
      async updatePage() { throw new Error('not used'); },
      async getPublishedPage() { return null; },
      async listPublishedPages(orgId, input) {
        calls.push({ orgId, ...input });
        return { pages: [{ slug: 'blog--hello', title: 'Hello', excerpt: 'Hi', updatedAt: '2026-01-01T00:00:00.000Z' }], total: 1 };
      },
      async listRedirects() { return []; },
      async createRedirect() { throw new Error('not used'); },
      async listAudit() { return []; },
    };
    const app = await buildApp({
      catalog, cms,
      resolveSession: async () => null,
      resolveStorefront: async (host) => (host === 'shop.pk' ? { orgId: 'org_a' } : null),
    });
    const ok = await app.inject({ method: 'GET', url: '/api/v1/storefront/pages?prefix=blog&limit=500&offset=24&orgId=org_b', headers: { 'x-storefront-domain': 'shop.pk' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data.total).toBe(1);
    const bad = await app.inject({ method: 'GET', url: '/api/v1/storefront/pages?prefix=%24where', headers: { 'x-storefront-domain': 'shop.pk' } });
    expect(bad.statusCode).toBe(400);
    const unknown = await app.inject({ method: 'GET', url: '/api/v1/storefront/pages?prefix=blog', headers: { 'x-storefront-domain': 'other.pk' } });
    expect(unknown.statusCode).toBe(404);
    expect(calls).toEqual([{ orgId: 'org_a', prefix: 'blog', locale: 'en-AE', limit: 60, offset: 24 }]);
    await app.close();
  });
});
