import { describe, expect, it } from 'vitest';
import type {
  CartView,
  CreatedCart,
  StorefrontCheckoutService,
} from './checkout.js';
import { buildApp, type CatalogService } from './app.js';
import type { StorefrontDeliveryService } from './delivery-options.js';

const emptyCart: CartView = {
  id: 'cart_1',
  currency: 'AED',
  marketCode: 'UAE',
  status: 'ACTIVE',
  lines: [],
  subtotalMinor: 0,
};

function fakeCheckout(calls: Array<{ method: string; orgId: string }>): StorefrontCheckoutService {
  return {
    async createCart(orgId): Promise<CreatedCart> {
      calls.push({ method: 'create', orgId });
      return { ...emptyCart, token: 'a-secure-cart-token-with-length' };
    },
    async getCart(orgId) {
      calls.push({ method: 'get', orgId });
      return emptyCart;
    },
    async addLine(orgId) {
      calls.push({ method: 'addLine', orgId });
      return emptyCart;
    },
    async removeLine(orgId) {
      calls.push({ method: 'removeLine', orgId });
      return emptyCart;
    },
    async checkout(orgId) {
      calls.push({ method: 'checkout', orgId });
      return {
        orderId: 'order_1',
        orderNumber: 'GNM-1',
        status: 'CONFIRMED',
        totalMinor: 10000,
        currency: 'AED',
      };
    },
  };
}

const unusedCatalog: CatalogService = {
  async list() { return []; },
  async get() { return null; },
  async create() { throw new Error('not used'); },
  async update() { throw new Error('not used'); },
};

describe('storefront cart routes', () => {
  it('derives the organization from the storefront domain, not request input', async () => {
    const calls: Array<{ method: string; orgId: string }> = [];
    const app = await buildApp({
      catalog: unusedCatalog,
      checkout: fakeCheckout(calls),
      resolveSession: async () => null,
      resolveStorefront: async (host) => host === 'shop.ae' ? { orgId: 'org_a' } : null,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/storefront/carts',
      headers: { 'x-storefront-domain': 'shop.ae' },
      payload: { currency: 'AED', marketCode: 'UAE', orgId: 'org_b' },
    });
    expect(response.statusCode).toBe(201);
    expect(calls).toEqual([{ method: 'create', orgId: 'org_a' }]);
    await app.close();
  });

  it('requires the opaque cart token for cart access', async () => {
    const app = await buildApp({
      catalog: unusedCatalog,
      checkout: fakeCheckout([]),
      resolveSession: async () => null,
      resolveStorefront: async () => ({ orgId: 'org_a' }),
    });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/carts/cart_1',
      headers: { 'x-storefront-domain': 'shop.ae' },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('CART_TOKEN_REQUIRED');
    await app.close();
  });

  it('validates checkout fields before the service call', async () => {
    const calls: Array<{ method: string; orgId: string }> = [];
    const app = await buildApp({
      catalog: unusedCatalog,
      checkout: fakeCheckout(calls),
      resolveSession: async () => null,
      resolveStorefront: async () => ({ orgId: 'org_a' }),
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/storefront/carts/cart_1/checkout',
      headers: {
        'x-storefront-domain': 'shop.ae',
        'x-cart-token': 'a-secure-cart-token-with-length',
      },
      payload: { provider: 'safepay' },
    });
    expect(response.statusCode).toBe(400);
    expect(calls).toEqual([]);
    await app.close();
  });
});

describe('storefront delivery options route', () => {
  function fakeDelivery(calls: Array<{ orgId: string; input: unknown }>): StorefrontDeliveryService {
    return {
      async options(orgId, input) {
        calls.push({ orgId, input });
        return { currency: 'AED', zoneName: 'UAE cities', days: [] };
      },
    };
  }

  it('takes the organization from the storefront domain and validates the query', async () => {
    const calls: Array<{ orgId: string; input: unknown }> = [];
    const app = await buildApp({
      catalog: unusedCatalog,
      delivery: fakeDelivery(calls),
      resolveSession: async () => null,
      resolveStorefront: async (host) => (host === 'shop.ae' ? { orgId: 'org_a' } : null),
    });
    const ok = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/delivery/options?country=AE&city=Dubai&currency=AED&subtotalMinor=12000&orgId=org_b',
      headers: { 'x-storefront-domain': 'shop.ae' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().data).toEqual({ currency: 'AED', zoneName: 'UAE cities', days: [] });
    expect(calls).toEqual([
      { orgId: 'org_a', input: { country: 'AE', city: 'Dubai', currency: 'AED', subtotalMinor: 12_000, days: 14 } },
    ]);

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/delivery/options?country=AE&currency=AED&days=500',
      headers: { 'x-storefront-domain': 'shop.ae' },
    });
    expect(invalid.statusCode).toBe(400);

    const unknown = await app.inject({
      method: 'GET',
      url: '/api/v1/storefront/delivery/options?country=AE&city=Dubai&currency=AED',
      headers: { 'x-storefront-domain': 'other.example' },
    });
    expect(unknown.statusCode).toBe(404);
    expect(calls).toHaveLength(1);
    await app.close();
  });
});
