'use client';

export interface CartLine {
  productId: string;
  slug: string;
  title: string;
  variantSku: string;
  variantTitle: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  imageUrl?: string;
  personalization: Record<string, string>;
}

export interface CartView {
  id: string;
  currency: string;
  marketCode: string;
  status: 'ACTIVE' | 'CONVERTED' | 'ABANDONED';
  lines: CartLine[];
  subtotalMinor: number;
}

interface StoredCartIdentity {
  id: string;
  token: string;
  currency: string;
}

const identityKey = 'gnm-cart-v1';
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
const configuredDomain = process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN;

function domain(): string {
  return configuredDomain ?? window.location.hostname;
}

function identity(): StoredCartIdentity | null {
  const raw = window.localStorage.getItem(identityKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredCartIdentity;
  } catch (error) {
    // Forget the cart only when the API says it is gone; network errors and aborted requests
    // (e.g. a navigation during the fetch) must not drop the shopper's bag.
    if (error instanceof StoreRequestError && [401, 403, 404].includes(error.status)) {
      window.localStorage.removeItem(identityKey);
      return null;
    }
    throw error;
  }
}

class StoreRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-storefront-domain': domain(),
      ...(token ? { 'x-cart-token': token } : {}),
      ...init.headers,
    },
  });
  const payload = (await response.json()) as { data?: T; error?: { message: string } };
  if (!response.ok || !payload.data) throw new StoreRequestError(payload.error?.message ?? 'Store request failed', response.status);
  return payload.data;
}

async function ensureCart(currency: string): Promise<StoredCartIdentity> {
  const current = identity();
  if (current?.currency === currency) return current;
  const created = await request<CartView & { token: string }>('/storefront/carts', {
    method: 'POST',
    body: JSON.stringify({ currency, marketCode: currency === 'PKR' ? 'PK' : 'AE' }),
  });
  const next = { id: created.id, token: created.token, currency: created.currency };
  window.localStorage.setItem(identityKey, JSON.stringify(next));
  return next;
}

export async function addToCart(input: {
  productId: string;
  variantSku: string;
  currency: string;
  quantity: number;
  personalization: Record<string, string>;
}): Promise<CartView> {
  const cart = await ensureCart(input.currency);
  return request(
    `/storefront/carts/${cart.id}/lines`,
    { method: 'POST', body: JSON.stringify(input) },
    cart.token,
  );
}

export async function loadCart(): Promise<CartView | null> {
  const cart = identity();
  if (!cart) return null;
  try {
    return await request(`/storefront/carts/${cart.id}`, {}, cart.token);
  } catch (error) {
    // Forget the cart only when the API says it is gone; network errors and aborted requests
    // (e.g. a navigation during the fetch) must not drop the shopper's bag.
    if (error instanceof StoreRequestError && [401, 403, 404].includes(error.status)) {
      window.localStorage.removeItem(identityKey);
      return null;
    }
    throw error;
  }
}

export async function removeCartLine(variantSku: string): Promise<CartView> {
  const cart = identity();
  if (!cart) throw new Error('Cart not found');
  return request(
    `/storefront/carts/${cart.id}/lines/${encodeURIComponent(variantSku)}`,
    { method: 'DELETE' },
    cart.token,
  );
}

export type PaymentProvider = 'cod' | 'safepay' | 'jazzcash' | 'easypaisa' | 'azanpay';

export interface CheckoutAddress {
  country: string;
  city: string;
  /** Apartment & floor no. / villa no. */
  line1: string;
  building?: string;
  floor?: string;
  directions?: string;
  addressType?: 'HOME' | 'OFFICE' | 'OTHER';
  postalCode?: string;
}

export async function checkoutCart(input: {
  /** The sender: pays, and gets order updates. */
  customer: { email: string; name: string; phone: string };
  recipient?: { name: string; phone: string };
  surpriseGift?: boolean;
  shippingAddress: CheckoutAddress;
  provider: PaymentProvider;
  promotionCode?: string;
  /** Local delivery date (YYYY-MM-DD) and slot from `loadDeliveryOptions`; required when the zone has slots. */
  delivery?: { date?: string; slotCode?: string };
  giftMessage?: string;
  deliveryInstructions?: string;
}): Promise<{
  orderId: string;
  orderNumber: string;
  status: string;
  totalMinor: number;
  currency: string;
  checkoutUrl?: string;
}> {
  const cart = identity();
  if (!cart) throw new Error('Cart not found');
  const origin = window.location.origin;
  const result = await request<{
    orderId: string;
    orderNumber: string;
    status: string;
    totalMinor: number;
    currency: string;
    checkoutUrl?: string;
  }>(
    `/storefront/carts/${cart.id}/checkout`,
    {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        successUrl: `${origin}/order-confirmed`,
        cancelUrl: `${origin}/checkout?payment=cancelled`,
      }),
    },
    cart.token,
  );
  window.localStorage.removeItem(identityKey);
  return result;
}

export interface DeliverySlotOption {
  code: string;
  label: string;
  startHour: number;
  endHour: number;
  chargeMinor: number;
  available: boolean;
  remaining?: number;
}

export interface DeliveryDayOption {
  date: string;
  sameDay: boolean;
  available: boolean;
  chargeMinor: number;
  slots: DeliverySlotOption[];
}

/** Dates and time slots the shopper can choose for a city, priced for the given subtotal. */
export async function loadDeliveryOptions(input: {
  country: string;
  city: string;
  currency: string;
  subtotalMinor?: number;
  days?: number;
}): Promise<{ currency: string; zoneName: string; days: DeliveryDayOption[] }> {
  const params = new URLSearchParams({ country: input.country, city: input.city, currency: input.currency });
  if (input.subtotalMinor !== undefined) params.set('subtotalMinor', String(input.subtotalMinor));
  if (input.days !== undefined) params.set('days', String(input.days));
  return request(`/storefront/delivery/options?${params.toString()}`);
}

/** Sets a line's quantity (and personalisation) by re-adding it: the API replaces an existing line for the same SKU. */
export async function updateCartLine(
  line: Pick<CartLine, 'productId' | 'variantSku' | 'personalization'>,
  currency: string,
  changes: { quantity: number; personalization?: Record<string, string> },
): Promise<CartView> {
  return addToCart({
    productId: line.productId,
    variantSku: line.variantSku,
    currency,
    quantity: changes.quantity,
    personalization: changes.personalization ?? line.personalization,
  });
}

export interface CartQuote {
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  deliveryMinor: number;
  platformFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  promotionCode?: string;
}

/** Server-side totals for the cart page: items, delivery, platform fee, tax and a discount code. */
export async function quoteCart(input: {
  shippingAddress: { country: string; city: string };
  delivery?: { date?: string; slotCode?: string };
  promotionCode?: string;
  customerEmail?: string;
}): Promise<CartQuote> {
  const cart = identity();
  if (!cart) throw new Error('Cart not found');
  return request(`/storefront/carts/${cart.id}/quote`, { method: 'POST', body: JSON.stringify(input) }, cart.token);
}

/** Payment methods this store can take for a currency, online gateways first, cash on delivery last. */
export async function loadPaymentMethods(currency: string): Promise<PaymentProvider[]> {
  const result = await request<{ methods: PaymentProvider[] }>(`/storefront/payment-methods?currency=${encodeURIComponent(currency)}`);
  return result.methods;
}
