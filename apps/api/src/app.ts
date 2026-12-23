import Fastify, { type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { z } from 'zod';
import { priceVariantForMarket, resolveMarketPrice, type MarketPricing } from '@gnm/commerce';
import { Collection, loadPricingMarket, Product, type StoredProduct } from '@gnm/db';
import type { AdminPricingService } from './pricing.js';
import {
  AppError,
  buildFacets,
  currencyCodeSchema,
  DEFAULT_FACETS,
  isFacetId,
  parseFacetQuery,
  parseSort,
  type FacetGroup,
  type FacetId,
  type FacetSelection,
  type SortOption,
  marketCodeSchema,
  productInputSchema,
  productVariantSchema,
  productSlugSchema,
  pricingMarketUpdateSchema,
  productUpdateSchema,
  requirePermission,
  orderStatusSchema,
  permissionSchema,
  type Actor,
  type OrderStatus,
  type Permission,
  type ProductInput,
  type ProductUpdate,
} from '@gnm/shared';
import {
  cartLineSchema,
  checkoutSchema,
  quoteSchema,
  createCartSchema,
  type StorefrontCheckoutService,
} from './checkout.js';
import { deliveryOptionsQuerySchema, type StorefrontDeliveryService } from './delivery-options.js';
import { orderIndexQuerySchema, type AdminOrderIndexService } from './order-index.js';
import { productIndexQuerySchema, type AdminProductIndexService } from './product-index.js';
import type {
  PaymentProviderName,
  WebhookRequest,
} from '@gnm/payments';

export interface Session {
  orgId: string;
  actor: Actor;
}

export interface CatalogProduct {
  id: string;
  orgId: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  storeIds?: string[];
  variants: ProductInput['variants'];
  description?: string;
  careInstructions?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  personalizationFields?: ProductInput['personalizationFields'];
  media?: ProductInput['media'];
}

export interface CatalogService {
  list(orgId: string, actor: Actor): Promise<CatalogProduct[]>;
  get(orgId: string, actor: Actor, id: string): Promise<CatalogProduct | null>;
  create(orgId: string, actor: Actor, input: ProductInput): Promise<CatalogProduct>;
  update(orgId: string, actor: Actor, id: string, input: ProductUpdate): Promise<CatalogProduct | null>;
}

export interface AdminAuthResult {
  accessToken: string;
  expiresIn: number;
  user: { id: string; email: string; name: string };
  actor: Actor;
}

export interface AdminAuthService {
  login(email: string, password: string): Promise<AdminAuthResult>;
}

export interface AdminPasswordService {
  requestReset(email: string): Promise<void>;
  reset(token: string, password: string): Promise<void>;
}

export interface AdminScope {
  all: boolean;
  countryIds: string[];
  cityIds: string[];
  storeIds: string[];
  locationIds: string[];
}

export interface AdminRoleRecord {
  id: string;
  name: string;
  system: boolean;
  permissions: Permission[];
}

export interface AdminStaffRecord {
  membershipId: string;
  userId: string;
  email: string;
  name: string;
  roleId: string;
  roleName: string;
  status: 'INVITED' | 'ACTIVE' | 'DISABLED';
  scope: AdminScope;
}

export interface AdminIdentityService {
  listRoles(orgId: string, actor: Actor): Promise<AdminRoleRecord[]>;
  createRole(
    orgId: string,
    actor: Actor,
    input: { name: string; permissions: Permission[] },
  ): Promise<AdminRoleRecord>;
  updateRole(
    orgId: string,
    actor: Actor,
    input: { roleId: string; name?: string; permissions?: Permission[] },
  ): Promise<AdminRoleRecord>;
  deleteRole(orgId: string, actor: Actor, roleId: string): Promise<void>;
  listStaff(orgId: string, actor: Actor): Promise<AdminStaffRecord[]>;
  invite(
    orgId: string,
    actor: Actor,
    input: { email: string; name: string; roleId: string; scope: AdminScope },
  ): Promise<{ membershipId: string; delivery: 'SENT' | 'NOT_CONFIGURED' }>;
  updateMembership(
    orgId: string,
    actor: Actor,
    input: {
      membershipId: string;
      roleId?: string;
      status?: 'ACTIVE' | 'DISABLED';
      scope?: AdminScope;
    },
  ): Promise<{ membershipId: string; status: 'INVITED' | 'ACTIVE' | 'DISABLED' }>;
  acceptInvitation(
    orgId: string,
    input: { token: string; name: string; password: string },
  ): Promise<void>;
}

export interface AdminOrderRecord {
  id: string;
  number: string;
  status: OrderStatus;
  fulfillmentLocationId: string;
  currency?: string;
  totalMinor?: number;
  paymentProvider?: string;
  paymentStatus?: string;
  refundedMinor?: number;
  customerName?: string;
  attention?: string;
  deliveryDate?: string;
  createdAt?: string;
}

export interface AdminOrderDetail extends AdminOrderRecord {
  customer: { email: string; name: string; phone: string };
  shippingAddress: { country: string; city: string; line1: string; postalCode?: string };
  lines: Array<{
    productId: string;
    variantSku: string;
    title: string;
    quantity: number;
    unitPriceMinor: number;
    totalMinor: number;
    personalization: Record<string, string>;
  }>;
  totals: { subtotalMinor: number; discountMinor: number; deliveryMinor: number; taxMinor: number; totalMinor: number };
  delivery?: { date: string; slotCode?: string; sameDay: boolean };
  giftMessage?: string;
  statusHistory: Array<{ status: string; at: string; actorId: string; note?: string }>;
  refunds: Array<{ id: string; amountMinor: number; status: string; reason: string; createdAt?: string }>;
}

export interface AdminInventoryRecord {
  id: string;
  productId: string;
  variantSku: string;
  locationId: string;
  onHand: number;
  reserved: number;
  reorderPoint?: number;
}

export interface AdminOperationsService {
  listOrders(
    orgId: string,
    actor: Actor,
    input: { status?: OrderStatus | undefined; q?: string | undefined; attention?: boolean | undefined; limit: number },
  ): Promise<AdminOrderRecord[]>;
  getOrder(orgId: string, actor: Actor, orderId: string): Promise<AdminOrderDetail>;
  transitionOrder(
    orgId: string,
    actor: Actor,
    input: { orderId: string; status: OrderStatus; note?: string | undefined },
  ): Promise<AdminOrderRecord>;
  listInventory(
    orgId: string,
    actor: Actor,
    input: { locationId?: string | undefined; limit: number },
  ): Promise<AdminInventoryRecord[]>;
  adjustInventory(
    orgId: string,
    actor: Actor,
    input: {
      productId: string;
      variantSku: string;
      locationId: string;
      delta: number;
      reason: 'RECEIVED' | 'CORRECTION' | 'DAMAGE' | 'RETURN' | 'TRANSFER';
      note?: string | undefined;
    },
  ): Promise<AdminInventoryRecord>;
  transferInventory(
    orgId: string,
    actor: Actor,
    input: {
      productId: string;
      variantSku: string;
      fromLocationId: string;
      toLocationId: string;
      quantity: number;
      note?: string | undefined;
    },
  ): Promise<{ from: AdminInventoryRecord; to: AdminInventoryRecord }>;
}

export interface PaymentProviderActor {
  kind: 'provider';
  id: PaymentProviderName;
}

export interface PaymentRefundRecord {
  id: string;
  orderId: string;
  provider: PaymentProviderName;
  amountMinor: number;
  currency: string;
  status: 'PENDING_PROVIDER' | 'SUBMITTED' | 'COMPLETED' | 'FAILED';
}

export interface PaymentOperationsService {
  processWebhook(
    orgId: string,
    actor: PaymentProviderActor,
    input: WebhookRequest,
  ): Promise<{ accepted: true; duplicate: boolean }>;
  refund(
    orgId: string,
    actor: Actor,
    input: {
      orderId: string;
      amountMinor: number;
      reason: string;
      idempotencyKey: string;
    },
  ): Promise<PaymentRefundRecord>;
}

export interface CustomerAuthResult {
  accessToken: string;
  expiresIn: number;
  customer: { id: string; email: string; name: string };
}

export interface CustomerAuthService {
  /** Creates (or restarts) an unverified account and emails a code; no session is issued until it is verified. */
  register(
    orgId: string,
    input: { email: string; name: string; password: string },
  ): Promise<{ email: string; verificationRequired: true }>;
  verifyEmail(orgId: string, input: { email: string; code: string }): Promise<CustomerAuthResult>;
  resendVerification(orgId: string, email: string): Promise<void>;
  login(orgId: string, input: { email: string; password: string }): Promise<CustomerAuthResult>;
  profile(orgId: string, token: string): Promise<{
    id: string;
    email: string;
    name: string;
    phone?: string | undefined;
    loyaltyPoints?: number | undefined;
    referralCode?: string | undefined;
    addresses: Array<Record<string, string>>;
  }>;
  orders(orgId: string, token: string): Promise<Array<{
    id: string;
    number: string;
    status: string;
    totalMinor: number;
    currency: string;
  }>>;
  updateProfile(
    orgId: string,
    token: string,
    input: { name?: string; phone?: string; marketingConsent?: boolean },
  ): Promise<{ id: string; email: string; name: string; phone?: string; loyaltyPoints?: number; referralCode?: string; addresses: Array<Record<string, string>> }>;
  addAddress(
    orgId: string,
    token: string,
    input: { label: string; country: string; city: string; line1: string; postalCode?: string },
  ): Promise<{ id: string; label: string; country: string; city: string; line1: string; postalCode?: string }>;
  deleteAddress(orgId: string, token: string, addressId: string): Promise<void>;
  requestPasswordReset(orgId: string, email: string): Promise<void>;
  resetPassword(orgId: string, input: { token: string; password: string }): Promise<void>;
}

export interface AdminCustomerRecord {
  id: string;
  email: string;
  name: string;
  phone?: string;
  status: 'ACTIVE' | 'DISABLED';
  marketingConsent: boolean;
  orderCount: number;
  lastOrderAt?: string;
}

export interface AdminCustomerService {
  list(
    orgId: string,
    actor: Actor,
    input: { query?: string; limit: number },
  ): Promise<AdminCustomerRecord[]>;
  update(
    orgId: string,
    actor: Actor,
    input: {
      customerId: string;
      name?: string;
      status?: 'ACTIVE' | 'DISABLED';
      marketingConsent?: boolean;
    },
  ): Promise<AdminCustomerRecord>;
}

export interface ContentPageRecord {
  id: string;
  title: string;
  slug: string;
  locale: string;
  body: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  seoTitle?: string;
  seoDescription?: string;
  updatedAt?: string;
}

export interface RedirectRecord {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  active: boolean;
}

export interface AuditRecord {
  id: string;
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt?: string;
}

export interface AdminCmsService {
  listPages(orgId: string, actor: Actor): Promise<ContentPageRecord[]>;
  createPage(orgId: string, actor: Actor, input: Omit<ContentPageRecord, 'id' | 'updatedAt'>): Promise<ContentPageRecord>;
  updatePage(orgId: string, actor: Actor, input: { pageId: string } & Partial<Omit<ContentPageRecord, 'id' | 'updatedAt'>>): Promise<ContentPageRecord>;
  getPublishedPage(orgId: string, input: { slug: string; locale: string }): Promise<ContentPageRecord | null>;
  /** Published pages whose slug starts with `${prefix}--` (e.g. blog posts), newest first, without bodies. */
  listPublishedPages(orgId: string, input: { prefix: string; locale: string; limit: number; offset: number }): Promise<{
    pages: Array<{ slug: string; title: string; excerpt: string; updatedAt?: string }>;
    total: number;
  }>;
  listRedirects(orgId: string, actor: Actor): Promise<RedirectRecord[]>;
  createRedirect(orgId: string, actor: Actor, input: Omit<RedirectRecord, 'id'>): Promise<RedirectRecord>;
  listAudit(orgId: string, actor: Actor, input: { limit: number }): Promise<AuditRecord[]>;
}

export interface AdminMarketService {
  snapshot(orgId: string, actor: Actor): Promise<{
    geographies: Array<{ id: string; kind: 'MARKET' | 'COUNTRY' | 'CITY'; parentId?: string; code: string; name: string; locale: string; currency: string; active: boolean }>;
    stores: Array<{ id: string; countryId: string; cityId: string; name: string; slug: string; timezone: string; currency: string; active: boolean }>;
    locations: Array<{ id: string; storeId: string; countryId: string; cityId: string; name: string; code: string; fulfilsOnlineOrders: boolean; active: boolean }>;
    deliveryPolicies: Array<{ id: string; name: string; countryCode: string; currency: string; active: boolean; zones: unknown[] }>;
    taxRules: Array<{ id: string; countryCode: string; rateBasisPoints: number; active: boolean }>;
  }>;
  createGeography(orgId: string, actor: Actor, input: { kind: 'MARKET' | 'COUNTRY' | 'CITY'; parentId?: string; code: string; name: string; locale: string; currency: string; timezoneOffsetMinutes: number }): Promise<{ id: string }>;
  createStore(orgId: string, actor: Actor, input: { countryId: string; cityId: string; name: string; slug: string; timezone: string; currency: string }): Promise<{ id: string }>;
  createLocation(orgId: string, actor: Actor, input: { storeId: string; countryId: string; cityId: string; name: string; code: string; fulfilsOnlineOrders: boolean }): Promise<{ id: string }>;
  createDeliveryPolicy(orgId: string, actor: Actor, input: DeliveryPolicyCreateInput): Promise<{ id: string }>;
  updateDeliveryPolicy(orgId: string, actor: Actor, id: string, input: DeliveryPolicyUpdateInput): Promise<{ id: string }>;
  upsertTaxRule(orgId: string, actor: Actor, input: { countryCode: string; rateBasisPoints: number; active: boolean }): Promise<{ id: string }>;
}

export interface AdminMarketingService {
  snapshot(orgId: string, actor: Actor): Promise<{
    promotions: Array<{ id: string; code?: string; title: string; kind: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY'; value: number; currency?: string; active: boolean }>;
    segments: Array<{ id: string; name: string; rules: Array<{ field: string; operator: string; value: string }>; active: boolean }>;
    campaigns: Array<{ id: string; name: string; channel: 'EMAIL' | 'SMS' | 'PUSH'; segmentId: string; subject?: string; status: 'DRAFT' | 'SCHEDULED' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED'; scheduledAt?: string }>;
    abandonedCheckoutCount: number;
    giftCards: Array<{ id: string; lastFour: string; currency: string; initialBalanceMinor: number; balanceMinor: number; status: 'ACTIVE' | 'DISABLED' | 'DEPLETED'; expiresAt?: string }>;
    loyaltyAccountCount: number;
    referrals: Array<{ id: string; customerId: string; code: string; uses: number; active: boolean }>;
  }>;
  createPromotion(orgId: string, actor: Actor, input: { code?: string; title: string; kind: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY'; value: number; currency?: string; startsAt?: Date; endsAt?: Date; usageLimit?: number; active: boolean }): Promise<{ id: string }>;
  createSegment(orgId: string, actor: Actor, input: { name: string; rules: Array<{ field: string; operator: string; value: string }> }): Promise<{ id: string }>;
  createCampaign(orgId: string, actor: Actor, input: { name: string; channel: 'EMAIL' | 'SMS' | 'PUSH'; segmentId: string; subject?: string; content: string; scheduledAt?: Date }): Promise<{ id: string; status: 'DRAFT' | 'SCHEDULED' }>;
  updateCampaignStatus(orgId: string, actor: Actor, input: { campaignId: string; status: 'SCHEDULED' | 'CANCELLED'; scheduledAt?: Date }): Promise<{ id: string; status: string }>;
  createGiftCard(orgId: string, actor: Actor, input: { currency: string; balanceMinor: number; expiresAt?: Date }): Promise<{ id: string; code: string }>;
  createReferral(orgId: string, actor: Actor, input: { customerId: string; code?: string }): Promise<{ id: string; code: string }>;
}

export interface StorefrontSeoService {
  sitemap(orgId: string): Promise<Array<{ path: string; updatedAt?: string }>>;
  resolveRedirect(orgId: string, path: string): Promise<{ toPath: string; statusCode: 301 | 302 } | null>;
}

export interface StorefrontFeedService {
  list(orgId: string): Promise<Array<{
    id: string;
    title: string;
    slug: string;
    path: string;
    description: string;
    availability: 'in_stock' | 'out_of_stock';
    priceMinor: number;
    currency: string;
    imageUrl: string;
    brand: string;
  }>>;
}

export interface AdminIntegrationService {
  status(orgId: string, actor: Actor): Promise<Array<{ provider: string; status: 'CONNECTED' | 'DISABLED' | 'ERROR'; updatedAt?: string }>>;
  authorizeSearchConsole(orgId: string, actor: Actor): Promise<{ authorizationUrl: string }>;
  completeSearchConsole(orgId: string, actor: { kind: 'oauth'; id: 'google-search-console' }, input: { code: string; state: string }): Promise<void>;
  createMediaUpload(orgId: string, actor: Actor, input: { key: string }): Promise<{ uploadUrl: string; publicUrl: string; expiresAt: string }>;
}

const adminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(256),
});
const productImportSchema = z.object({
  products: z.array(productInputSchema).min(1).max(500),
});
const mediaUploadSchema = z.object({
  key: z.string().trim().min(1).max(512),
});

const adminPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

const adminPasswordResetSchema = z.object({
  token: z.string().min(32).max(512),
  password: z.string().min(12).max(256),
});

const orderListSchema = z.object({
  status: orderStatusSchema.optional(),
  q: z.string().trim().min(1).max(120).optional(),
  attention: z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const orderTransitionSchema = z.object({
  status: orderStatusSchema,
  note: z.string().trim().max(500).optional(),
});

const inventoryListSchema = z.object({
  locationId: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(250).default(100),
});

const inventoryAdjustmentSchema = z.object({
  productId: z.string().trim().min(1),
  variantSku: z.string().trim().min(1),
  locationId: z.string().trim().min(1),
  delta: z.number().int().refine((value) => value !== 0, 'Adjustment cannot be zero'),
  reason: z.enum(['RECEIVED', 'CORRECTION', 'DAMAGE', 'RETURN', 'TRANSFER']),
  note: z.string().trim().max(500).optional(),
});

const inventoryTransferSchema = z.object({
  productId: z.string().trim().min(1),
  variantSku: z.string().trim().min(1),
  fromLocationId: z.string().trim().min(1),
  toLocationId: z.string().trim().min(1),
  quantity: z.number().int().positive(),
  note: z.string().trim().max(500).optional(),
}).refine((input) => input.fromLocationId !== input.toLocationId, {
  message: 'Source and destination locations must differ',
});

const customerRegistrationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(256),
});

const customerEmailVerifySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  code: z.string().trim().regex(/^\d{6}$/),
});

const customerEmailOnlySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

const customerLoginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(256),
});

const customerPasswordRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

const customerPasswordResetSchema = z.object({
  token: z.string().min(32).max(512),
  password: z.string().min(12).max(256),
});

const customerProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(30).optional(),
  marketingConsent: z.boolean().optional(),
}).refine(
  (value) => value.name !== undefined || value.phone !== undefined || value.marketingConsent !== undefined,
  'At least one profile field is required',
);

const customerAddressSchema = z.object({
  label: z.string().trim().min(2).max(40),
  country: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  city: z.string().trim().min(2).max(100),
  line1: z.string().trim().min(5).max(300),
  postalCode: z.string().trim().max(30).optional(),
});

const paymentProviderSchema = z.enum(['safepay', 'jazzcash', 'easypaisa', 'azanpay']);

const refundSchema = z.object({
  amountMinor: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
});

const adminScopeSchema = z.object({
  all: z.boolean().default(false),
  countryIds: z.array(z.string().trim().min(1)).default([]),
  cityIds: z.array(z.string().trim().min(1)).default([]),
  storeIds: z.array(z.string().trim().min(1)).default([]),
  locationIds: z.array(z.string().trim().min(1)).default([]),
});

const roleCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  permissions: z.array(permissionSchema).min(1),
});

const roleUpdateSchema = roleCreateSchema.partial().refine(
  (value) => value.name !== undefined || value.permissions !== undefined,
  'At least one role field is required',
);

const staffInviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  name: z.string().trim().min(2).max(120),
  roleId: z.string().trim().min(1),
  scope: adminScopeSchema,
});

const membershipUpdateSchema = z.object({
  roleId: z.string().trim().min(1).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  scope: adminScopeSchema.optional(),
}).refine(
  (value) => value.roleId !== undefined || value.status !== undefined || value.scope !== undefined,
  'At least one membership field is required',
);

const invitationAcceptSchema = z.object({
  token: z.string().min(32).max(512),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(256),
});

const customerListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(250).default(100),
});

const customerUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  marketingConsent: z.boolean().optional(),
}).refine(
  (value) => value.name !== undefined || value.status !== undefined || value.marketingConsent !== undefined,
  'At least one customer field is required',
);

const contentPageSchema = z.object({
  title: z.string().trim().min(2).max(240),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  locale: z.string().trim().min(2).max(16),
  body: z.string().max(1_000_000),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
  seoTitle: z.string().trim().max(70).optional(),
  seoDescription: z.string().trim().max(180).optional(),
});

const contentPageUpdateSchema = contentPageSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  'At least one page field is required',
);

const redirectCreateSchema = z.object({
  fromPath: z.string().trim().startsWith('/').max(500),
  toPath: z.string().trim().startsWith('/').max(500),
  statusCode: z.union([z.literal(301), z.literal(302)]).default(301),
  active: z.boolean().default(true),
});

const auditListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(250).default(100),
});

const geographyCreateSchema = z.object({
  kind: z.enum(['MARKET', 'COUNTRY', 'CITY']),
  parentId: z.string().trim().min(1).optional(),
  code: z.string().trim().min(2).max(20).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  locale: z.string().trim().min(2).max(16),
  currency: currencyCodeSchema,
  timezoneOffsetMinutes: z.number().int().min(-720).max(840),
});

const storeCreateSchema = z.object({
  countryId: z.string().trim().min(1), cityId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  timezone: z.string().trim().min(3).max(80), currency: currencyCodeSchema,
});

const locationCreateSchema = z.object({
  storeId: z.string().trim().min(1), countryId: z.string().trim().min(1), cityId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(120), code: z.string().trim().min(2).max(40),
  fulfilsOnlineOrders: z.boolean().default(true),
});

const deliverySlotSchema = z.object({
  code: z.string().trim().min(1).max(40).transform((value) => value.toUpperCase()),
  label: z.string().trim().min(1).max(80),
  startHour: z.number().int().min(0).max(23),
  endHour: z.number().int().min(1).max(24),
  surchargeMinor: z.number().int().min(0).default(0),
  /** Orders per date; omit for unlimited. */
  capacity: z.number().int().min(0).optional(),
}).refine((slot) => slot.endHour > slot.startHour, 'Slot must end after it starts');

const deliveryZoneSchema = z.object({
  name: z.string().trim().min(2).max(120), cityCodes: z.array(z.string().trim().min(1)).min(1),
  baseChargeMinor: z.number().int().min(0), sameDaySurchargeMinor: z.number().int().min(0),
  cutoffLocalHour: z.number().int().min(0).max(23), freeDeliveryAboveMinor: z.number().int().min(0).optional(),
  slots: z.array(deliverySlotSchema).max(24).default([])
    .refine((slots) => new Set(slots.map((slot) => slot.code)).size === slots.length, 'Slot codes must be unique'),
});

export const deliveryPolicyCreateSchema = z.object({
  name: z.string().trim().min(2).max(120), countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  currency: currencyCodeSchema, timezoneOffsetMinutes: z.number().int().min(-720).max(840),
  maxAdvanceDays: z.number().int().min(0).max(365).default(30),
  zones: z.array(deliveryZoneSchema).min(1)
    .refine((zones) => new Set(zones.map((zone) => zone.name)).size === zones.length, 'Zone names must be unique'),
});
export type DeliveryPolicyCreateInput = z.infer<typeof deliveryPolicyCreateSchema>;

/** Country and currency are fixed after creation; slot bookings are keyed by policy and zone name. */
export const deliveryPolicyUpdateSchema = deliveryPolicyCreateSchema
  .pick({ name: true, timezoneOffsetMinutes: true, maxAdvanceDays: true, zones: true })
  .extend({ maxAdvanceDays: z.number().int().min(0).max(365), active: z.boolean() })
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Nothing to update');
export type DeliveryPolicyUpdateInput = z.infer<typeof deliveryPolicyUpdateSchema>;

const taxRuleUpsertSchema = z.object({
  countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  rateBasisPoints: z.number().int().min(0).max(10000), active: z.boolean().default(true),
});

const promotionCreateSchema = z.object({
  code: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase()).optional(),
  title: z.string().trim().min(2).max(120),
  kind: z.enum(['PERCENTAGE', 'FIXED', 'FREE_DELIVERY']),
  value: z.number().int().min(0), currency: currencyCodeSchema.optional(),
  startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional(),
  usageLimit: z.number().int().positive().optional(), active: z.boolean().default(true),
}).superRefine((input, context) => {
  if (input.kind === 'PERCENTAGE' && input.value > 10_000) context.addIssue({ code: 'custom', message: 'Percentage cannot exceed 100%' });
  if (input.kind === 'FIXED' && !input.currency) context.addIssue({ code: 'custom', message: 'Fixed discounts require currency' });
});

const segmentCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  rules: z.array(z.object({
    field: z.enum(['email', 'status', 'marketingConsent', 'country', 'city']),
    operator: z.enum(['equals', 'not_equals', 'contains']), value: z.string().trim().min(1).max(200),
  })).min(1).max(20),
});

const campaignCreateSchema = z.object({
  name: z.string().trim().min(2).max(120), channel: z.enum(['EMAIL', 'SMS', 'PUSH']),
  segmentId: z.string().trim().min(1), subject: z.string().trim().max(200).optional(),
  content: z.string().min(1).max(200_000), scheduledAt: z.coerce.date().optional(),
});

const campaignStatusSchema = z.object({
  status: z.enum(['SCHEDULED', 'CANCELLED']), scheduledAt: z.coerce.date().optional(),
});
const giftCardCreateSchema = z.object({
  currency: currencyCodeSchema,
  balanceMinor: z.number().int().positive().max(100_000_000),
  expiresAt: z.coerce.date().optional(),
});
const referralCreateSchema = z.object({
  customerId: z.string().trim().min(1),
  code: z.string().trim().min(4).max(32).regex(/^[A-Za-z0-9-]+$/).optional(),
});

export interface StorefrontCatalogService {
  list(
    orgId: string,
    input: { limit: number; marketCode: string; query?: string; productType?: string; slugs?: string[] },
  ): Promise<CatalogProduct[]>;
  getBySlug(orgId: string, slug: string, marketCode: string): Promise<CatalogProduct | null>;
  getCollection(
    orgId: string,
    path: string,
    marketCode: string,
    page: { limit: number; offset: number },
    listing?: StorefrontListingQuery,
  ): Promise<StorefrontCollectionPage | null>;
}

/** Shopper's filters and sort on a listing page. */
export interface StorefrontListingQuery {
  selection: FacetSelection;
  sort: SortOption;
}

export interface StorefrontCollectionPage {
  collection: { slug: string; path: string; title: string; description: string };
  products: CatalogProduct[];
  /** Products matching the filters. */
  total: number;
  /** Filter sidebar, with counts for this collection. */
  facets?: FacetGroup[];
  sort?: SortOption;
}

/** Upper bound of products a listing loads to filter in memory. */
const LISTING_MAX_PRODUCTS = 2_000;

/** Storefront collection paths: lowercase URL segments, e.g. "/flowers/for-bride". */
const collectionPathSchema = z.string().max(200).regex(/^(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)+$/);

function toCatalogProduct(document: {
  _id: { toString(): string };
  orgId: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  variants: unknown[];
  storeIds?: string[];
  description?: string;
  careInstructions?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  personalizationFields?: unknown[];
  media?: unknown[];
}): CatalogProduct {
  return {
    id: document._id.toString(),
    orgId: document.orgId,
    title: document.title,
    slug: document.slug,
    status: document.status,
    storeIds: document.storeIds ?? [],
    variants: document.variants as ProductInput['variants'],
    ...(document.description !== undefined ? { description: document.description } : {}),
    ...(document.careInstructions ? { careInstructions: document.careInstructions } : {}),
    ...(document.productType !== undefined ? { productType: document.productType } : {}),
    ...(document.vendor !== undefined ? { vendor: document.vendor } : {}),
    ...(document.tags !== undefined ? { tags: document.tags } : {}),
    ...(document.personalizationFields !== undefined
      ? {
          personalizationFields:
            document.personalizationFields as ProductInput['personalizationFields'],
        }
      : {}),
    ...(document.media !== undefined
      ? { media: document.media as ProductInput['media'] }
      : {}),
  };
}

function canAccessProduct(actor: Actor, product: Pick<CatalogProduct, 'storeIds'>): boolean {
  const storeIds = product.storeIds ?? [];
  return actor.scope.all || storeIds.some((id) => actor.scope.storeIds.includes(id));
}

function productScopeFilter(actor: Actor): Record<string, unknown> {
  if (actor.scope.all) return {};
  return { storeIds: { $in: actor.scope.storeIds } };
}

function assertProductScope(actor: Actor, storeIds: readonly string[] | undefined): void {
  if (
    !actor.scope.all &&
    (!storeIds?.length || storeIds.some((storeId) => !actor.scope.storeIds.includes(storeId)))
  ) {
    throw new AppError('FORBIDDEN', 403, 'Product is outside your store scope');
  }
}

type VariantPrices = ReadonlyArray<{
  sku: string;
  marketPrices?: ReadonlyArray<{ marketCode: string; amountMinor: number; currency: string }>;
}>;

/** A stable description of every per-market override, to tell whether an edit changes pricing. */
function marketPriceSignature(variants: VariantPrices | undefined): string {
  return (variants ?? [])
    .flatMap((variant) =>
      (variant.marketPrices ?? []).map((price) => `${variant.sku}|${price.marketCode}|${price.amountMinor}|${price.currency}`),
    )
    .sort()
    .join(',');
}

/** Per-market price overrides are pricing decisions: setting or clearing them needs pricing.manage. */
function assertMarketPriceChange(actor: Actor, next: VariantPrices | undefined, current?: VariantPrices): void {
  if (next === undefined) return;
  if (marketPriceSignature(next) !== marketPriceSignature(current)) requirePermission(actor, 'pricing.manage');
}

export function createMongoCatalogService(): CatalogService {
  return {
    async list(orgId, actor) {
      requirePermission(actor, 'catalog.view');
      const documents = await Product.find({ orgId, ...productScopeFilter(actor) })
        .sort({ title: 1 })
        .lean();
      return documents.map(toCatalogProduct).filter((product) => canAccessProduct(actor, product));
    },
    async get(orgId, actor, id) {
      requirePermission(actor, 'catalog.view');
      const document = await Product.findOne({ orgId, _id: id, ...productScopeFilter(actor) }).lean();
      if (!document) return null;
      const product = toCatalogProduct(document);
      return canAccessProduct(actor, product) ? product : null;
    },
    async create(orgId, actor, input) {
      requirePermission(actor, 'catalog.manage');
      assertProductScope(actor, input.storeIds);
      const document = await Product.create({
        orgId,
        ...input,
        source: { kind: 'CMS', importedAt: new Date() },
      });
      return toCatalogProduct(document);
    },
    async update(orgId, actor, id, input) {
      requirePermission(actor, 'catalog.manage');
      if (input.storeIds !== undefined) assertProductScope(actor, input.storeIds);
      const document = await Product.findOneAndUpdate(
        {
          orgId,
          _id: id,
          ...productScopeFilter(actor),
        },
        { $set: input },
        { new: true, runValidators: true },
      ).lean();
      return document ? toCatalogProduct(document) : null;
    },
  };
}

/** Shapes a stored product for shoppers: variants carry the market's price and no internal overrides. */
function toStorefrontProduct(
  document: StoredProduct,
  market: MarketPricing,
): CatalogProduct {
  const variants = z.array(productVariantSchema).parse(document.variants).map((variant) => {
    const { marketPrices: _overrides, compareAt, ...rest } = variant;
    const price = priceVariantForMarket(variant, market);
    const marketCompareAt =
      compareAt && compareAt.amountMinor > 0 ? resolveMarketPrice({ base: compareAt, market }) : null;
    return {
      ...rest,
      marketPrices: [],
      price: { amountMinor: price.amountMinor, currency: price.currency },
      ...(marketCompareAt && marketCompareAt.amountMinor > price.amountMinor
        ? { compareAt: { amountMinor: marketCompareAt.amountMinor, currency: marketCompareAt.currency } }
        : {}),
    };
  });
  return {
    id: document._id.toString(),
    orgId: document.orgId,
    title: document.title,
    slug: document.slug,
    status: document.status,
    storeIds: document.storeIds ?? [],
    description: document.description,
    ...(document.careInstructions ? { careInstructions: document.careInstructions } : {}),
    productType: document.productType,
    vendor: document.vendor,
    tags: document.tags,
    personalizationFields: document.personalizationFields as ProductInput['personalizationFields'],
    variants,
    media: document.media as ProductInput['media'],
  };
}

const SEARCH_POOL = 300;
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Product search: every word must appear in the title, tags or description; products whose title
 * holds the words rank first. Country copies of the same product ("bahrain--red-roses") are shown once.
 */
async function searchProducts(
  orgId: string,
  input: { limit: number; marketCode: string; query: string },
  productType: RegExp | null,
): Promise<CatalogProduct[]> {
  const words = input.query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  // "flowers" also finds "flower": match each word without a plural "s".
  const patterns = words.map((word) => new RegExp(escapeRegExp(word.length > 3 ? word.replace(/s$/, '') : word), 'i'));
  const [market, documents] = await Promise.all([
    loadPricingMarket(orgId, input.marketCode),
    Product.find({
      orgId,
      status: 'ACTIVE',
      ...(productType ? { productType } : {}),
      $and: patterns.map((pattern) => ({
        $or: [{ title: pattern }, { tags: pattern }, { description: pattern }],
      })),
    })
      .sort({ title: 1 })
      .limit(SEARCH_POOL)
      .lean(),
  ]);
  const phrase = input.query.toLowerCase().trim();
  const score = (document: (typeof documents)[number]) => {
    const title = document.title.toLowerCase();
    if (title.includes(phrase)) return 3;
    if (patterns.every((pattern) => pattern.test(title))) return 2;
    if (patterns.some((pattern) => pattern.test(title))) return 1;
    return 0;
  };
  const ranked = documents
    .map((document) => ({ document, score: score(document), copy: document.slug.includes('--') ? 1 : 0 }))
    .sort((left, right) => right.score - left.score || left.copy - right.copy);
  const seen = new Set<string>();
  const out: CatalogProduct[] = [];
  for (const { document } of ranked) {
    const key = document.title.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(toStorefrontProduct(document, market));
    if (out.length >= input.limit) break;
  }
  return out;
}

export function createMongoStorefrontCatalogService(): StorefrontCatalogService {
  return {
    async list(orgId, input) {
      const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const productType = input.productType ? new RegExp(`^${escape(input.productType)}$`, 'i') : null;
      if (input.slugs) {
        const [market, documents] = await Promise.all([
          loadPricingMarket(orgId, input.marketCode),
          Product.find({ orgId, status: 'ACTIVE', slug: { $in: input.slugs } }).lean(),
        ]);
        const bySlug = new Map(documents.map((document) => [document.slug, document]));
        return input.slugs
          .map((slug) => bySlug.get(slug))
          .filter((document): document is NonNullable<typeof document> => Boolean(document))
          .map((document) => toStorefrontProduct(document, market));
      }
      if (input.query) return searchProducts(orgId, { ...input, query: input.query }, productType);
      const [market, documents] = await Promise.all([
        loadPricingMarket(orgId, input.marketCode),
        Product.find({
          orgId,
          status: 'ACTIVE',
          ...(productType ? { productType } : {}),
        })
          .sort({ title: 1 })
          .limit(input.limit)
          .lean(),
      ]);
      return documents.map((document) => toStorefrontProduct(document, market));
    },
    async getBySlug(orgId, slug, marketCode) {
      const [market, document] = await Promise.all([
        loadPricingMarket(orgId, marketCode),
        Product.findOne({ orgId, slug, status: 'ACTIVE' }).lean(),
      ]);
      return document ? toStorefrontProduct(document, market) : null;
    },
    async getCollection(orgId, path, marketCode, page, listing = { selection: { values: {} }, sort: 'relevance' }) {
      const [market, collection] = await Promise.all([
        loadPricingMarket(orgId, marketCode),
        Collection.findOne({ orgId, path, active: true }).lean(),
      ]);
      if (!collection) return null;
      // Collections are small (the captured ones hold up to 40 products), so the whole listing is
      // loaded, filtered and sorted here; the sidebar counts need every product anyway.
      const slugs = collection.productSlugs.slice(0, LISTING_MAX_PRODUCTS);
      const documents = slugs.length ? await Product.find({ orgId, slug: { $in: slugs }, status: 'ACTIVE' }).lean() : [];
      const bySlug = new Map(documents.map((document) => [document.slug, document]));
      const listed = slugs
        .map((slug) => bySlug.get(slug))
        .filter((document): document is NonNullable<typeof document> => Boolean(document))
        .map((document) => ({ document, product: toStorefrontProduct(document, market) }));
      const facetIds = (collection.facets?.filter(isFacetId) ?? []) as FacetId[];
      const { groups, matches } = buildFacets(
        listed.map(({ document, product }) => ({
          filterValues: document.filterValues ?? [],
          priceMinor: product.variants[0]?.price.amountMinor ?? 0,
        })),
        facetIds.length > 0 ? facetIds : DEFAULT_FACETS,
        listing.selection,
      );
      const matching = listed.filter((_, index) => matches[index]);
      const price = (entry: (typeof listed)[number]) => entry.product.variants[0]?.price.amountMinor ?? 0;
      const created = (entry: (typeof listed)[number]) =>
        (entry.document as { createdAt?: Date }).createdAt?.getTime() ?? 0;
      if (listing.sort === 'price_low') matching.sort((left, right) => price(left) - price(right));
      else if (listing.sort === 'price_high') matching.sort((left, right) => price(right) - price(left));
      else if (listing.sort === 'newest') matching.sort((left, right) => created(right) - created(left));
      return {
        collection: {
          slug: collection.slug,
          path: collection.path,
          title: collection.title,
          description: collection.description,
        },
        products: matching.slice(page.offset, page.offset + page.limit).map(({ product }) => product),
        total: matching.length,
        facets: groups,
        sort: listing.sort,
      };
    },
  };
}

const paymentMethodsQuerySchema = z.object({ currency: z.string().trim().toUpperCase().length(3) });
/** Currencies each gateway can charge; a provider not listed here is offered for any currency. */
const PROVIDER_CURRENCIES: Record<string, readonly string[]> = {
  safepay: ['PKR'],
  jazzcash: ['PKR'],
  easypaisa: ['PKR'],
};

interface AppDependencies {
  catalog: CatalogService;
  adminAuth?: AdminAuthService;
  adminPassword?: AdminPasswordService;
  adminIdentity?: AdminIdentityService;
  adminOrgId?: string;
  operations?: AdminOperationsService;
  customerAuth?: CustomerAuthService;
  customers?: AdminCustomerService;
  cms?: AdminCmsService;
  markets?: AdminMarketService;
  pricing?: AdminPricingService;
  marketing?: AdminMarketingService;
  seo?: StorefrontSeoService;
  feeds?: StorefrontFeedService;
  integrations?: AdminIntegrationService;
  integrationOrgId?: string;
  integrationCallbackUrl?: string;
  storefrontCatalog?: StorefrontCatalogService;
  checkout?: StorefrontCheckoutService;
  /** Online payment providers that are configured; cash on delivery is always offered. */
  onlinePaymentProviders?: readonly string[];
  delivery?: StorefrontDeliveryService;
  productIndex?: AdminProductIndexService;
  orderIndex?: AdminOrderIndexService;
  payments?: PaymentOperationsService;
  paymentWebhookOrgId?: string;
  resolveStorefront?: (host: string) => Promise<{ orgId: string } | null>;
  resolveSession: (token: string) => Promise<Session | null>;
  webUrl?: string;
}

/** Market whose prices the storefront shows; the base market (AE) unless the shopper picked another. */
function storefrontMarket(value: string | undefined): string {
  return marketCodeSchema.parse(value ?? 'AE');
}

function storefrontHost(request: FastifyRequest): string {
  const explicit = request.headers['x-storefront-domain'];
  return typeof explicit === 'string' && explicit.length <= 253 ? explicit : request.hostname;
}

function cartToken(request: FastifyRequest): string {
  const token = request.headers['x-cart-token'];
  if (typeof token !== 'string' || token.length < 20) {
    throw new AppError('CART_TOKEN_REQUIRED', 401, 'Cart token is required');
  }
  return token;
}

function bearerToken(request: FastifyRequest): string | null {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return null;
  return authorization.slice('Bearer '.length);
}

export async function buildApp(dependencies: AppDependencies) {
  const app = Fastify({
    logger: {
      redact: [
        'req.headers.authorization',
        'req.body.password',
        'req.body.token',
        'req.body.phone',
        'req.body.address',
        'res.headers.set-cookie',
      ],
    },
  });

  const rateBuckets = new Map<string, { count: number; resetsAt: number }>();
  const sensitiveLimits = new Map<string, number>([
    ['/api/v1/admin/auth/login', 10],
    ['/api/v1/admin/auth/password/forgot', 5],
    ['/api/v1/admin/auth/password/reset', 5],
    ['/api/v1/admin/invitations/accept', 5],
    ['/api/v1/storefront/account/register', 5],
    ['/api/v1/storefront/account/login', 10],
    ['/api/v1/storefront/account/verify', 10],
    ['/api/v1/storefront/account/verify/resend', 5],
    ['/api/v1/storefront/account/password/forgot', 5],
    ['/api/v1/storefront/account/password/reset', 5],
  ]);
  app.addHook('onRequest', async (request, reply) => {
    if (request.method !== 'POST') return;
    const path = request.url.split('?')[0] ?? request.url;
    const limit = sensitiveLimits.get(path);
    if (!limit) return;
    const now = Date.now();
    const key = `${request.ip}:${path}`;
    const current = rateBuckets.get(key);
    const bucket = !current || current.resetsAt <= now
      ? { count: 0, resetsAt: now + 15 * 60 * 1000 }
      : current;
    bucket.count += 1;
    rateBuckets.set(key, bucket);
    reply.header('x-ratelimit-limit', String(limit));
    reply.header('x-ratelimit-remaining', String(Math.max(0, limit - bucket.count)));
    if (bucket.count > limit) {
      reply.header('retry-after', String(Math.ceil((bucket.resetsAt - now) / 1000)));
      throw new AppError('RATE_LIMITED', 429, 'Too many attempts. Please try again later.');
    }
  });

  app.removeContentTypeParser('application/json');
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'buffer' },
    (request, body, done) => {
      const rawBody = Buffer.isBuffer(body) ? body : Buffer.from(body);
      request.rawBody = rawBody;
      try {
        done(null, JSON.parse(rawBody.toString('utf8')) as unknown);
      } catch (error) {
        done(error as Error);
      }
    },
  );

  await app.register(helmet);
  await app.register(cors, {
    origin: dependencies.webUrl ?? 'http://localhost:3000',
    credentials: true,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      void reply.status(error.status).send({ error: { code: error.code, message: error.message } });
      return;
    }
    if (typeof error === 'object' && error !== null && 'issues' in error) {
      void reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request' } });
      return;
    }
    app.log.error({ err: error }, 'Request failed');
    void reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  });

  app.get('/health', async () => ({ status: 'ok' }));

  if (dependencies.payments && dependencies.paymentWebhookOrgId) {
    app.post<{ Params: { provider: string } }>(
      '/api/v1/webhooks/payments/:provider',
      async (request) => {
        const provider = paymentProviderSchema.parse(request.params.provider);
        const result = await dependencies.payments!.processWebhook(
          dependencies.paymentWebhookOrgId!,
          { kind: 'provider', id: provider },
          {
            rawBody: request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {})),
            ...(typeof request.headers['x-sfpy-signature'] === 'string'
              ? { signature: request.headers['x-sfpy-signature'] }
              : {}),
            ...(typeof request.headers['x-sfpy-timestamp'] === 'string'
              ? { timestamp: request.headers['x-sfpy-timestamp'] }
              : {}),
            ...(typeof request.headers['x-sfpy-event-id'] === 'string'
              ? { eventId: request.headers['x-sfpy-event-id'] }
              : {}),
            ...(typeof request.headers['x-sfpy-event-type'] === 'string'
              ? { eventType: request.headers['x-sfpy-event-type'] }
              : {}),
          },
        );
        return { data: result };
      },
    );
  }

  if (dependencies.adminAuth) {
    app.post('/api/v1/admin/auth/login', async (request) => {
      const input = adminLoginSchema.parse(request.body);
      return { data: await dependencies.adminAuth!.login(input.email, input.password) };
    });
  }

  if (dependencies.adminPassword) {
    app.post('/api/v1/admin/auth/password/forgot', async (request, reply) => {
      const input = adminPasswordRequestSchema.parse(request.body);
      await dependencies.adminPassword!.requestReset(input.email);
      return reply.status(202).send({ data: { accepted: true } });
    });

    app.post('/api/v1/admin/auth/password/reset', async (request, reply) => {
      const input = adminPasswordResetSchema.parse(request.body);
      await dependencies.adminPassword!.reset(input.token, input.password);
      return reply.status(204).send();
    });
  }

  if (dependencies.adminIdentity && dependencies.adminOrgId) {
    app.post('/api/v1/admin/invitations/accept', async (request, reply) => {
      const input = invitationAcceptSchema.parse(request.body);
      await dependencies.adminIdentity!.acceptInvitation(dependencies.adminOrgId!, input);
      return reply.status(204).send();
    });
  }

  if (dependencies.storefrontCatalog && dependencies.resolveStorefront) {
    app.get('/api/v1/storefront/products', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { limit?: string; q?: string; productType?: string; market?: string; slugs?: string };
      const limit = Math.min(Math.max(Number.parseInt(query.limit ?? '24', 10) || 24, 1), 100);
      const marketCode = storefrontMarket(query.market);
      const slugs = query.slugs === undefined
        ? undefined
        : z.array(productSlugSchema).min(1).max(60).parse([...new Set(query.slugs.split(','))]);
      return {
        data: await dependencies.storefrontCatalog!.list(storefront.orgId, {
          limit,
          marketCode,
          ...(slugs ? { slugs } : {}),
          ...(query.q ? { query: query.q.slice(0, 100) } : {}),
          ...(query.productType ? { productType: query.productType.slice(0, 100) } : {}),
        }),
      };
    });

    app.get('/api/v1/storefront/collections/by-path', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { path?: string; market?: string; limit?: string; offset?: string; sort?: string } & Record<string, string | string[] | undefined>;
      const path = collectionPathSchema.parse(query.path);
      const listing: StorefrontListingQuery = { selection: parseFacetQuery(query), sort: parseSort(query.sort) };
      const marketCode = storefrontMarket(query.market);
      const limit = Math.min(Math.max(Number.parseInt(query.limit ?? '48', 10) || 48, 1), 100);
      const offset = Math.min(Math.max(Number.parseInt(query.offset ?? '0', 10) || 0, 0), 10_000);
      const page = await dependencies.storefrontCatalog!.getCollection(storefront.orgId, path, marketCode, { limit, offset }, listing);
      if (!page) throw new AppError('NOT_FOUND', 404, 'Collection not found');
      return { data: page };
    });

    app.get<{ Params: { slug: string } }>('/api/v1/storefront/products/:slug', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { market?: string };
      const marketCode = storefrontMarket(query.market);
      const product = await dependencies.storefrontCatalog!.getBySlug(storefront.orgId, request.params.slug, marketCode);
      if (!product) throw new AppError('NOT_FOUND', 404, 'Product not found');
      return { data: product };
    });
  }

  if (dependencies.customerAuth && dependencies.resolveStorefront) {
    app.post('/api/v1/storefront/account/register', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerRegistrationSchema.parse(request.body);
      const result = await dependencies.customerAuth!.register(storefront.orgId, input);
      return reply.status(202).send({ data: result });
    });

    app.post('/api/v1/storefront/account/verify', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerEmailVerifySchema.parse(request.body);
      return { data: await dependencies.customerAuth!.verifyEmail(storefront.orgId, input) };
    });

    app.post('/api/v1/storefront/account/verify/resend', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerEmailOnlySchema.parse(request.body);
      await dependencies.customerAuth!.resendVerification(storefront.orgId, input.email);
      return reply.status(202).send({ data: { accepted: true } });
    });

    app.post('/api/v1/storefront/account/login', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerLoginSchema.parse(request.body);
      return { data: await dependencies.customerAuth!.login(storefront.orgId, input) };
    });

    app.post('/api/v1/storefront/account/password/forgot', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerPasswordRequestSchema.parse(request.body);
      await dependencies.customerAuth!.requestPasswordReset(storefront.orgId, input.email);
      return reply.status(202).send({ data: { accepted: true } });
    });

    app.post('/api/v1/storefront/account/password/reset', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = customerPasswordResetSchema.parse(request.body);
      await dependencies.customerAuth!.resetPassword(storefront.orgId, input);
      return reply.status(204).send();
    });

    app.get('/api/v1/storefront/account', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      return { data: await dependencies.customerAuth!.profile(storefront.orgId, token) };
    });

    app.get('/api/v1/storefront/account/orders', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      return { data: await dependencies.customerAuth!.orders(storefront.orgId, token) };
    });

    app.patch('/api/v1/storefront/account', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      const input = customerProfileUpdateSchema.parse(request.body);
      return {
        data: await dependencies.customerAuth!.updateProfile(storefront.orgId, token, {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.marketingConsent !== undefined ? { marketingConsent: input.marketingConsent } : {}),
        }),
      };
    });

    app.post('/api/v1/storefront/account/addresses', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      const address = await dependencies.customerAuth!.addAddress(
        storefront.orgId,
        token,
        (() => {
          const input = customerAddressSchema.parse(request.body);
          return {
            label: input.label,
            country: input.country,
            city: input.city,
            line1: input.line1,
            ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          };
        })(),
      );
      return reply.status(201).send({ data: address });
    });

    app.delete<{ Params: { id: string } }>('/api/v1/storefront/account/addresses/:id', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      await dependencies.customerAuth!.deleteAddress(storefront.orgId, token, request.params.id);
      return reply.status(204).send();
    });
  }

  if (dependencies.cms && dependencies.resolveStorefront) {
    app.get('/api/v1/storefront/pages', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { prefix?: string; locale?: string; limit?: string; offset?: string };
      if (!query.prefix || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(query.prefix) || query.prefix.length > 40) {
        throw new AppError('INVALID_PREFIX', 400, 'A valid prefix is required');
      }
      const limit = Math.min(60, Math.max(1, Number.parseInt(query.limit ?? '24', 10) || 24));
      const offset = Math.min(10_000, Math.max(0, Number.parseInt(query.offset ?? '0', 10) || 0));
      return {
        data: await dependencies.cms!.listPublishedPages(storefront.orgId, {
          prefix: query.prefix,
          locale: query.locale?.slice(0, 16) || 'en-AE',
          limit,
          offset,
        }),
      };
    });
    app.get<{ Params: { slug: string } }>('/api/v1/storefront/pages/:slug', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { locale?: string };
      const page = await dependencies.cms!.getPublishedPage(storefront.orgId, {
        slug: request.params.slug,
        locale: query.locale?.slice(0, 16) || 'en-AE',
      });
      if (!page) throw new AppError('NOT_FOUND', 404, 'Page not found');
      return { data: page };
    });
  }

  if (dependencies.seo && dependencies.resolveStorefront) {
    app.get('/api/v1/storefront/seo/sitemap', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      return { data: await dependencies.seo!.sitemap(storefront.orgId) };
    });
    app.get('/api/v1/storefront/seo/redirect', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = request.query as { path?: string };
      if (!query.path?.startsWith('/') || query.path.length > 500) {
        throw new AppError('INVALID_PATH', 400, 'A valid path is required');
      }
      return { data: await dependencies.seo!.resolveRedirect(storefront.orgId, query.path) };
    });
  }

  if (dependencies.feeds && dependencies.resolveStorefront) {
    app.get('/api/v1/storefront/feeds/products', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      return { data: await dependencies.feeds!.list(storefront.orgId) };
    });
  }

  if (dependencies.integrations && dependencies.integrationOrgId) {
    app.get('/api/v1/integrations/search-console/callback', async (request, reply) => {
      const query = z.object({ code: z.string().min(1).max(4096), state: z.string().min(32).max(512) }).parse(request.query);
      await dependencies.integrations!.completeSearchConsole(
        dependencies.integrationOrgId!,
        { kind: 'oauth', id: 'google-search-console' },
        query,
      );
      return reply.redirect(dependencies.integrationCallbackUrl ?? '/admin?integration=search-console-connected');
    });
  }

  if (dependencies.delivery && dependencies.resolveStorefront) {
    app.get('/api/v1/storefront/delivery/options', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const query = deliveryOptionsQuerySchema.parse(request.query);
      return { data: await dependencies.delivery!.options(storefront.orgId, query) };
    });
  }

  if (dependencies.checkout && dependencies.resolveStorefront) {
    app.post('/api/v1/storefront/carts', async (request, reply) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = createCartSchema.parse(request.body);
      const cart = await dependencies.checkout!.createCart(
        storefront.orgId,
        { kind: 'storefront', id: 'anonymous' },
        input,
      );
      return reply.status(201).send({ data: cart });
    });

    app.get<{ Params: { cartId: string } }>('/api/v1/storefront/carts/:cartId', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      return {
        data: await dependencies.checkout!.getCart(
          storefront.orgId,
          { kind: 'storefront', id: request.params.cartId },
          request.params.cartId,
          cartToken(request),
        ),
      };
    });

    app.post<{ Params: { cartId: string } }>(
      '/api/v1/storefront/carts/:cartId/lines',
      async (request) => {
        const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
        if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
        const input = cartLineSchema.parse(request.body);
        return {
          data: await dependencies.checkout!.addLine(
            storefront.orgId,
            { kind: 'storefront', id: request.params.cartId },
            request.params.cartId,
            cartToken(request),
            input,
          ),
        };
      },
    );

    app.delete<{ Params: { cartId: string; variantSku: string } }>(
      '/api/v1/storefront/carts/:cartId/lines/:variantSku',
      async (request) => {
        const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
        if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
        return {
          data: await dependencies.checkout!.removeLine(
            storefront.orgId,
            { kind: 'storefront', id: request.params.cartId },
            request.params.cartId,
            cartToken(request),
            request.params.variantSku,
          ),
        };
      },
    );

    app.get('/api/v1/storefront/payment-methods', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const { currency } = paymentMethodsQuerySchema.parse(request.query);
      const online = (dependencies.onlinePaymentProviders ?? []).filter((provider) => {
        const currencies = PROVIDER_CURRENCIES[provider];
        return currencies === undefined || currencies.includes(currency);
      });
      return { data: { methods: [...online, 'cod'] } };
    });

    app.post<{ Params: { cartId: string } }>('/api/v1/storefront/carts/:cartId/quote', async (request) => {
      const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
      if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
      const input = quoteSchema.parse(request.body);
      return {
        data: await dependencies.checkout!.quote(
          storefront.orgId,
          { kind: 'storefront', id: request.params.cartId },
          request.params.cartId,
          cartToken(request),
          input,
        ),
      };
    });

    app.post<{ Params: { cartId: string } }>(
      '/api/v1/storefront/carts/:cartId/checkout',
      async (request, reply) => {
        const storefront = await dependencies.resolveStorefront!(storefrontHost(request));
        if (!storefront) throw new AppError('STOREFRONT_NOT_FOUND', 404, 'Storefront not found');
        const input = checkoutSchema.parse(request.body);
        const order = await dependencies.checkout!.checkout(
          storefront.orgId,
          { kind: 'storefront', id: request.params.cartId },
          request.params.cartId,
          cartToken(request),
          input,
        );
        return reply.status(201).send({ data: order });
      },
    );
  }

  app.register(async (routes) => {
    routes.addHook('preHandler', async (request) => {
      const token = bearerToken(request);
      if (!token) throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
      const session = await dependencies.resolveSession(token);
      if (!session) throw new AppError('UNAUTHORIZED', 401, 'Invalid or expired session');
      request.session = session;
    });

    routes.get('/admin/session', async (request) => ({ data: request.session }));

    if (dependencies.adminIdentity) {
      routes.get('/admin/roles', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'roles.manage');
        return { data: await dependencies.adminIdentity!.listRoles(orgId, actor) };
      });

      routes.post('/admin/roles', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'roles.manage');
        const role = await dependencies.adminIdentity!.createRole(
          orgId,
          actor,
          roleCreateSchema.parse(request.body),
        );
        return reply.status(201).send({ data: role });
      });

      routes.patch<{ Params: { id: string } }>('/admin/roles/:id', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'roles.manage');
        const input = roleUpdateSchema.parse(request.body);
        return {
          data: await dependencies.adminIdentity!.updateRole(orgId, actor, {
            roleId: request.params.id,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.permissions !== undefined ? { permissions: input.permissions } : {}),
          }),
        };
      });

      routes.delete<{ Params: { id: string } }>('/admin/roles/:id', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'roles.manage');
        await dependencies.adminIdentity!.deleteRole(orgId, actor, request.params.id);
        return reply.status(204).send();
      });

      routes.get('/admin/staff', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'staff.manage');
        return { data: await dependencies.adminIdentity!.listStaff(orgId, actor) };
      });

      routes.post('/admin/staff/invitations', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'staff.manage');
        const result = await dependencies.adminIdentity!.invite(
          orgId,
          actor,
          staffInviteSchema.parse(request.body),
        );
        return reply.status(201).send({ data: result });
      });

      routes.patch<{ Params: { id: string } }>('/admin/staff/:id', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'staff.manage');
        const input = membershipUpdateSchema.parse(request.body);
        return {
          data: await dependencies.adminIdentity!.updateMembership(orgId, actor, {
            membershipId: request.params.id,
            ...(input.roleId !== undefined ? { roleId: input.roleId } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.scope !== undefined ? { scope: input.scope } : {}),
          }),
        };
      });
    }

    if (dependencies.operations) {
      routes.get('/admin/orders', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'orders.view');
        const input = orderListSchema.parse(request.query);
        return { data: await dependencies.operations!.listOrders(orgId, actor, input) };
      });

      routes.get<{ Params: { id: string } }>('/admin/orders/:id', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'orders.view');
        return { data: await dependencies.operations!.getOrder(orgId, actor, request.params.id) };
      });

      routes.post<{ Params: { id: string } }>(
        '/admin/orders/:id/transitions',
        async (request) => {
          const { orgId, actor } = request.session;
          requirePermission(actor, 'orders.manage');
          const input = orderTransitionSchema.parse(request.body);
          return {
            data: await dependencies.operations!.transitionOrder(orgId, actor, {
              orderId: request.params.id,
              ...input,
            }),
          };
        },
      );

      routes.get('/admin/inventory', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'inventory.view');
        const input = inventoryListSchema.parse(request.query);
        return { data: await dependencies.operations!.listInventory(orgId, actor, input) };
      });

      routes.post('/admin/inventory/adjustments', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'inventory.manage');
        const input = inventoryAdjustmentSchema.parse(request.body);
        const inventory = await dependencies.operations!.adjustInventory(orgId, actor, input);
        return reply.status(201).send({ data: inventory });
      });

      routes.post('/admin/inventory/transfers', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'inventory.manage');
        const input = inventoryTransferSchema.parse(request.body);
        const result = await dependencies.operations!.transferInventory(orgId, actor, input);
        return reply.status(201).send({ data: result });
      });
    }

    if (dependencies.payments) {
      routes.post<{ Params: { id: string } }>(
        '/admin/orders/:id/refunds',
        async (request, reply) => {
          const { orgId, actor } = request.session;
          requirePermission(actor, 'orders.refund');
          const input = refundSchema.parse(request.body);
          const idempotencyKey = request.headers['idempotency-key'];
          if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 200) {
            throw new AppError('IDEMPOTENCY_KEY_REQUIRED', 400, 'A valid idempotency key is required');
          }
          const refund = await dependencies.payments!.refund(orgId, actor, {
            orderId: request.params.id,
            amountMinor: input.amountMinor,
            reason: input.reason,
            idempotencyKey,
          });
          return reply.status(201).send({ data: refund });
        },
      );
    }

    if (dependencies.customers) {
      routes.get('/admin/customers', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'customers.view');
        const query = customerListSchema.parse(request.query);
        return {
          data: await dependencies.customers!.list(orgId, actor, {
            ...(query.q ? { query: query.q } : {}),
            limit: query.limit,
          }),
        };
      });

      routes.patch<{ Params: { id: string } }>('/admin/customers/:id', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'customers.manage');
        const input = customerUpdateSchema.parse(request.body);
        return {
          data: await dependencies.customers!.update(orgId, actor, {
            customerId: request.params.id,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.marketingConsent !== undefined ? { marketingConsent: input.marketingConsent } : {}),
          }),
        };
      });
    }

    if (dependencies.cms) {
      routes.get('/admin/content/pages', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'content.manage');
        return { data: await dependencies.cms!.listPages(orgId, actor) };
      });

      routes.post('/admin/content/pages', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'content.manage');
        const input = contentPageSchema.parse(request.body);
        const page = await dependencies.cms!.createPage(orgId, actor, {
          title: input.title,
          slug: input.slug,
          locale: input.locale,
          body: input.body,
          status: input.status,
          ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
          ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
        });
        return reply.status(201).send({ data: page });
      });

      routes.patch<{ Params: { id: string } }>('/admin/content/pages/:id', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'content.manage');
        const input = contentPageUpdateSchema.parse(request.body);
        return { data: await dependencies.cms!.updatePage(orgId, actor, {
          pageId: request.params.id,
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.locale !== undefined ? { locale: input.locale } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
          ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
        }) };
      });

      routes.get('/admin/content/redirects', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'content.manage');
        return { data: await dependencies.cms!.listRedirects(orgId, actor) };
      });

      routes.post('/admin/content/redirects', async (request, reply) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'content.manage');
        const redirect = await dependencies.cms!.createRedirect(orgId, actor, redirectCreateSchema.parse(request.body));
        return reply.status(201).send({ data: redirect });
      });

      routes.get('/admin/audit', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'audit.view');
        return { data: await dependencies.cms!.listAudit(orgId, actor, auditListSchema.parse(request.query)) };
      });
    }

    if (dependencies.pricing) {
      routes.get('/admin/pricing/markets', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'pricing.manage');
        return { data: await dependencies.pricing!.list(orgId, actor) };
      });
      routes.patch<{ Params: { code: string } }>('/admin/pricing/markets/:code', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'pricing.manage');
        const code = marketCodeSchema.parse(request.params.code);
        const input = pricingMarketUpdateSchema.parse(request.body);
        return { data: await dependencies.pricing!.update(orgId, actor, code, input) };
      });
    }

    if (dependencies.markets) {
      routes.get('/admin/markets', async (request) => {
        const { orgId, actor } = request.session;
        if (!actor.permissions.some((permission) => ['markets.manage', 'stores.manage', 'delivery.manage'].includes(permission))) {
          throw new AppError('FORBIDDEN', 403, 'You do not have permission to view markets');
        }
        return { data: await dependencies.markets!.snapshot(orgId, actor) };
      });
      routes.post('/admin/markets/geographies', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'markets.manage');
        const input = geographyCreateSchema.parse(request.body);
        const result = await dependencies.markets!.createGeography(orgId, actor, {
          kind: input.kind, code: input.code, name: input.name, locale: input.locale,
          currency: input.currency, timezoneOffsetMinutes: input.timezoneOffsetMinutes,
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        });
        return reply.status(201).send({ data: result });
      });
      routes.post('/admin/markets/stores', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'stores.manage');
        return reply.status(201).send({ data: await dependencies.markets!.createStore(orgId, actor, storeCreateSchema.parse(request.body)) });
      });
      routes.post('/admin/markets/locations', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'stores.manage');
        return reply.status(201).send({ data: await dependencies.markets!.createLocation(orgId, actor, locationCreateSchema.parse(request.body)) });
      });
      routes.post('/admin/markets/delivery-policies', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'delivery.manage');
        const parsed = deliveryPolicyCreateSchema.parse(request.body);
        return reply.status(201).send({ data: await dependencies.markets!.createDeliveryPolicy(orgId, actor, parsed) });
      });
      routes.patch<{ Params: { id: string } }>('/admin/markets/delivery-policies/:id', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'delivery.manage');
        const parsed = deliveryPolicyUpdateSchema.parse(request.body);
        return { data: await dependencies.markets!.updateDeliveryPolicy(orgId, actor, request.params.id, parsed) };
      });
      routes.put('/admin/markets/tax-rules', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'markets.manage');
        return { data: await dependencies.markets!.upsertTaxRule(orgId, actor, taxRuleUpsertSchema.parse(request.body)) };
      });
    }

    if (dependencies.marketing) {
      routes.get('/admin/marketing', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        return { data: await dependencies.marketing!.snapshot(orgId, actor) };
      });
      routes.post('/admin/marketing/promotions', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        const input = promotionCreateSchema.parse(request.body);
        const result = await dependencies.marketing!.createPromotion(orgId, actor, {
          title: input.title, kind: input.kind, value: input.value, active: input.active,
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
          ...(input.endsAt !== undefined ? { endsAt: input.endsAt } : {}),
          ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
        });
        return reply.status(201).send({ data: result });
      });
      routes.post('/admin/marketing/segments', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        return reply.status(201).send({ data: await dependencies.marketing!.createSegment(orgId, actor, segmentCreateSchema.parse(request.body)) });
      });
      routes.post('/admin/marketing/campaigns', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        const input = campaignCreateSchema.parse(request.body);
        return reply.status(201).send({ data: await dependencies.marketing!.createCampaign(orgId, actor, {
          name: input.name, channel: input.channel, segmentId: input.segmentId, content: input.content,
          ...(input.subject !== undefined ? { subject: input.subject } : {}),
          ...(input.scheduledAt !== undefined ? { scheduledAt: input.scheduledAt } : {}),
        }) });
      });
      routes.patch<{ Params: { id: string } }>('/admin/marketing/campaigns/:id', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        const input = campaignStatusSchema.parse(request.body);
        return { data: await dependencies.marketing!.updateCampaignStatus(orgId, actor, {
          campaignId: request.params.id, status: input.status,
          ...(input.scheduledAt !== undefined ? { scheduledAt: input.scheduledAt } : {}),
        }) };
      });
      routes.post('/admin/marketing/gift-cards', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        const input = giftCardCreateSchema.parse(request.body);
        return reply.status(201).send({ data: await dependencies.marketing!.createGiftCard(orgId, actor, {
          currency: input.currency,
          balanceMinor: input.balanceMinor,
          ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        }) });
      });
      routes.post('/admin/marketing/referrals', async (request, reply) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'marketing.manage');
        const input = referralCreateSchema.parse(request.body);
        return reply.status(201).send({ data: await dependencies.marketing!.createReferral(orgId, actor, {
          customerId: input.customerId,
          ...(input.code !== undefined ? { code: input.code } : {}),
        }) });
      });
    }

    if (dependencies.integrations) {
      routes.get('/admin/integrations', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'integrations.manage');
        return { data: await dependencies.integrations!.status(orgId, actor) };
      });
      routes.post('/admin/integrations/search-console/authorize', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'integrations.manage');
        return { data: await dependencies.integrations!.authorizeSearchConsole(orgId, actor) };
      });
      routes.post('/admin/integrations/media/upload', async (request) => {
        const { orgId, actor } = request.session; requirePermission(actor, 'catalog.manage');
        return { data: await dependencies.integrations!.createMediaUpload(orgId, actor, mediaUploadSchema.parse(request.body)) };
      });
    }

    if (dependencies.productIndex) {
      routes.get('/admin/products/search', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'catalog.view');
        const input = productIndexQuerySchema.parse(request.query);
        return { data: await dependencies.productIndex!.search(orgId, actor, input) };
      });
    }

    if (dependencies.orderIndex) {
      routes.get('/admin/orders/search', async (request) => {
        const { orgId, actor } = request.session;
        requirePermission(actor, 'orders.view');
        const input = orderIndexQuerySchema.parse(request.query);
        return { data: await dependencies.orderIndex!.search(orgId, actor, input) };
      });
    }

    routes.get('/products', async (request) => {
      const { orgId, actor } = request.session;
      return {
        data: (await dependencies.catalog.list(orgId, actor)).filter((product) =>
          canAccessProduct(actor, product),
        ),
      };
    });

    routes.post('/products/import', async (request, reply) => {
      const { orgId, actor } = request.session;
      requirePermission(actor, 'catalog.manage');
      const input = productImportSchema.parse(request.body);
      const results: Array<{ row: number; id?: string; error?: string }> = [];
      for (const productInput of input.products) assertMarketPriceChange(actor, productInput.variants);
      for (const [index, productInput] of input.products.entries()) {
        try {
          const product = await dependencies.catalog.create(orgId, actor, productInput);
          results.push({ row: index + 1, id: product.id });
        } catch (error) {
          results.push({ row: index + 1, error: error instanceof Error ? error.message : 'Import failed' });
        }
      }
      const imported = results.filter((result) => result.id).length;
      return reply.status(imported === input.products.length ? 201 : 207).send({
        data: { imported, failed: input.products.length - imported, results },
      });
    });

    routes.get<{ Params: { id: string } }>('/products/:id', async (request) => {
      const { orgId, actor } = request.session;
      const product = await dependencies.catalog.get(orgId, actor, request.params.id);
      if (!product || !canAccessProduct(actor, product)) {
        throw new AppError('NOT_FOUND', 404, 'Product not found');
      }
      return { data: product };
    });

    routes.post('/products', async (request, reply) => {
      const { orgId, actor } = request.session;
      requirePermission(actor, 'catalog.manage');
      const input = productInputSchema.parse(request.body);
      assertProductScope(actor, input.storeIds);
      assertMarketPriceChange(actor, input.variants);
      const product = await dependencies.catalog.create(orgId, actor, input);
      return reply.status(201).send({ data: product });
    });

    routes.patch<{ Params: { id: string } }>('/products/:id', async (request) => {
      const { orgId, actor } = request.session;
      requirePermission(actor, 'catalog.manage');
      const input = productUpdateSchema.parse(request.body);
      // Store assignment is checked only when it changes; the product itself is scope-checked on load.
      if (input.storeIds !== undefined) assertProductScope(actor, input.storeIds);
      if (input.variants) {
        const current = await dependencies.catalog.get(orgId, actor, request.params.id);
        if (!current || !canAccessProduct(actor, current)) throw new AppError('NOT_FOUND', 404, 'Product not found');
        assertMarketPriceChange(actor, input.variants, current.variants);
      }
      const product = await dependencies.catalog.update(orgId, actor, request.params.id, input);
      if (!product || !canAccessProduct(actor, product)) {
        throw new AppError('NOT_FOUND', 404, 'Product not found');
      }
      return { data: product };
    });
  }, { prefix: '/api/v1' });

  return app;
}

declare module 'fastify' {
  interface FastifyRequest {
    session: Session;
    rawBody?: Buffer;
  }
}
