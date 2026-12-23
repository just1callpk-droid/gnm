import { describe, expect, it } from 'vitest';
import { AppError, type Actor, type ProductInput } from '@gnm/shared';
import { buildApp, type CatalogProduct, type CatalogService, type Session } from './app.js';

const manager: Actor = {
  userId: 'user_1',
  membershipId: 'membership_1',
  permissions: ['catalog.view', 'catalog.manage'],
  scope: { all: true, countryIds: [], cityIds: [], storeIds: [], locationIds: [] },
};

const viewer: Actor = {
  ...manager,
  userId: 'user_2',
  permissions: ['catalog.view'],
};

const operator: Actor = {
  ...manager,
  userId: 'user_operator',
  permissions: ['orders.view', 'orders.manage', 'inventory.view', 'inventory.manage'],
  scope: { all: false, countryIds: [], cityIds: [], storeIds: [], locationIds: ['location_a'] },
};

function createCatalog(): CatalogService {
  const rows = new Map<string, CatalogProduct>([
    [
      'org_a:product_a',
      {
        id: 'product_a',
        orgId: 'org_a',
        title: 'Dazzling Roses Bouquet',
        slug: 'dazzling-roses-bouquet',
        status: 'ACTIVE',
        storeIds: ['store_a'],
        variants: [
          {
            sku: 'AEFLRSKPBQRG02',
            title: 'Default',
            price: { amountMinor: 19900, currency: 'AED' },
            marketPrices: [],
            optionValues: {},
            inventoryTracked: false,
          },
        ],
      },
    ],
    [
      'org_a:product_b',
      {
        id: 'product_b',
        orgId: 'org_a',
        title: 'Out of scope product',
        slug: 'out-of-scope-product',
        status: 'ACTIVE',
        storeIds: ['store_b'],
        variants: [
          {
            sku: 'SKU-B',
            title: 'Default',
            price: { amountMinor: 5000, currency: 'AED' },
            marketPrices: [],
            optionValues: {},
            inventoryTracked: false,
          },
        ],
      },
    ],
  ]);

  return {
    async list(orgId) {
      return [...rows.values()].filter((row) => row.orgId === orgId);
    },
    async get(orgId, _actor, id) {
      return rows.get(`${orgId}:${id}`) ?? null;
    },
    async create(orgId, _actor, input) {
      const record: CatalogProduct = { id: 'created_1', orgId, ...input };
      rows.set(`${orgId}:${record.id}`, record);
      return record;
    },
    async update(orgId, _actor, id, input) {
      const current = rows.get(`${orgId}:${id}`);
      if (!current) return null;
      const updated: CatalogProduct = {
        ...current,
        title: input.title ?? current.title,
        slug: input.slug ?? current.slug,
        status: input.status ?? current.status,
        storeIds: input.storeIds ?? current.storeIds ?? [],
        variants: input.variants ?? current.variants,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.productType !== undefined ? { productType: input.productType } : {}),
        ...(input.vendor !== undefined ? { vendor: input.vendor } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.media !== undefined ? { media: input.media } : {}),
      };
      rows.set(`${orgId}:${id}`, updated);
      return updated;
    },
  };
}

async function resolveSession(token: string): Promise<Session | null> {
  if (token === 'org-a-manager') return { orgId: 'org_a', actor: manager };
  if (token === 'org-b-manager') return { orgId: 'org_b', actor: manager };
  if (token === 'org-a-viewer') return { orgId: 'org_a', actor: viewer };
  if (token === 'org-a-pricer') return { orgId: 'org_a', actor: { ...manager, userId: 'user_pricer', permissions: [...manager.permissions, 'pricing.manage'] } };
  return null;
}

const productInput: ProductInput = {
  title: 'New Product',
  slug: 'new-product',
  description: '',
  careInstructions: '',
  status: 'DRAFT',
  productType: 'Flowers',
  vendor: 'giftsnmoments',
  tags: [],
  storeIds: [],
  personalizationFields: [],
  variants: [
    {
      sku: 'NEW-1',
      title: 'Default',
      price: { amountMinor: 10000, currency: 'AED' },
      marketPrices: [],
      optionValues: {},
      inventoryTracked: false,
    },
  ],
  media: [],
};

describe('commerce API', () => {
  it('exposes a health endpoint', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    await app.close();
  });

  it('returns another tenant product as 404', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products/product_a',
      headers: { authorization: 'Bearer org-b-manager' },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it('returns 403 when catalog.manage is missing', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/products',
      headers: { authorization: 'Bearer org-a-viewer' },
      payload: productInput,
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('FORBIDDEN');
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: '/api/v1/products/product_a',
      headers: { authorization: 'Bearer org-a-viewer' },
      payload: { status: 'ARCHIVED' },
    });
    expect(updateResponse.statusCode).toBe(403);
    await app.close();
  });

  it('ignores tenant ids in input and uses the authenticated org', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/products',
      headers: { authorization: 'Bearer org-a-manager' },
      payload: { ...productInput, orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().data.orgId).toBe('org_a');
    await app.close();
  });

  it('hides products outside the actor store scope', async () => {
    const scopedActor: Actor = {
      ...manager,
      scope: { all: false, countryIds: [], cityIds: [], storeIds: ['store_a'], locationIds: [] },
    };
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) =>
        token === 'scoped-manager' ? { orgId: 'org_a', actor: scopedActor } : null,
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
      headers: { authorization: 'Bearer scoped-manager' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.map((product: CatalogProduct) => product.id)).toEqual(['product_a']);
    const hiddenResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/products/product_b',
      headers: { authorization: 'Bearer scoped-manager' },
    });
    expect(hiddenResponse.statusCode).toBe(404);
    await app.close();
  });

  it('requires pricing.manage to set or clear per-market prices', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });
    const withOverride = [{ ...productInput.variants[0]!, sku: 'AEFLRSKPBQRG02', marketPrices: [{ marketCode: 'PK', amountMinor: 450000, currency: 'PKR' }] }];

    const denied = await app.inject({ method: 'PATCH', url: '/api/v1/products/product_a', headers: { authorization: 'Bearer org-a-manager' }, payload: { variants: withOverride } });
    expect(denied.statusCode).toBe(403);
    const deniedCreate = await app.inject({ method: 'POST', url: '/api/v1/products', headers: { authorization: 'Bearer org-a-manager' }, payload: { ...productInput, variants: [{ ...productInput.variants[0]!, marketPrices: withOverride[0]!.marketPrices }] } });
    expect(deniedCreate.statusCode).toBe(403);

    const allowed = await app.inject({ method: 'PATCH', url: '/api/v1/products/product_a', headers: { authorization: 'Bearer org-a-pricer' }, payload: { variants: withOverride } });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().data.variants[0].marketPrices).toEqual([{ marketCode: 'PK', amountMinor: 450000, currency: 'PKR' }]);

    // Replacing variants without the overrides would clear them: also a pricing change.
    const clearing = await app.inject({ method: 'PATCH', url: '/api/v1/products/product_a', headers: { authorization: 'Bearer org-a-manager' }, payload: { variants: [{ ...withOverride[0]!, marketPrices: [] }] } });
    expect(clearing.statusCode).toBe(403);
    // Other edits stay open to catalog managers.
    const title = await app.inject({ method: 'PATCH', url: '/api/v1/products/product_a', headers: { authorization: 'Bearer org-a-manager' }, payload: { title: 'Roses' } });
    expect(title.statusCode).toBe(200);
    await app.close();
  });

  it('lets a catalog manager publish an existing product', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });

    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/products/product_a',
      headers: { authorization: 'Bearer org-a-manager' },
      payload: { status: 'ACTIVE' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe('ACTIVE');
    await app.close();
  });

  it('does not let a scoped manager assign a product to another store', async () => {
    const scopedActor: Actor = {
      ...manager,
      scope: { all: false, countryIds: [], cityIds: [], storeIds: ['store_a'], locationIds: [] },
    };
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) =>
        token === 'scoped-manager' ? { orgId: 'org_a', actor: scopedActor } : null,
    });

    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/products/product_a',
      headers: { authorization: 'Bearer scoped-manager' },
      payload: { storeIds: ['store_b'] },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it('lets a scoped manager update an in-scope product without resending its stores', async () => {
    const scopedActor: Actor = {
      ...manager,
      scope: { all: false, countryIds: [], cityIds: [], storeIds: ['store_a'], locationIds: [] },
    };
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) =>
        token === 'scoped-manager' ? { orgId: 'org_a', actor: scopedActor } : null,
    });

    const response = await app.inject({
      method: 'PATCH',
      url: '/api/v1/products/product_a',
      headers: { authorization: 'Bearer scoped-manager' },
      payload: { status: 'ARCHIVED' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.status).toBe('ARCHIVED');
    await app.close();
  });

  it('requires scoped managers to assign new products only within their stores', async () => {
    const scopedActor: Actor = {
      ...manager,
      scope: { all: false, countryIds: [], cityIds: [], storeIds: ['store_a'], locationIds: [] },
    };
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) =>
        token === 'scoped-manager' ? { orgId: 'org_a', actor: scopedActor } : null,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/products',
      headers: { authorization: 'Bearer scoped-manager' },
      payload: { ...productInput, storeIds: [] },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it('returns a short-lived access token from the admin login route', async () => {
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession,
      adminAuth: {
        async login(email, password) {
          expect(email).toBe('owner@example.test');
          expect(password).toBe('safe-password');
          return {
            accessToken: 'signed-access-token',
            expiresIn: 900,
            user: { id: 'user_1', email, name: 'Owner' },
            actor: manager,
          };
        },
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      payload: { email: 'owner@example.test', password: 'safe-password' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.accessToken).toBe('signed-access-token');
    expect(response.json().data.expiresIn).toBe(900);
    await app.close();
  });

  it('returns the authenticated admin session without trusting request tenant input', async () => {
    const app = await buildApp({ catalog: createCatalog(), resolveSession });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/session?orgId=org_b',
      headers: { authorization: 'Bearer org-a-manager' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.orgId).toBe('org_a');
    expect(response.json().data.actor.userId).toBe(manager.userId);
    await app.close();
  });

  it('supports non-enumerating password reset request and confirmation routes', async () => {
    const calls: Array<Record<string, string>> = [];
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession,
      adminPassword: {
        async requestReset(email) {
          calls.push({ method: 'request', email });
        },
        async reset(token, password) {
          calls.push({ method: 'reset', token, password });
        },
      },
    });

    const request = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/password/forgot',
      payload: { email: ' OWNER@EXAMPLE.TEST ' },
    });
    expect(request.statusCode).toBe(202);
    expect(request.json()).toEqual({ data: { accepted: true } });

    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/password/reset',
      payload: { token: 'a-secure-one-time-reset-token-with-length', password: 'a-new-long-password' },
    });
    expect(reset.statusCode).toBe(204);
    expect(calls).toEqual([
      { method: 'request', email: 'owner@example.test' },
      {
        method: 'reset',
        token: 'a-secure-one-time-reset-token-with-length',
        password: 'a-new-long-password',
      },
    ]);
    await app.close();
  });

  it('exposes scoped order operations to authorized staff', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) => token === 'operator' ? { orgId: 'org_a', actor: operator } : null,
      operations: {
        async listOrders(orgId, actor, input) {
          calls.push({ method: 'listOrders', orgId, actorId: actor.userId, ...input });
          return [{ id: 'order_1', number: 'GNM-1', status: 'CONFIRMED', fulfillmentLocationId: 'location_a' }];
        },
        async transitionOrder(orgId, actor, input) {
          calls.push({ method: 'transitionOrder', orgId, actorId: actor.userId, ...input });
          return { id: input.orderId, number: 'GNM-1', status: input.status, fulfillmentLocationId: 'location_a' };
        },
        async getOrder() { throw new Error('not used'); },
        async listInventory() { return []; },
        async adjustInventory() { throw new Error('not used'); },
        async transferInventory() { throw new Error('not used'); },
      },
    });

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/orders?status=CONFIRMED&limit=20&orgId=org_b',
      headers: { authorization: 'Bearer operator' },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().data[0].number).toBe('GNM-1');

    const transition = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/order_1/transitions',
      headers: { authorization: 'Bearer operator' },
      payload: { status: 'PREPARING', note: 'Accepted by fulfillment' },
    });
    expect(transition.statusCode).toBe(200);
    expect(transition.json().data.status).toBe('PREPARING');
    expect(calls).toEqual([
      {
        method: 'listOrders',
        orgId: 'org_a',
        actorId: 'user_operator',
        status: 'CONFIRMED',
        limit: 20,
      },
      {
        method: 'transitionOrder',
        orgId: 'org_a',
        actorId: 'user_operator',
        orderId: 'order_1',
        status: 'PREPARING',
        note: 'Accepted by fulfillment',
      },
    ]);
    await app.close();
  });

  it('validates inventory adjustments and uses the authenticated tenant', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession: async (token) => token === 'operator' ? { orgId: 'org_a', actor: operator } : null,
      operations: {
        async listOrders() { return []; },
        async transitionOrder() { throw new Error('not used'); },
        async getOrder() { throw new Error('not used'); },
        async listInventory() { return []; },
        async adjustInventory(orgId, actor, input) {
          calls.push({ orgId, actorId: actor.userId, ...input });
          return { id: 'inventory_1', onHand: 15, reserved: 2, ...input };
        },
        async transferInventory() { throw new Error('not used'); },
      },
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/inventory/adjustments',
      headers: { authorization: 'Bearer operator' },
      payload: {
        orgId: 'org_b',
        productId: 'product_a',
        variantSku: 'SKU-A',
        locationId: 'location_a',
        delta: 5,
        reason: 'RECEIVED',
        note: 'Supplier delivery',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(calls[0]).toMatchObject({ orgId: 'org_a', actorId: 'user_operator', delta: 5 });

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/inventory/adjustments',
      headers: { authorization: 'Bearer operator' },
      payload: { productId: 'product_a', variantSku: 'SKU-A', locationId: 'location_a', delta: 1.5, reason: 'RECEIVED' },
    });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });

  it('derives customer account tenant from the storefront host', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const customerAuth = {
      async register(orgId: string, input: { email: string; name: string; password: string }) {
        calls.push({ method: 'register', orgId, ...input });
        return { email: input.email, verificationRequired: true as const };
      },
      async verifyEmail(orgId: string, input: { email: string; code: string }) {
        calls.push({ method: 'verifyEmail', orgId, ...input });
        return { accessToken: 'customer-token', expiresIn: 3600, customer: { id: 'customer_1', email: input.email, name: 'Customer' } };
      },
      async resendVerification(orgId: string, email: string) {
        calls.push({ method: 'resendVerification', orgId, email });
      },
      async login(orgId: string, input: { email: string; password: string }) {
        calls.push({ method: 'login', orgId, ...input });
        return { accessToken: 'customer-token', expiresIn: 3600, customer: { id: 'customer_1', email: input.email, name: 'Customer' } };
      },
      async profile(orgId: string, token: string) {
        calls.push({ method: 'profile', orgId, token });
        return { id: 'customer_1', email: 'customer@example.test', name: 'Customer', addresses: [] };
      },
      async orders(orgId: string, token: string) {
        calls.push({ method: 'orders', orgId, token });
        return [{ id: 'order_1', number: 'GNM-1', status: 'CONFIRMED', totalMinor: 10000, currency: 'AED' }];
      },
      async updateProfile(orgId: string, token: string, input: { name?: string }) {
        calls.push({ method: 'updateProfile', orgId, token, ...input });
        return { id: 'customer_1', email: 'customer@example.test', name: input.name ?? 'Customer', addresses: [] };
      },
      async addAddress(orgId: string, token: string, input: { label: string; country: string; city: string; line1: string }) {
        calls.push({ method: 'addAddress', orgId, token, ...input });
        return { id: 'address_1', ...input };
      },
      async deleteAddress(orgId: string, token: string, addressId: string) {
        calls.push({ method: 'deleteAddress', orgId, token, addressId });
      },
      async requestPasswordReset(orgId: string, resetEmail: string) {
        calls.push({ method: 'requestPasswordReset', orgId, email: resetEmail });
      },
      async resetPassword(orgId: string, input: { token: string; password: string }) {
        calls.push({ method: 'resetPassword', orgId, ...input });
      },
    };
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession,
      customerAuth,
      resolveStorefront: async (host) => host === 'shop.ae' ? { orgId: 'org_a' } : null,
    });

    const register = await app.inject({
      method: 'POST',
      url: '/api/v1/storefront/account/register',
      headers: { 'x-storefront-domain': 'shop.ae' },
      payload: { orgId: 'org_b', email: 'customer@example.test', name: 'Customer', password: 'a-secure-customer-password' },
    });
    expect(register.statusCode).toBe(202);
    expect(register.json().data).toEqual({ email: 'customer@example.test', verificationRequired: true });
    expect(register.json().data.accessToken).toBeUndefined();

    const badCode = await app.inject({
      method: 'POST', url: '/api/v1/storefront/account/verify',
      headers: { 'x-storefront-domain': 'shop.ae' }, payload: { email: 'customer@example.test', code: '12ab56' },
    });
    expect(badCode.statusCode).toBe(400);
    const verify = await app.inject({
      method: 'POST', url: '/api/v1/storefront/account/verify',
      headers: { 'x-storefront-domain': 'shop.ae' }, payload: { orgId: 'org_b', email: 'customer@example.test', code: '123456' },
    });
    expect(verify.statusCode).toBe(200);
    expect(verify.json().data.accessToken).toBe('customer-token');
    const resend = await app.inject({
      method: 'POST', url: '/api/v1/storefront/account/verify/resend',
      headers: { 'x-storefront-domain': 'shop.ae' }, payload: { email: 'customer@example.test' },
    });
    expect(resend.statusCode).toBe(202);

    const profile = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/account',
      headers: { 'x-storefront-domain': 'shop.ae', authorization: 'Bearer customer-token' },
    });
    expect(profile.statusCode).toBe(200);

    const orders = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/account/orders',
      headers: { 'x-storefront-domain': 'shop.ae', authorization: 'Bearer customer-token' },
    });
    expect(orders.statusCode).toBe(200);
    const forgot = await app.inject({
      method: 'POST', url: '/api/v1/storefront/account/password/forgot',
      headers: { 'x-storefront-domain': 'shop.ae' }, payload: { email: 'customer@example.test', orgId: 'org_b' },
    });
    expect(forgot.statusCode).toBe(202);
    expect(calls[0]).toMatchObject({ method: 'register', orgId: 'org_a', email: 'customer@example.test' });
    expect(calls[1]).toEqual({ method: 'verifyEmail', orgId: 'org_a', email: 'customer@example.test', code: '123456' });
    expect(calls[2]).toEqual({ method: 'resendVerification', orgId: 'org_a', email: 'customer@example.test' });
    expect(calls[3]).toEqual({ method: 'profile', orgId: 'org_a', token: 'customer-token' });
    expect(calls[4]).toEqual({ method: 'orders', orgId: 'org_a', token: 'customer-token' });
    expect(calls[5]).toEqual({ method: 'requestPasswordReset', orgId: 'org_a', email: 'customer@example.test' });
    await app.close();
  });

  it('rate limits repeated authentication attempts by client and route', async () => {
    const app = await buildApp({
      catalog: createCatalog(),
      resolveSession,
      adminAuth: { async login() { throw new AppError('UNAUTHORIZED', 401, 'Invalid email or password'); } },
    });
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await app.inject({
        method: 'POST', url: '/api/v1/admin/auth/login',
        payload: { email: 'owner@example.test', password: 'incorrect' },
      });
      expect(response.statusCode).toBe(401);
    }
    const blocked = await app.inject({
      method: 'POST', url: '/api/v1/admin/auth/login',
      payload: { email: 'owner@example.test', password: 'incorrect' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
    await app.close();
  });
});
