import { z } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const permissionKeys = [
  'org.manage',
  'markets.manage',
  'stores.manage',
  'staff.manage',
  'roles.manage',
  'catalog.view',
  'catalog.manage',
  'inventory.view',
  'inventory.manage',
  'pricing.manage',
  'delivery.manage',
  'orders.view',
  'orders.manage',
  'orders.refund',
  'customers.view',
  'customers.manage',
  'content.manage',
  'marketing.manage',
  'integrations.manage',
  'analytics.view',
  'finance.view',
  'audit.view',
] as const;

export const permissionSchema = z.enum(permissionKeys);
export type Permission = z.infer<typeof permissionSchema>;

export const actorSchema = z.object({
  userId: z.string().min(1),
  membershipId: z.string().min(1),
  permissions: z.array(permissionSchema),
  scope: z.object({
    countryIds: z.array(z.string()).default([]),
    cityIds: z.array(z.string()).default([]),
    storeIds: z.array(z.string()).default([]),
    locationIds: z.array(z.string()).default([]),
    all: z.boolean().default(false),
  }),
});
export type Actor = z.infer<typeof actorSchema>;

export function requirePermission(actor: Actor, permission: Permission): void {
  if (!actor.permissions.includes(permission)) {
    throw new AppError('FORBIDDEN', 403, 'You do not have permission to perform this action');
  }
}

export const defaultRoles: ReadonlyArray<{
  name: string;
  permissions: readonly Permission[];
}> = [
  { name: 'Owner', permissions: permissionKeys },
  { name: 'Organization Admin', permissions: permissionKeys.filter((p) => p !== 'org.manage') },
  {
    name: 'Country Manager',
    permissions: permissionKeys.filter((p) => !['org.manage', 'integrations.manage'].includes(p)),
  },
  {
    name: 'City Manager',
    permissions: permissionKeys.filter((p) =>
      [
        'catalog.view',
        'inventory.view',
        'inventory.manage',
        'orders.view',
        'orders.manage',
        'customers.view',
        'analytics.view',
      ].includes(p),
    ),
  },
  {
    name: 'Store Manager',
    permissions: [
      'catalog.view',
      'inventory.view',
      'inventory.manage',
      'orders.view',
      'orders.manage',
      'customers.view',
      'analytics.view',
    ],
  },
  { name: 'Catalog Manager', permissions: ['catalog.view', 'catalog.manage', 'pricing.manage'] },
  { name: 'Inventory Manager', permissions: ['catalog.view', 'inventory.view', 'inventory.manage'] },
  {
    name: 'Fulfillment Manager',
    permissions: ['inventory.view', 'orders.view', 'orders.manage', 'delivery.manage'],
  },
  {
    name: 'Marketing Manager',
    permissions: ['catalog.view', 'content.manage', 'marketing.manage', 'analytics.view'],
  },
  { name: 'Customer Support', permissions: ['orders.view', 'customers.view', 'customers.manage'] },
  { name: 'Finance', permissions: ['orders.view', 'orders.refund', 'finance.view', 'analytics.view'] },
  { name: 'Analyst', permissions: ['catalog.view', 'inventory.view', 'orders.view', 'analytics.view'] },
  { name: 'Content Editor', permissions: ['catalog.view', 'content.manage'] },
  { name: 'Developer / Integration Manager', permissions: ['integrations.manage', 'audit.view'] },
] as const;

export const currencyCodeSchema = z
  .string()
  .regex(/^[A-Z]{3}$/, 'Currency must be an ISO-4217 code');

export const moneySchema = z.object({
  amountMinor: z.number().int(),
  currency: currencyCodeSchema,
});
export type Money = z.infer<typeof moneySchema>;

export function multiplyMoney(money: Money, quantity: number): Money {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new AppError('INVALID_QUANTITY', 400, 'Quantity must be a non-negative integer');
  }
  return { amountMinor: money.amountMinor * quantity, currency: money.currency };
}

export function addMoney(left: Money, right: Money): Money {
  if (left.currency !== right.currency) {
    throw new AppError('CURRENCY_MISMATCH', 400, 'Currencies must match');
  }
  return { amountMinor: left.amountMinor + right.amountMinor, currency: left.currency };
}

export const orderStatuses = [
  'DRAFT',
  'PENDING_PAYMENT',
  'PAYMENT_FAILED',
  'PAID',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_DISPATCH',
  'DISPATCHED',
  'DELIVERED',
  'DELIVERY_FAILED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'RETURN_REQUESTED',
  'RETURNED',
  'REPLACEMENT_REQUESTED',
  'REPLACED',
] as const;

export const orderStatusSchema = z.enum(orderStatuses);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

const allowedOrderTransitions: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  DRAFT: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED'],
  PENDING_PAYMENT: ['PAID', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['PENDING_PAYMENT', 'CANCELLED'],
  PAID: ['CONFIRMED', 'REFUNDED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED', 'REFUNDED'],
  PREPARING: ['READY_FOR_DISPATCH', 'CANCELLED', 'REFUNDED'],
  READY_FOR_DISPATCH: ['DISPATCHED', 'CANCELLED', 'REFUNDED'],
  DISPATCHED: ['DELIVERED', 'DELIVERY_FAILED', 'RETURN_REQUESTED'],
  DELIVERED: ['RETURN_REQUESTED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'REPLACEMENT_REQUESTED'],
  DELIVERY_FAILED: ['READY_FOR_DISPATCH', 'CANCELLED', 'REFUNDED'],
  CANCELLED: ['REFUNDED'],
  PARTIALLY_REFUNDED: ['REFUNDED', 'RETURN_REQUESTED'],
  REFUNDED: [],
  RETURN_REQUESTED: ['RETURNED', 'REPLACEMENT_REQUESTED'],
  RETURNED: ['REFUNDED', 'REPLACEMENT_REQUESTED'],
  REPLACEMENT_REQUESTED: ['REPLACED', 'CANCELLED'],
  REPLACED: ['DELIVERED'],
};

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!allowedOrderTransitions[from].includes(to)) {
    throw new AppError('INVALID_ORDER_TRANSITION', 409, `Cannot move order from ${from} to ${to}`);
  }
}

export const productSlugSchema = z.string().trim().max(200).regex(/^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/);

/** Turns a storefront path like "bahrain/12-red-roses" or "red-&-gold-hamper" into a product slug. */
export function productSlugFromPath(path: string): string {
  return path
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, '-and-')
    .split('/')
    .map((segment) => segment.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .join('--');
}

export const marketCodeSchema = z.string().trim().regex(/^[A-Z]{2}$/, 'Market code must be a 2-letter country code');

/** A fixed price for one market that replaces the converted price. */
export const marketPriceSchema = moneySchema.extend({ marketCode: marketCodeSchema });
export type MarketPrice = z.infer<typeof marketPriceSchema>;

export const productVariantSchema = z.object({
  sku: z.string().trim().min(1),
  title: z.string().trim().min(1),
  /** Base price, always in the organization's base currency. */
  price: moneySchema,
  compareAt: moneySchema.optional(),
  marketPrices: z
    .array(marketPriceSchema)
    .default([])
    .refine(
      (prices) => new Set(prices.map((price) => price.marketCode)).size === prices.length,
      'Only one override per market',
    ),
  optionValues: z.record(z.string(), z.string()).default({}),
  inventoryTracked: z.boolean().default(false),
});
export type ProductVariant = z.infer<typeof productVariantSchema>;

export const productInputSchema = z.object({
  title: z.string().trim().min(1).max(240),
  /** Lowercase words joined by '-'; '--' separates a path segment (e.g. 'bahrain--red-roses'). */
  slug: productSlugSchema,
  description: z.string().default(''),
  /** Plain text shown under "Care Instructions" on the product page; one tip per line. */
  careInstructions: z.string().max(5000).default(''),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
  productType: z.string().trim().max(120).default(''),
  vendor: z.string().trim().max(120).default('giftsnmoments'),
  tags: z.array(z.string().trim().min(1).max(80)).default([]),
  storeIds: z.array(z.string().trim().min(1)).default([]),
  personalizationFields: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        type: z.enum(['TEXT', 'TEXTAREA', 'NUMBER', 'DATE', 'IMAGE', 'SELECT']),
        required: z.boolean().default(false),
        options: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  variants: z.array(productVariantSchema).min(1),
  media: z
    .array(
      z.object({
        sourceUrl: z.string().min(1),
        /** Object-storage key when the image lives in our bucket; kept so edits don't orphan it. */
        storageKey: z.string().max(500).optional(),
        /** Where the image was copied from. */
        originUrl: z.string().max(2000).optional(),
        alt: z.string().default(''),
        position: z.number().int().nonnegative(),
      }),
    )
    .default([]),
});
export type ProductInput = z.infer<typeof productInputSchema>;

/**
 * A partial update. Not `productInputSchema.partial()`: zod still applies `.default()` to omitted
 * fields there, so a PATCH of `{ status }` would reset media, tags, description and so on.
 */
const productShape = productInputSchema.shape;
export const productUpdateSchema = z.object({
  title: productShape.title.optional(),
  slug: productShape.slug.optional(),
  description: productShape.description.unwrap().optional(),
  careInstructions: productShape.careInstructions.unwrap().optional(),
  status: productShape.status.unwrap().optional(),
  productType: productShape.productType.unwrap().optional(),
  vendor: productShape.vendor.unwrap().optional(),
  tags: productShape.tags.unwrap().optional(),
  storeIds: productShape.storeIds.unwrap().optional(),
  personalizationFields: productShape.personalizationFields.unwrap().optional(),
  variants: productShape.variants.optional(),
  media: productShape.media.unwrap().optional(),
});
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

export const pricingMarketUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
  rateMode: z.enum(['AUTO', 'MANUAL']).optional(),
  /** Decimal string, e.g. "75.81"; required when switching to MANUAL. */
  manualRate: z.string().trim().regex(/^\d{1,9}(\.\d{1,12})?$/).optional(),
  markupBasisPoints: z.number().int().min(0).max(100_000).optional(),
  roundToMinor: z.number().int().min(1).max(1_000_000).optional(),
  /** Fixed fee on every order in the market, in minor units; 0 turns it off. */
  platformFeeMinor: z.number().int().min(0).max(10_000_000).optional(),
});
export type PricingMarketUpdate = z.infer<typeof pricingMarketUpdateSchema>;
// Extensionless: the web app's bundler does not map .js to .ts inside workspace packages.
export * from './filters';
