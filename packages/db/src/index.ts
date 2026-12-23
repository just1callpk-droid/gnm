import mongoose, {
  type ClientSession,
  type Query,
  type Schema as MongooseSchema,
} from 'mongoose';
import { AppError, permissionKeys } from '@gnm/shared';

type UnknownRecord = Record<string, unknown>;
export type DatabaseSession = ClientSession;

export interface StoredOrganization {
  _id: string;
  name: string;
  slug: string;
  defaultCurrency: string;
  timezone: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
}

export interface StoredGeography {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  kind: 'MARKET' | 'COUNTRY' | 'CITY';
  parentId?: string;
  code: string;
  name: string;
  locale: string;
  currency: string;
  timezoneOffsetMinutes: number;
  active: boolean;
}

export interface StoredStore {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  countryId: string;
  cityId: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  active: boolean;
}

export interface StoredStaffUser {
  _id: mongoose.Types.ObjectId;
  email: string;
  name: string;
  passwordHash: string;
  status: 'ACTIVE' | 'DISABLED';
}

export interface StoredPasswordResetToken {
  _id: mongoose.Types.ObjectId;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
}

export interface StoredRole {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  name: string;
  system: boolean;
  permissions: string[];
}

export interface StoredMembership {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  userId: string;
  roleId: string;
  status: 'INVITED' | 'ACTIVE' | 'DISABLED';
  scope: {
    all: boolean;
    countryIds: string[];
    cityIds: string[];
    storeIds: string[];
    locationIds: string[];
  };
}

export interface StoredStaffInvitation {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  membershipId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
}

export interface StoredCustomer {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  email: string;
  name: string;
  phone?: string;
  passwordHash: string;
  status: 'ACTIVE' | 'DISABLED';
  /** False until the shopper enters the emailed code. Absent on accounts created before verification existed. */
  emailVerified?: boolean;
  marketingConsent: boolean;
  addresses: Array<{
    id: string;
    label: string;
    country: string;
    city: string;
    line1: string;
    postalCode?: string;
  }>;
}

export interface StoredCustomerEmailVerification {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  customerId: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  sentAt: Date;
}

export interface StoredCustomerPasswordResetToken {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  customerId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date;
}

export interface StoredProduct {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  title: string;
  slug: string;
  description: string;
  careInstructions?: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  productType: string;
  vendor: string;
  tags: string[];
  /** Listing filter values, "FACET:value" (see deriveFilterValues in @gnm/shared). */
  filterValues?: string[];
  storeIds: string[];
  personalizationFields: unknown[];
  variants: unknown[];
  media: unknown[];
  source: {
    kind: 'CAPTURED_FNP' | 'CMS' | 'ERP';
    externalId?: string;
    sourcePath?: string;
    importedAt?: Date;
  };
}

export interface StoredCart {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  tokenHash: string;
  currency: string;
  marketCode: string;
  status: 'ACTIVE' | 'CONVERTED' | 'ABANDONED';
  lines: Array<{
    productId: string;
    variantSku: string;
    quantity: number;
    personalization: Record<string, string>;
  }>;
  expiresAt: Date;
}

export interface StoredOrder {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  number: string;
  cartId: string;
  fulfillmentLocationId: string;
  status: string;
  currency: string;
  lines: Array<{
    productId: string;
    variantSku: string;
    title: string;
    quantity: number;
    unitPriceMinor: number;
    totalMinor: number;
    personalization: Record<string, string>;
    /** True when checkout reserved stock for this line (tracked variants only). */
    inventoryReserved?: boolean;
  }>;
  totals: {
    subtotalMinor: number;
    discountMinor: number;
    deliveryMinor: number;
    platformFeeMinor?: number;
    taxMinor: number;
    totalMinor: number;
  };
  /** The sender, who pays and gets order updates. */
  customer: { email: string; name: string; phone: string };
  /** Who receives the gift; absent on older orders (then the customer). */
  recipient?: { name: string; phone: string };
  /** Hide the sender's details from the recipient at delivery. */
  surpriseGift?: boolean;
  shippingAddress: {
    country: string;
    city: string;
    /** Apartment / villa number (or the full address on older orders). */
    line1: string;
    building?: string;
    floor?: string;
    directions?: string;
    addressType?: 'HOME' | 'OFFICE' | 'OTHER';
    postalCode?: string;
  };
  deliveryInstructions?: string;
  delivery?: {
    /** Local delivery date, YYYY-MM-DD. */
    date: string;
    slotCode?: string;
    sameDay: boolean;
    policyId: string;
    zoneName: string;
  };
  giftMessage?: string;
  /** Discount instruments claimed at checkout, so cancellation can give them back. */
  discounts?: {
    promotionId?: string;
    giftCardId?: string;
    giftCardMinor?: number;
    referralId?: string;
    restoredAt?: Date;
  };
  payment: {
    provider: string;
    status: string;
    externalId?: string;
    checkoutUrl?: string;
    refundedMinor?: number;
    /** Unpaid online orders are cancelled and their stock released after this time. */
    expiresAt?: Date;
  };
  /** Set when an order needs a human decision, e.g. money arrived after the order was cancelled. */
  attention?: 'PAID_AFTER_CANCELLATION' | 'INVENTORY_SHORTFALL';
  statusHistory: Array<{ status: string; at: Date; actorId: string; note?: string }>;
  inventoryReleasedAt?: Date;
  inventoryCommittedAt?: Date;
  createdAt?: Date;
}

export interface StoredPaymentEvent {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  provider: string;
  eventId: string;
  type: string;
  externalPaymentId: string;
  externalRefundId?: string;
  outcome: string;
  payloadHash: string;
  processingStatus: 'PROCESSED' | 'IGNORED';
  orderId?: string;
  createdAt?: Date;
}

export interface StoredRefund {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  orderId: string;
  provider: string;
  externalId?: string;
  amountMinor: number;
  currency: string;
  reason: string;
  idempotencyKey: string;
  status: 'PENDING_PROVIDER' | 'SUBMITTED' | 'COMPLETED' | 'FAILED';
  actorUserId: string;
  failureCode?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface StoredInventoryLevel {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  productId: string;
  variantSku: string;
  locationId: string;
  onHand: number;
  reserved: number;
  reorderPoint: number;
}

export interface StoredInventoryLocation {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  storeId: string;
  countryId: string;
  cityId: string;
  name: string;
  code: string;
  fulfilsOnlineOrders: boolean;
  active: boolean;
}

export interface StoredInventoryMovement {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  productId: string;
  variantSku: string;
  locationId: string;
  delta: number;
  reason: 'RECEIVED' | 'CORRECTION' | 'DAMAGE' | 'RETURN' | 'TRANSFER';
  note?: string;
  actorUserId: string;
  createdAt?: Date;
}

export interface StoredDeliveryPolicy {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  name: string;
  countryCode: string;
  currency: string;
  zones: Array<{
    name: string;
    cityCodes: string[];
    baseChargeMinor: number;
    sameDaySurchargeMinor: number;
    cutoffLocalHour: number;
    freeDeliveryAboveMinor?: number;
    slots?: DeliverySlot[];
  }>;
  timezoneOffsetMinutes: number;
  /** How many days ahead a customer may schedule delivery (0 = today only). */
  maxAdvanceDays?: number;
  active: boolean;
}

export interface DeliverySlot {
  code: string;
  label: string;
  /** Local hour the slot starts (0-23); a same-day slot must start after the current local hour. */
  startHour: number;
  endHour: number;
  surchargeMinor: number;
  /** Maximum orders per date; omitted means unlimited. */
  capacity?: number;
}

export interface StoredDeliverySlotBooking {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  policyId: string;
  zoneName: string;
  date: string;
  slotCode: string;
  booked: number;
}

export interface StoredTaxRule {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  countryCode: string;
  rateBasisPoints: number;
  active: boolean;
}

export interface StoredPromotion {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  code?: string;
  title: string;
  kind: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY';
  value: number;
  currency?: string;
  startsAt?: Date;
  endsAt?: Date;
  usageLimit?: number;
  usageCount: number;
  active: boolean;
}

export interface StoredGiftCard {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  codeHash: string;
  lastFour: string;
  currency: string;
  initialBalanceMinor: number;
  balanceMinor: number;
  status: 'ACTIVE' | 'DISABLED' | 'DEPLETED';
  expiresAt?: Date;
  createdAt?: Date;
}

export interface StoredLoyaltyAccount {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  customerId: string;
  pointsBalance: number;
  lifetimePoints: number;
  updatedAt?: Date;
}

export interface StoredLoyaltyEntry {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  accountId: string;
  customerId: string;
  points: number;
  kind: 'ORDER_DELIVERED' | 'ADJUSTMENT';
  referenceId: string;
  createdAt?: Date;
}

export interface StoredReferral {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  customerId: string;
  code: string;
  rewardBasisPoints: number;
  uses: number;
  active: boolean;
  createdAt?: Date;
}

export interface StoredContentPage {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  title: string;
  slug: string;
  locale: string;
  body: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  seoTitle?: string;
  seoDescription?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface StoredRedirect {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  active: boolean;
  createdAt?: Date;
}

export interface StoredSegment {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  name: string;
  rules: Array<{ field: string; operator: string; value: string }>;
  active: boolean;
  createdAt?: Date;
}

export interface StoredCampaign {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  name: string;
  channel: 'EMAIL' | 'SMS' | 'PUSH';
  segmentId: string;
  subject?: string;
  content: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED';
  scheduledAt?: Date;
  sentAt?: Date;
  deliveryProvider?: string;
  providerMessageId?: string;
  acceptedRecipientCount?: number;
  failureCode?: string;
  createdAt?: Date;
}

export interface StoredOAuthState {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  actorUserId: string;
  provider: string;
  stateHash: string;
  expiresAt: Date;
  usedAt?: Date;
}

export interface StoredIntegrationCredential {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  provider: string;
  credential: { version: 1; iv: string; tag: string; ciphertext: string };
  status: 'CONNECTED' | 'DISABLED' | 'ERROR';
  connectedByUserId: string;
  expiresAt?: Date;
  updatedAt?: Date;
}

export interface StoredAuditEvent {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Map<string, string> | Record<string, string>;
  createdAt?: Date;
}

function containsOrgId(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const record = value as UnknownRecord;
  if (typeof record.orgId === 'string' && record.orgId.length > 0) return true;
  return ['$and', '$or'].some((operator) => {
    const branch = record[operator];
    return Array.isArray(branch) && branch.some(containsOrgId);
  });
}

export function assertTenantFilter(filter: unknown): void {
  if (!containsOrgId(filter)) {
    throw new AppError('TENANT_FILTER_REQUIRED', 500, 'Tenant-owned queries require an orgId filter');
  }
}

export function buildScopedStoreFilter(
  orgId: string,
  scope: { all: boolean; storeIds: readonly string[] },
): { orgId: string; storeId?: { $in: readonly string[] } } {
  if (scope.all) return { orgId };
  return { orgId, storeId: { $in: scope.storeIds } };
}

export function tenantPlugin(schema: MongooseSchema): void {
  schema.add({ orgId: { type: String, required: true, index: true, immutable: true } });

  const enforce = function (this: Query<unknown, unknown>): void {
    if (this.getOptions().crossTenant === true) return;
    assertTenantFilter(this.getFilter());
  };

  schema.pre('find', enforce);
  schema.pre('findOne', enforce);
  schema.pre('countDocuments', enforce);
  schema.pre('updateOne', enforce);
  schema.pre('updateMany', enforce);
  schema.pre('deleteOne', enforce);
  schema.pre('deleteMany', enforce);
  schema.pre('findOneAndUpdate', enforce);
  schema.pre('findOneAndDelete', enforce);
}

const timestamps = { timestamps: true, versionKey: false } as const;

const organizationSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    defaultCurrency: { type: String, required: true, default: 'AED' },
    timezone: { type: String, required: true, default: 'Asia/Dubai' },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'DELETED'], default: 'ACTIVE' },
  },
  timestamps,
);

const geographySchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    kind: { type: String, enum: ['MARKET', 'COUNTRY', 'CITY'], required: true },
    parentId: { type: String },
    code: { type: String, required: true },
    name: { type: String, required: true },
    locale: { type: String, required: true },
    currency: { type: String, required: true },
    timezoneOffsetMinutes: { type: Number, required: true, default: 240 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
geographySchema.plugin(tenantPlugin);
geographySchema.index({ orgId: 1, kind: 1, code: 1 }, { unique: true });

const storeSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    countryId: { type: String, required: true, index: true },
    cityId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    timezone: { type: String, required: true },
    currency: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
storeSchema.plugin(tenantPlugin);
storeSchema.index({ orgId: 1, slug: 1 }, { unique: true });

const locationSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    storeId: { type: String, required: true, index: true },
    countryId: { type: String, required: true, index: true },
    cityId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    code: { type: String, required: true },
    fulfilsOnlineOrders: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
locationSchema.plugin(tenantPlugin);
locationSchema.index({ orgId: 1, code: 1 }, { unique: true });

const staffUserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
  },
  timestamps,
);

const passwordResetTokenSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: Date,
  },
  timestamps,
);

const roleSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    system: { type: Boolean, default: false },
    permissions: [{ type: String, enum: permissionKeys }],
  },
  timestamps,
);
roleSchema.plugin(tenantPlugin);
roleSchema.index({ orgId: 1, name: 1 }, { unique: true });

const membershipSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    roleId: { type: String, required: true },
    status: { type: String, enum: ['INVITED', 'ACTIVE', 'DISABLED'], default: 'INVITED' },
    scope: {
      all: { type: Boolean, default: false },
      countryIds: [{ type: String }],
      cityIds: [{ type: String }],
      storeIds: [{ type: String }],
      locationIds: [{ type: String }],
    },
  },
  timestamps,
);
membershipSchema.plugin(tenantPlugin);
membershipSchema.index({ orgId: 1, userId: 1 }, { unique: true });

const staffInvitationSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    membershipId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: Date,
  },
  timestamps,
);
staffInvitationSchema.plugin(tenantPlugin);
staffInvitationSchema.index({ orgId: 1, membershipId: 1, usedAt: 1 });

const customerSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' },
    emailVerified: { type: Boolean },
    marketingConsent: { type: Boolean, default: false },
    addresses: [
      {
        _id: false,
        id: { type: String, required: true },
        label: { type: String, required: true },
        country: { type: String, required: true },
        city: { type: String, required: true },
        line1: { type: String, required: true },
        postalCode: String,
      },
    ],
  },
  timestamps,
);
customerSchema.plugin(tenantPlugin);
customerSchema.index({ orgId: 1, email: 1 }, { unique: true });

const customerPasswordResetTokenSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: Date,
  },
  timestamps,
);
customerPasswordResetTokenSchema.plugin(tenantPlugin);

const customerEmailVerificationSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    customerId: { type: String, required: true },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    attempts: { type: Number, required: true, default: 0 },
    sentAt: { type: Date, required: true },
  },
  timestamps,
);
customerEmailVerificationSchema.plugin(tenantPlugin);
customerEmailVerificationSchema.index({ orgId: 1, customerId: 1 }, { unique: true });

const productSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    description: { type: String, default: '' },
    careInstructions: { type: String, default: '' },
    status: { type: String, enum: ['DRAFT', 'ACTIVE', 'ARCHIVED'], default: 'DRAFT' },
    productType: { type: String, default: '' },
    vendor: { type: String, default: 'giftsnmoments' },
    tags: [{ type: String }],
    filterValues: [{ type: String }],
    storeIds: [{ type: String }],
    personalizationFields: [
      {
        _id: false,
        key: String,
        label: String,
        type: { type: String, enum: ['TEXT', 'TEXTAREA', 'NUMBER', 'DATE', 'IMAGE', 'SELECT'] },
        required: Boolean,
        options: [String],
      },
    ],
    variants: [
      {
        sku: { type: String, required: true },
        title: { type: String, required: true },
        price: {
          amountMinor: { type: Number, required: true },
          currency: { type: String, required: true },
        },
        compareAt: { amountMinor: Number, currency: String },
        marketPrices: [
          {
            _id: false,
            marketCode: { type: String, required: true },
            amountMinor: { type: Number, required: true },
            currency: { type: String, required: true },
          },
        ],
        optionValues: { type: Map, of: String },
        inventoryTracked: { type: Boolean, default: false },
      },
    ],
    media: [
      {
        _id: false,
        sourceUrl: String,
        storageKey: String,
        /** Where the image was copied from before moving to our storage. */
        originUrl: String,
        alt: String,
        position: Number,
      },
    ],
    source: {
      kind: { type: String, enum: ['CAPTURED_FNP', 'CMS', 'ERP'], required: true },
      externalId: String,
      sourcePath: String,
      importedAt: Date,
    },
  },
  timestamps,
);
productSchema.plugin(tenantPlugin);
productSchema.index({ orgId: 1, slug: 1 }, { unique: true });
productSchema.index({ orgId: 1, 'variants.sku': 1 });

const inventorySchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    productId: { type: String, required: true, index: true },
    variantSku: { type: String, required: true, index: true },
    locationId: { type: String, required: true, index: true },
    onHand: { type: Number, required: true, default: 0 },
    reserved: { type: Number, required: true, default: 0 },
    reorderPoint: { type: Number, required: true, default: 0 },
  },
  timestamps,
);
inventorySchema.plugin(tenantPlugin);
inventorySchema.index({ orgId: 1, variantSku: 1, locationId: 1 }, { unique: true });

const inventoryMovementSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    productId: { type: String, required: true, index: true },
    variantSku: { type: String, required: true, index: true },
    locationId: { type: String, required: true, index: true },
    delta: { type: Number, required: true },
    reason: {
      type: String,
      enum: ['RECEIVED', 'CORRECTION', 'DAMAGE', 'RETURN', 'TRANSFER'],
      required: true,
    },
    note: String,
    actorUserId: { type: String, required: true },
  },
  timestamps,
);
inventoryMovementSchema.plugin(tenantPlugin);
inventoryMovementSchema.index({ orgId: 1, locationId: 1, createdAt: -1 });

const auditSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    actorUserId: { type: String, required: true },
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, required: true },
    metadata: { type: Map, of: String },
  },
  timestamps,
);
auditSchema.plugin(tenantPlugin);
auditSchema.index({ orgId: 1, createdAt: -1 });

const cartSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true },
    currency: { type: String, required: true },
    marketCode: { type: String, required: true },
    status: { type: String, enum: ['ACTIVE', 'CONVERTED', 'ABANDONED'], default: 'ACTIVE' },
    lines: [
      {
        _id: false,
        productId: { type: String, required: true },
        variantSku: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        personalization: { type: Map, of: String, default: {} },
      },
    ],
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  timestamps,
);
cartSchema.plugin(tenantPlugin);
cartSchema.index({ orgId: 1, _id: 1, status: 1 });

const orderSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    number: { type: String, required: true },
    cartId: { type: String, required: true },
    fulfillmentLocationId: { type: String, required: true, index: true },
    status: { type: String, required: true },
    currency: { type: String, required: true },
    lines: [
      {
        _id: false,
        productId: String,
        variantSku: String,
        title: String,
        quantity: Number,
        unitPriceMinor: Number,
        totalMinor: Number,
        personalization: { type: Map, of: String },
        inventoryReserved: { type: Boolean, default: false },
      },
    ],
    totals: {
      subtotalMinor: Number,
      discountMinor: Number,
      deliveryMinor: Number,
      platformFeeMinor: Number,
      taxMinor: Number,
      totalMinor: Number,
    },
    customer: { email: String, name: String, phone: String },
    recipient: { type: { _id: false, name: String, phone: String }, default: undefined },
    surpriseGift: Boolean,
    shippingAddress: {
      country: String,
      city: String,
      line1: String,
      building: String,
      floor: String,
      directions: String,
      addressType: { type: String, enum: ['HOME', 'OFFICE', 'OTHER'] },
      postalCode: String,
    },
    deliveryInstructions: String,
    delivery: {
      type: {
        _id: false,
        date: String,
        slotCode: String,
        sameDay: Boolean,
        policyId: String,
        zoneName: String,
      },
      default: undefined,
    },
    giftMessage: String,
    discounts: {
      type: {
        _id: false,
        promotionId: String,
        giftCardId: String,
        giftCardMinor: Number,
        referralId: String,
        restoredAt: Date,
      },
      default: undefined,
    },
    payment: {
      provider: String,
      status: String,
      externalId: String,
      checkoutUrl: String,
      refundedMinor: { type: Number, default: 0, min: 0 },
      expiresAt: Date,
    },
    attention: { type: String, enum: ['PAID_AFTER_CANCELLATION', 'INVENTORY_SHORTFALL'] },
    statusHistory: [
      { _id: false, status: String, at: Date, actorId: String, note: String },
    ],
    inventoryReleasedAt: Date,
    inventoryCommittedAt: Date,
  },
  timestamps,
);
orderSchema.plugin(tenantPlugin);
orderSchema.index({ orgId: 1, number: 1 }, { unique: true });
orderSchema.index({ orgId: 1, cartId: 1 }, { unique: true });
orderSchema.index({ orgId: 1, status: 1, 'payment.expiresAt': 1 });
orderSchema.index({ orgId: 1, 'customer.email': 1, createdAt: -1 });

const deliverySlotBookingSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    policyId: { type: String, required: true },
    zoneName: { type: String, required: true },
    date: { type: String, required: true },
    slotCode: { type: String, required: true },
    booked: { type: Number, required: true, min: 0, default: 0 },
  },
  timestamps,
);
deliverySlotBookingSchema.plugin(tenantPlugin);
deliverySlotBookingSchema.index(
  { orgId: 1, policyId: 1, zoneName: 1, date: 1, slotCode: 1 },
  { unique: true },
);

const paymentEventSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    type: { type: String, required: true },
    externalPaymentId: { type: String, required: true },
    externalRefundId: String,
    outcome: { type: String, required: true },
    payloadHash: { type: String, required: true },
    processingStatus: { type: String, enum: ['PROCESSED', 'IGNORED'], required: true },
    orderId: String,
  },
  timestamps,
);
paymentEventSchema.plugin(tenantPlugin);
paymentEventSchema.index({ orgId: 1, provider: 1, eventId: 1 }, { unique: true });
paymentEventSchema.index({ orgId: 1, externalPaymentId: 1, createdAt: -1 });

const refundSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    orderId: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    externalId: String,
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true },
    reason: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    status: {
      type: String,
      enum: ['PENDING_PROVIDER', 'SUBMITTED', 'COMPLETED', 'FAILED'],
      required: true,
    },
    actorUserId: { type: String, required: true },
    failureCode: String,
  },
  timestamps,
);
refundSchema.plugin(tenantPlugin);
refundSchema.index({ orgId: 1, idempotencyKey: 1 }, { unique: true });
refundSchema.index({ orgId: 1, orderId: 1, createdAt: -1 });

const deliveryPolicySchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    name: { type: String, required: true },
    countryCode: { type: String, required: true },
    currency: { type: String, required: true },
    zones: [
      {
        _id: false,
        name: String,
        cityCodes: [String],
        baseChargeMinor: Number,
        sameDaySurchargeMinor: Number,
        cutoffLocalHour: Number,
        freeDeliveryAboveMinor: Number,
        slots: [
          {
            _id: false,
            code: { type: String, required: true },
            label: { type: String, required: true },
            startHour: { type: Number, required: true, min: 0, max: 23 },
            endHour: { type: Number, required: true, min: 1, max: 24 },
            surchargeMinor: { type: Number, default: 0, min: 0 },
            capacity: { type: Number, min: 0 },
          },
        ],
      },
    ],
    timezoneOffsetMinutes: { type: Number, required: true, default: 240 },
    maxAdvanceDays: { type: Number, default: 30, min: 0, max: 365 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
deliveryPolicySchema.plugin(tenantPlugin);
deliveryPolicySchema.index({ orgId: 1, countryCode: 1, name: 1 }, { unique: true });

const promotionSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    code: { type: String, uppercase: true, trim: true },
    title: { type: String, required: true },
    kind: { type: String, enum: ['PERCENTAGE', 'FIXED', 'FREE_DELIVERY'], required: true },
    value: { type: Number, required: true },
    currency: String,
    startsAt: Date,
    endsAt: Date,
    usageLimit: Number,
    usageCount: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
promotionSchema.plugin(tenantPlugin);
promotionSchema.index({ orgId: 1, code: 1 }, { unique: true, sparse: true });

const giftCardSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    codeHash: { type: String, required: true },
    lastFour: { type: String, required: true },
    currency: { type: String, required: true },
    initialBalanceMinor: { type: Number, required: true, min: 1 },
    balanceMinor: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['ACTIVE', 'DISABLED', 'DEPLETED'], default: 'ACTIVE' },
    expiresAt: Date,
  },
  timestamps,
);
giftCardSchema.plugin(tenantPlugin);
giftCardSchema.index({ orgId: 1, codeHash: 1 }, { unique: true });

const loyaltyAccountSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    pointsBalance: { type: Number, required: true, default: 0, min: 0 },
    lifetimePoints: { type: Number, required: true, default: 0, min: 0 },
  },
  timestamps,
);
loyaltyAccountSchema.plugin(tenantPlugin);
loyaltyAccountSchema.index({ orgId: 1, customerId: 1 }, { unique: true });

const loyaltyEntrySchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    accountId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    points: { type: Number, required: true },
    kind: { type: String, enum: ['ORDER_DELIVERED', 'ADJUSTMENT'], required: true },
    referenceId: { type: String, required: true },
  },
  timestamps,
);
loyaltyEntrySchema.plugin(tenantPlugin);
loyaltyEntrySchema.index({ orgId: 1, kind: 1, referenceId: 1 }, { unique: true });

const referralSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    rewardBasisPoints: { type: Number, required: true, default: 1000, min: 0, max: 10000 },
    uses: { type: Number, required: true, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
referralSchema.plugin(tenantPlugin);
referralSchema.index({ orgId: 1, code: 1 }, { unique: true });
referralSchema.index({ orgId: 1, customerId: 1 }, { unique: true });

const taxRuleSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    countryCode: { type: String, required: true },
    rateBasisPoints: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
taxRuleSchema.plugin(tenantPlugin);
taxRuleSchema.index({ orgId: 1, countryCode: 1 }, { unique: true });

const contentPageSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    locale: { type: String, required: true, default: 'en-AE' },
    body: { type: String, required: true, default: '' },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    seoTitle: String,
    seoDescription: String,
  },
  timestamps,
);
contentPageSchema.plugin(tenantPlugin);
contentPageSchema.index({ orgId: 1, locale: 1, slug: 1 }, { unique: true });

const redirectSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    fromPath: { type: String, required: true },
    toPath: { type: String, required: true },
    statusCode: { type: Number, enum: [301, 302], default: 301 },
    active: { type: Boolean, default: true },
  },
  timestamps,
);
redirectSchema.plugin(tenantPlugin);
redirectSchema.index({ orgId: 1, fromPath: 1 }, { unique: true });

const segmentSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    rules: [{ _id: false, field: String, operator: String, value: String }],
    active: { type: Boolean, default: true },
  },
  timestamps,
);
segmentSchema.plugin(tenantPlugin);
segmentSchema.index({ orgId: 1, name: 1 }, { unique: true });

const campaignSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    channel: { type: String, enum: ['EMAIL', 'SMS', 'PUSH'], required: true },
    segmentId: { type: String, required: true, index: true },
    subject: String,
    content: { type: String, required: true },
    status: { type: String, enum: ['DRAFT', 'SCHEDULED', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED'], default: 'DRAFT' },
    scheduledAt: Date,
    sentAt: Date,
    deliveryProvider: String,
    providerMessageId: String,
    acceptedRecipientCount: { type: Number, min: 0 },
    failureCode: String,
  },
  timestamps,
);
campaignSchema.plugin(tenantPlugin);
campaignSchema.index({ orgId: 1, status: 1, scheduledAt: 1 });

const oauthStateSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    actorUserId: { type: String, required: true },
    provider: { type: String, required: true },
    stateHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    usedAt: Date,
  },
  timestamps,
);
oauthStateSchema.plugin(tenantPlugin);

const integrationCredentialSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    credential: {
      version: { type: Number, required: true, enum: [1] },
      iv: { type: String, required: true },
      tag: { type: String, required: true },
      ciphertext: { type: String, required: true },
    },
    status: { type: String, enum: ['CONNECTED', 'DISABLED', 'ERROR'], required: true },
    connectedByUserId: { type: String, required: true },
    expiresAt: Date,
  },
  timestamps,
);
integrationCredentialSchema.plugin(tenantPlugin);
integrationCredentialSchema.index({ orgId: 1, provider: 1 }, { unique: true });

export const Organization: mongoose.Model<StoredOrganization> =
  (mongoose.models.Organization as mongoose.Model<StoredOrganization> | undefined) ??
  mongoose.model<StoredOrganization>(
    'Organization',
    organizationSchema as mongoose.Schema<StoredOrganization>,
  );
export const Geography: mongoose.Model<StoredGeography> =
  (mongoose.models.Geography as mongoose.Model<StoredGeography> | undefined) ??
  mongoose.model<StoredGeography>('Geography', geographySchema as mongoose.Schema<StoredGeography>);
export const Store: mongoose.Model<StoredStore> =
  (mongoose.models.Store as mongoose.Model<StoredStore> | undefined) ??
  mongoose.model<StoredStore>('Store', storeSchema as mongoose.Schema<StoredStore>);
export const StaffUser: mongoose.Model<StoredStaffUser> =
  (mongoose.models.StaffUser as mongoose.Model<StoredStaffUser> | undefined) ??
  mongoose.model<StoredStaffUser>('StaffUser', staffUserSchema as mongoose.Schema<StoredStaffUser>);
export const PasswordResetToken: mongoose.Model<StoredPasswordResetToken> =
  (mongoose.models.PasswordResetToken as mongoose.Model<StoredPasswordResetToken> | undefined) ??
  mongoose.model<StoredPasswordResetToken>(
    'PasswordResetToken',
    passwordResetTokenSchema as mongoose.Schema<StoredPasswordResetToken>,
  );
export const InventoryLocation: mongoose.Model<StoredInventoryLocation> =
  (mongoose.models.InventoryLocation as mongoose.Model<StoredInventoryLocation> | undefined) ??
  mongoose.model<StoredInventoryLocation>(
    'InventoryLocation',
    locationSchema as mongoose.Schema<StoredInventoryLocation>,
  );
export const Role: mongoose.Model<StoredRole> =
  (mongoose.models.Role as mongoose.Model<StoredRole> | undefined) ??
  mongoose.model<StoredRole>('Role', roleSchema as mongoose.Schema<StoredRole>);
export const Membership: mongoose.Model<StoredMembership> =
  (mongoose.models.Membership as mongoose.Model<StoredMembership> | undefined) ??
  mongoose.model<StoredMembership>(
    'Membership',
    membershipSchema as mongoose.Schema<StoredMembership>,
  );
export const StaffInvitation: mongoose.Model<StoredStaffInvitation> =
  (mongoose.models.StaffInvitation as mongoose.Model<StoredStaffInvitation> | undefined) ??
  mongoose.model<StoredStaffInvitation>(
    'StaffInvitation',
    staffInvitationSchema as mongoose.Schema<StoredStaffInvitation>,
  );
export const Customer: mongoose.Model<StoredCustomer> =
  (mongoose.models.Customer as mongoose.Model<StoredCustomer> | undefined) ??
  mongoose.model<StoredCustomer>('Customer', customerSchema as mongoose.Schema<StoredCustomer>);
export const CustomerEmailVerification: mongoose.Model<StoredCustomerEmailVerification> =
  (mongoose.models.CustomerEmailVerification as mongoose.Model<StoredCustomerEmailVerification> | undefined) ??
  mongoose.model<StoredCustomerEmailVerification>(
    'CustomerEmailVerification',
    customerEmailVerificationSchema as mongoose.Schema<StoredCustomerEmailVerification>,
  );
export const CustomerPasswordResetToken: mongoose.Model<StoredCustomerPasswordResetToken> =
  (mongoose.models.CustomerPasswordResetToken as mongoose.Model<StoredCustomerPasswordResetToken> | undefined) ??
  mongoose.model<StoredCustomerPasswordResetToken>(
    'CustomerPasswordResetToken',
    customerPasswordResetTokenSchema as mongoose.Schema<StoredCustomerPasswordResetToken>,
  );
export interface StoredPricingMarket {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  code: string;
  name: string;
  currency: string;
  baseCurrency: string;
  base: boolean;
  active: boolean;
  rateMode: 'AUTO' | 'MANUAL';
  rateMicros: number | null;
  rateSource: string | null;
  rateUpdatedAt: Date | null;
  markupBasisPoints: number;
  roundToMinor: number;
  /** Fixed fee added to every order in this market, in its currency's minor units. */
  platformFeeMinor?: number;
}

const pricingMarketSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    code: { type: String, required: true },
    name: { type: String, required: true },
    currency: { type: String, required: true },
    baseCurrency: { type: String, required: true },
    base: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    rateMode: { type: String, enum: ['AUTO', 'MANUAL'], default: 'AUTO' },
    rateMicros: { type: Number, default: null },
    rateSource: { type: String, default: null },
    rateUpdatedAt: { type: Date, default: null },
    markupBasisPoints: { type: Number, default: 0 },
    roundToMinor: { type: Number, default: 1 },
    platformFeeMinor: { type: Number, default: 0, min: 0 },
  },
  timestamps,
);
pricingMarketSchema.plugin(tenantPlugin);
pricingMarketSchema.index({ orgId: 1, code: 1 }, { unique: true });

export const PricingMarket: mongoose.Model<StoredPricingMarket> =
  (mongoose.models.PricingMarket as mongoose.Model<StoredPricingMarket> | undefined) ??
  mongoose.model<StoredPricingMarket>('PricingMarket', pricingMarketSchema as mongoose.Schema<StoredPricingMarket>);

/** Loads an active market's pricing settings for the pricing engine. */
export async function loadPricingMarket(orgId: string, code: string): Promise<StoredPricingMarket> {
  const market = await PricingMarket.findOne({ orgId, code, active: true }).lean();
  if (!market) throw new AppError('MARKET_NOT_FOUND', 404, `Market ${code} is not available`);
  return market;
}

export interface StoredCollection {
  _id: mongoose.Types.ObjectId;
  orgId: string;
  slug: string;
  /** Storefront URL path, e.g. "/flowers/for-bride". */
  path: string;
  title: string;
  description: string;
  /** Product slugs in display order. */
  productSlugs: string[];
  /** Filter sections the listing shows, in order (facet ids from @gnm/shared FACET_IDS). */
  facets?: string[];
  active: boolean;
  source: { kind: 'CAPTURED_FNP' | 'CMS'; sourcePath?: string; importedAt?: Date };
}

const collectionSchema = new mongoose.Schema(
  {
    orgId: { type: String, required: true, index: true },
    slug: { type: String, required: true },
    path: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    productSlugs: [{ type: String }],
    facets: { type: [String], default: undefined },
    active: { type: Boolean, default: true },
    source: {
      kind: { type: String, enum: ['CAPTURED_FNP', 'CMS'], required: true },
      sourcePath: String,
      importedAt: Date,
    },
  },
  timestamps,
);
collectionSchema.plugin(tenantPlugin);
collectionSchema.index({ orgId: 1, slug: 1 }, { unique: true });
collectionSchema.index({ orgId: 1, path: 1 }, { unique: true });

export const Collection: mongoose.Model<StoredCollection> =
  (mongoose.models.Collection as mongoose.Model<StoredCollection> | undefined) ??
  mongoose.model<StoredCollection>('Collection', collectionSchema as mongoose.Schema<StoredCollection>);

export const Product: mongoose.Model<StoredProduct> =
  (mongoose.models.Product as mongoose.Model<StoredProduct> | undefined) ??
  mongoose.model<StoredProduct>('Product', productSchema as mongoose.Schema<StoredProduct>);
export const InventoryLevel: mongoose.Model<StoredInventoryLevel> =
  (mongoose.models.InventoryLevel as mongoose.Model<StoredInventoryLevel> | undefined) ??
  mongoose.model<StoredInventoryLevel>(
    'InventoryLevel',
    inventorySchema as mongoose.Schema<StoredInventoryLevel>,
  );
export const InventoryMovement: mongoose.Model<StoredInventoryMovement> =
  (mongoose.models.InventoryMovement as mongoose.Model<StoredInventoryMovement> | undefined) ??
  mongoose.model<StoredInventoryMovement>(
    'InventoryMovement',
    inventoryMovementSchema as mongoose.Schema<StoredInventoryMovement>,
  );
export const AuditEvent: mongoose.Model<StoredAuditEvent> =
  (mongoose.models.AuditEvent as mongoose.Model<StoredAuditEvent> | undefined) ??
  mongoose.model<StoredAuditEvent>('AuditEvent', auditSchema as mongoose.Schema<StoredAuditEvent>);
export const Cart: mongoose.Model<StoredCart> =
  (mongoose.models.Cart as mongoose.Model<StoredCart> | undefined) ??
  mongoose.model<StoredCart>('Cart', cartSchema as mongoose.Schema<StoredCart>);
export const Order: mongoose.Model<StoredOrder> =
  (mongoose.models.Order as mongoose.Model<StoredOrder> | undefined) ??
  mongoose.model<StoredOrder>('Order', orderSchema as mongoose.Schema<StoredOrder>);
export const PaymentEvent: mongoose.Model<StoredPaymentEvent> =
  (mongoose.models.PaymentEvent as mongoose.Model<StoredPaymentEvent> | undefined) ??
  mongoose.model<StoredPaymentEvent>(
    'PaymentEvent',
    paymentEventSchema as mongoose.Schema<StoredPaymentEvent>,
  );
export const Refund: mongoose.Model<StoredRefund> =
  (mongoose.models.Refund as mongoose.Model<StoredRefund> | undefined) ??
  mongoose.model<StoredRefund>('Refund', refundSchema as mongoose.Schema<StoredRefund>);
export const DeliveryPolicy: mongoose.Model<StoredDeliveryPolicy> =
  (mongoose.models.DeliveryPolicy as mongoose.Model<StoredDeliveryPolicy> | undefined) ??
  mongoose.model<StoredDeliveryPolicy>(
    'DeliveryPolicy',
    deliveryPolicySchema as mongoose.Schema<StoredDeliveryPolicy>,
  );
export const DeliverySlotBooking: mongoose.Model<StoredDeliverySlotBooking> =
  (mongoose.models.DeliverySlotBooking as mongoose.Model<StoredDeliverySlotBooking> | undefined) ??
  mongoose.model<StoredDeliverySlotBooking>(
    'DeliverySlotBooking',
    deliverySlotBookingSchema as mongoose.Schema<StoredDeliverySlotBooking>,
  );
export const Promotion: mongoose.Model<StoredPromotion> =
  (mongoose.models.Promotion as mongoose.Model<StoredPromotion> | undefined) ??
  mongoose.model<StoredPromotion>('Promotion', promotionSchema as mongoose.Schema<StoredPromotion>);
export const GiftCard: mongoose.Model<StoredGiftCard> =
  (mongoose.models.GiftCard as mongoose.Model<StoredGiftCard> | undefined) ??
  mongoose.model<StoredGiftCard>('GiftCard', giftCardSchema as mongoose.Schema<StoredGiftCard>);
export const LoyaltyAccount: mongoose.Model<StoredLoyaltyAccount> =
  (mongoose.models.LoyaltyAccount as mongoose.Model<StoredLoyaltyAccount> | undefined) ??
  mongoose.model<StoredLoyaltyAccount>('LoyaltyAccount', loyaltyAccountSchema as mongoose.Schema<StoredLoyaltyAccount>);
export const LoyaltyEntry: mongoose.Model<StoredLoyaltyEntry> =
  (mongoose.models.LoyaltyEntry as mongoose.Model<StoredLoyaltyEntry> | undefined) ??
  mongoose.model<StoredLoyaltyEntry>('LoyaltyEntry', loyaltyEntrySchema as mongoose.Schema<StoredLoyaltyEntry>);
export const Referral: mongoose.Model<StoredReferral> =
  (mongoose.models.Referral as mongoose.Model<StoredReferral> | undefined) ??
  mongoose.model<StoredReferral>('Referral', referralSchema as mongoose.Schema<StoredReferral>);
export const TaxRule: mongoose.Model<StoredTaxRule> =
  (mongoose.models.TaxRule as mongoose.Model<StoredTaxRule> | undefined) ??
  mongoose.model<StoredTaxRule>('TaxRule', taxRuleSchema as mongoose.Schema<StoredTaxRule>);
export const ContentPage: mongoose.Model<StoredContentPage> =
  (mongoose.models.ContentPage as mongoose.Model<StoredContentPage> | undefined) ??
  mongoose.model<StoredContentPage>(
    'ContentPage',
    contentPageSchema as mongoose.Schema<StoredContentPage>,
  );
export const Redirect: mongoose.Model<StoredRedirect> =
  (mongoose.models.Redirect as mongoose.Model<StoredRedirect> | undefined) ??
  mongoose.model<StoredRedirect>('Redirect', redirectSchema as mongoose.Schema<StoredRedirect>);
export const Segment: mongoose.Model<StoredSegment> =
  (mongoose.models.Segment as mongoose.Model<StoredSegment> | undefined) ??
  mongoose.model<StoredSegment>('Segment', segmentSchema as mongoose.Schema<StoredSegment>);
export const Campaign: mongoose.Model<StoredCampaign> =
  (mongoose.models.Campaign as mongoose.Model<StoredCampaign> | undefined) ??
  mongoose.model<StoredCampaign>('Campaign', campaignSchema as mongoose.Schema<StoredCampaign>);
export const OAuthState: mongoose.Model<StoredOAuthState> =
  (mongoose.models.OAuthState as mongoose.Model<StoredOAuthState> | undefined) ??
  mongoose.model<StoredOAuthState>('OAuthState', oauthStateSchema as mongoose.Schema<StoredOAuthState>);
export const IntegrationCredential: mongoose.Model<StoredIntegrationCredential> =
  (mongoose.models.IntegrationCredential as mongoose.Model<StoredIntegrationCredential> | undefined) ??
  mongoose.model<StoredIntegrationCredential>(
    'IntegrationCredential',
    integrationCredentialSchema as mongoose.Schema<StoredIntegrationCredential>,
  );

export async function connectDatabase(uri: string): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  await mongoose.connect(uri, { autoIndex: process.env.NODE_ENV !== 'production' });
}

/** Builds every model's declared indexes (autoIndex is off in production). Never drops indexes. */
export async function ensureIndexes(): Promise<string[]> {
  const models = Object.values(mongoose.models);
  await Promise.all(models.map((model) => model.createIndexes()));
  return models.map((model) => model.collection.collectionName).sort();
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

export async function runTransaction<T>(operation: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    if (result === undefined) throw new AppError('TRANSACTION_ABORTED', 500, 'Transaction did not complete');
    return result;
  } finally {
    await session.endSession();
  }
}

