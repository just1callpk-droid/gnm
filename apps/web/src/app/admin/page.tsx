'use client';

import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { type PricedProduct, PricingSection } from './PricingSection';

type Product = {
  id: string;
  title: string;
  slug: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  storeIds?: string[];
  variants: Array<{
    sku: string;
    title: string;
    price: { amountMinor: number; currency: string };
    marketPrices?: Array<{ marketCode: string; amountMinor: number; currency: string }>;
  }>;
  description?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  media?: Array<{ sourceUrl: string; alt: string; position: number }>;
};

type AdminOrder = {
  id: string;
  number: string;
  status: string;
  fulfillmentLocationId: string;
  currency?: string;
  totalMinor?: number;
  paymentProvider?: string;
  paymentStatus?: string;
  refundedMinor?: number;
  customerName?: string;
  createdAt?: string;
};

type InventoryRecord = {
  id: string;
  productId: string;
  variantSku: string;
  locationId: string;
  onHand: number;
  reserved: number;
  reorderPoint?: number;
};

type AdminRole = {
  id: string;
  name: string;
  system: boolean;
  permissions: string[];
};

type AdminStaff = {
  membershipId: string;
  email: string;
  name: string;
  roleId: string;
  roleName: string;
  status: 'INVITED' | 'ACTIVE' | 'DISABLED';
  scope: {
    all: boolean;
    countryIds: string[];
    cityIds: string[];
    storeIds: string[];
    locationIds: string[];
  };
};

type AdminCustomer = {
  id: string;
  email: string;
  name: string;
  phone?: string;
  status: 'ACTIVE' | 'DISABLED';
  marketingConsent: boolean;
  orderCount: number;
  lastOrderAt?: string;
};

type ContentPage = { id: string; title: string; slug: string; locale: string; body: string; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; seoTitle?: string; seoDescription?: string; updatedAt?: string };
type Redirect = { id: string; fromPath: string; toPath: string; statusCode: 301 | 302; active: boolean };
type AuditEvent = { id: string; actorUserId: string; action: string; resourceType: string; resourceId: string; createdAt?: string };
type MarketSnapshot = {
  geographies: Array<{ id: string; kind: 'MARKET' | 'COUNTRY' | 'CITY'; parentId?: string; code: string; name: string; locale: string; currency: string; active: boolean }>;
  stores: Array<{ id: string; countryId: string; cityId: string; name: string; slug: string; timezone: string; currency: string; active: boolean }>;
  locations: Array<{ id: string; storeId: string; countryId: string; cityId: string; name: string; code: string; fulfilsOnlineOrders: boolean; active: boolean }>;
  deliveryPolicies: Array<{ id: string; name: string; countryCode: string; currency: string; active: boolean; zones: unknown[] }>;
  taxRules: Array<{ id: string; countryCode: string; rateBasisPoints: number; active: boolean }>;
};
type MarketingSnapshot = {
  promotions: Array<{ id: string; code?: string; title: string; kind: 'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY'; value: number; currency?: string; active: boolean }>;
  segments: Array<{ id: string; name: string; rules: Array<{ field: string; operator: string; value: string }>; active: boolean }>;
  campaigns: Array<{ id: string; name: string; channel: 'EMAIL' | 'SMS' | 'PUSH'; segmentId: string; subject?: string; status: 'DRAFT' | 'SCHEDULED' | 'PROCESSING' | 'SENT' | 'FAILED' | 'CANCELLED'; scheduledAt?: string }>;
  abandonedCheckoutCount: number;
  giftCards: Array<{ id: string; lastFour: string; currency: string; initialBalanceMinor: number; balanceMinor: number; status: 'ACTIVE' | 'DISABLED' | 'DEPLETED'; expiresAt?: string }>;
  loyaltyAccountCount: number;
  referrals: Array<{ id: string; customerId: string; code: string; uses: number; active: boolean }>;
};
type IntegrationStatus = {
  provider: string;
  status: 'CONNECTED' | 'DISABLED' | 'ERROR';
  updatedAt?: string;
};

const permissionOptions = [
  'org.manage', 'markets.manage', 'stores.manage', 'staff.manage', 'roles.manage',
  'catalog.view', 'catalog.manage', 'inventory.view', 'inventory.manage', 'pricing.manage',
  'delivery.manage', 'orders.view', 'orders.manage', 'orders.refund', 'customers.view',
  'customers.manage', 'content.manage', 'marketing.manage', 'integrations.manage',
  'analytics.view', 'finance.view', 'audit.view',
] as const;

const nextOrderStatuses: Record<string, string[]> = {
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY_FOR_DISPATCH', 'CANCELLED'],
  READY_FOR_DISPATCH: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['READY_FOR_DISPATCH', 'CANCELLED'],
  DELIVERED: ['RETURN_REQUESTED', 'REPLACEMENT_REQUESTED', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['REFUNDED', 'RETURN_REQUESTED'],
  RETURN_REQUESTED: ['RETURNED', 'REPLACEMENT_REQUESTED'],
  RETURNED: ['REFUNDED', 'REPLACEMENT_REQUESTED'],
  REPLACEMENT_REQUESTED: ['REPLACED', 'CANCELLED'],
  REPLACED: ['DELIVERED'],
};

const sections = [
  ['Overview', 'overview'],
  ['Products', 'products'],
  ['Pricing', 'pricing'],
  ['Orders', 'orders'],
  ['Inventory', 'inventory'],
  ['Customers', 'customers'],
  ['Content', 'content'],
  ['Marketing', 'marketing'],
  ['Markets & delivery', 'markets'],
  ['Staff & roles', 'staff'],
  ['Settings', 'settings'],
  ['Activity log', 'audit'],
] as const;

function minorUnits(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

function downloadProducts(products: Product[]): void {
  const rows = [
    ['title', 'slug', 'status', 'sku', 'priceMinor', 'currency'],
    ...products.map((product) => [
      product.title,
      product.slug,
      product.status,
      product.variants[0]?.sku ?? '',
      String(product.variants[0]?.price.amountMinor ?? ''),
      product.variants[0]?.price.currency ?? '',
    ]),
  ];
  const csv = rows.map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'giftsnmoments-products.csv';
  link.click();
  URL.revokeObjectURL(url);
}

function parseCsvRow(line: string): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]!;
    if (character === '"' && quoted && line[index + 1] === '"') { value += '"'; index += 1; continue; }
    if (character === '"') { quoted = !quoted; continue; }
    if (character === ',' && !quoted) { values.push(value); value = ''; continue; }
    value += character;
  }
  values.push(value);
  return values;
}

export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [section, setSection] = useState<(typeof sections)[number][1]>('overview');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [staff, setStaff] = useState<AdminStaff[]>([]);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [redirects, setRedirects] = useState<Redirect[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [markets, setMarkets] = useState<MarketSnapshot>({ geographies: [], stores: [], locations: [], deliveryPolicies: [], taxRules: [] });
  const [marketing, setMarketing] = useState<MarketingSnapshot>({ promotions: [], segments: [], campaigns: [], abandonedCheckoutCount: 0, giftCards: [], loyaltyAccountCount: 0, referrals: [] });
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [productType, setProductType] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [pkPrice, setPkPrice] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [mediaUrl, setMediaUrl] = useState('');
  const [storeIdsText, setStoreIdsText] = useState('');
  const [inventoryProductId, setInventoryProductId] = useState('');
  const [inventorySku, setInventorySku] = useState('');
  const [inventoryLocationId, setInventoryLocationId] = useState('');
  const [inventoryDelta, setInventoryDelta] = useState('');
  const [inventoryReason, setInventoryReason] = useState('RECEIVED');
  const [inventoryNote, setInventoryNote] = useState('');
  const [transferFromLocationId, setTransferFromLocationId] = useState('');
  const [transferToLocationId, setTransferToLocationId] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [roleName, setRoleName] = useState('');
  const [rolePermissions, setRolePermissions] = useState<string[]>(['catalog.view']);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRoleId, setStaffRoleId] = useState('');
  const [staffAllScope, setStaffAllScope] = useState(false);
  const [staffStoreIds, setStaffStoreIds] = useState('');
  const [staffLocationIds, setStaffLocationIds] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageLocale, setPageLocale] = useState('en-AE');
  const [pageBody, setPageBody] = useState('');
  const [pageSeoTitle, setPageSeoTitle] = useState('');
  const [pageSeoDescription, setPageSeoDescription] = useState('');
  const [redirectFrom, setRedirectFrom] = useState('');
  const [redirectTo, setRedirectTo] = useState('');
  const [geoKind, setGeoKind] = useState<'MARKET' | 'COUNTRY' | 'CITY'>('COUNTRY');
  const [geoParentId, setGeoParentId] = useState('');
  const [geoCode, setGeoCode] = useState('');
  const [geoName, setGeoName] = useState('');
  const [geoLocale, setGeoLocale] = useState('en-AE');
  const [geoCurrency, setGeoCurrency] = useState('AED');
  const [storeCountryId, setStoreCountryId] = useState('');
  const [storeCityId, setStoreCityId] = useState('');
  const [storeName, setStoreName] = useState('');
  const [storeSlug, setStoreSlug] = useState('');
  const [storeTimezone, setStoreTimezone] = useState('Asia/Dubai');
  const [storeCurrency, setStoreCurrency] = useState('AED');
  const [locationStoreId, setLocationStoreId] = useState('');
  const [locationCountryId, setLocationCountryId] = useState('');
  const [locationCityId, setLocationCityId] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationCode, setLocationCode] = useState('');
  const [deliveryName, setDeliveryName] = useState('Standard delivery');
  const [deliveryCountry, setDeliveryCountry] = useState('AE');
  const [deliveryCurrency, setDeliveryCurrency] = useState('AED');
  const [deliveryCities, setDeliveryCities] = useState('Dubai');
  const [deliveryCharge, setDeliveryCharge] = useState('20.00');
  const [taxCountry, setTaxCountry] = useState('AE');
  const [taxRate, setTaxRate] = useState('5');
  const [promotionTitle, setPromotionTitle] = useState('');
  const [promotionCode, setPromotionCode] = useState('');
  const [promotionKind, setPromotionKind] = useState<'PERCENTAGE' | 'FIXED' | 'FREE_DELIVERY'>('PERCENTAGE');
  const [promotionValue, setPromotionValue] = useState('10');
  const [segmentName, setSegmentName] = useState('');
  const [segmentField, setSegmentField] = useState('marketingConsent');
  const [segmentValue, setSegmentValue] = useState('true');
  const [campaignName, setCampaignName] = useState('');
  const [campaignSegmentId, setCampaignSegmentId] = useState('');
  const [campaignSubject, setCampaignSubject] = useState('');
  const [campaignContent, setCampaignContent] = useState('');
  const [campaignScheduledAt, setCampaignScheduledAt] = useState('');
  const [giftCardValue, setGiftCardValue] = useState('100.00');
  const [giftCardCurrency, setGiftCardCurrency] = useState('AED');
  const [issuedGiftCardCode, setIssuedGiftCardCode] = useState('');
  const [referralCustomerId, setReferralCustomerId] = useState('');

  const activeProducts = useMemo(
    () => products.filter((product) => product.status === 'ACTIVE').length,
    [products],
  );

  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const response = await fetch(`/api/admin/proxy${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
    });
    const payload = (await response.json()) as {
      data?: T;
      error?: { message?: string };
    };
    if (!response.ok) {
      if (response.status === 401) {
        setAuthenticated(false);
      }
      throw new Error(payload.error?.message ?? 'The request could not be completed');
    }
    return payload.data as T;
  }

  async function loadProducts(): Promise<void> {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      setProducts(await request<Product[]>('/products'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load products');
    } finally {
      setLoading(false);
    }
  }

  async function loadOrders(): Promise<void> {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      setOrders(await request<AdminOrder[]>('/admin/orders?limit=100'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load orders');
    } finally {
      setLoading(false);
    }
  }

  async function loadInventory(): Promise<void> {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      setInventory(await request<InventoryRecord[]>('/admin/inventory?limit=250'));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load inventory');
    } finally {
      setLoading(false);
    }
  }

  async function loadIdentity(): Promise<void> {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      const [roleRows, staffRows] = await Promise.all([
        request<AdminRole[]>('/admin/roles'),
        request<AdminStaff[]>('/admin/staff'),
      ]);
      setRoles(roleRows);
      setStaff(staffRows);
      setStaffRoleId((current) => current || roleRows[0]?.id || '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load staff and roles');
    } finally {
      setLoading(false);
    }
  }

  async function loadCustomers(query = customerQuery): Promise<void> {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      const suffix = query.trim() ? `?q=${encodeURIComponent(query.trim())}&limit=250` : '?limit=250';
      setCustomers(await request<AdminCustomer[]>(`/admin/customers${suffix}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load customers');
    } finally {
      setLoading(false);
    }
  }

  async function loadContent(): Promise<void> {
    if (!authenticated) return;
    setLoading(true); setError('');
    try {
      const [pageRows, redirectRows] = await Promise.all([
        request<ContentPage[]>('/admin/content/pages'),
        request<Redirect[]>('/admin/content/redirects'),
      ]);
      setPages(pageRows); setRedirects(redirectRows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load content');
    } finally { setLoading(false); }
  }

  async function loadAudit(): Promise<void> {
    if (!authenticated) return;
    setLoading(true); setError('');
    try { setAuditEvents(await request<AuditEvent[]>('/admin/audit?limit=250')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load activity'); }
    finally { setLoading(false); }
  }

  async function loadMarkets(): Promise<void> {
    if (!authenticated) return;
    setLoading(true); setError('');
    try { setMarkets(await request<MarketSnapshot>('/admin/markets')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load markets'); }
    finally { setLoading(false); }
  }

  async function loadMarketing(): Promise<void> {
    if (!authenticated) return;
    setLoading(true); setError('');
    try {
      const snapshot = await request<MarketingSnapshot>('/admin/marketing');
      setMarketing(snapshot);
      setCampaignSegmentId((current) => current || snapshot.segments[0]?.id || '');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load marketing'); }
    finally { setLoading(false); }
  }

  async function loadIntegrations(): Promise<void> {
    if (!authenticated) return;
    setLoading(true); setError('');
    try { setIntegrations(await request<IntegrationStatus[]>('/admin/integrations')); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load integrations'); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    void fetch('/api/admin/proxy/admin/session', { cache: 'no-store' })
      .then((response) => setAuthenticated(response.ok))
      .catch(() => setAuthenticated(false));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void fetch('/api/admin/proxy/admin/session', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { data?: { actor?: { permissions?: string[] } } } | null) => setPermissions(payload?.data?.actor?.permissions ?? []))
      .catch(() => setPermissions([]));
  }, [authenticated]);

  useEffect(() => {
    void loadProducts();
  // loadProducts reads the active session state.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  useEffect(() => {
    if (section === 'orders') void loadOrders();
    if (section === 'inventory') void loadInventory();
    if (section === 'staff') void loadIdentity();
    if (section === 'customers') void loadCustomers();
    if (section === 'content') void loadContent();
    if (section === 'audit') void loadAudit();
    if (section === 'markets') void loadMarkets();
    if (section === 'marketing') void loadMarketing();
    if (section === 'settings') void loadIntegrations();
  // Section-specific loaders read the authenticated cookie-backed session.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, authenticated]);

  async function signIn(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
        cache: 'no-store',
      });
      const payload = (await response.json()) as {
        data?: { user?: { id: string; email: string; name: string } };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data) {
        throw new Error(payload.error?.message ?? 'Unable to sign in');
      }
      setAuthenticated(true);
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const amountMinor = minorUnits(price);
    if (amountMinor === null || amountMinor < 0) {
      setError('Enter a valid price with up to two decimal places.');
      return;
    }
    const pkAmountMinor = pkPrice.trim() ? minorUnits(pkPrice.replaceAll(',', '')) : null;
    if (pkPrice.trim() && (pkAmountMinor === null || pkAmountMinor <= 0)) {
      setError('Enter a valid Pakistan price, or leave it empty to convert from AED.');
      return;
    }
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      await request<Product>('/products', 'POST', {
        title,
        slug,
        description,
        status: 'ACTIVE',
        productType,
        vendor: 'giftsnmoments',
        tags: [],
        storeIds: storeIdsText.split(',').map((id) => id.trim()).filter(Boolean),
        personalizationFields: [],
        variants: [
          {
            sku,
            title: 'Default',
            price: { amountMinor, currency: 'AED' },
            marketPrices: pkAmountMinor ? [{ marketCode: 'PK', amountMinor: pkAmountMinor, currency: 'PKR' }] : [],
            optionValues: {},
            inventoryTracked: false,
          },
        ],
        media: mediaUrl.trim()
          ? [{ sourceUrl: mediaUrl.trim(), alt: title, position: 0 }]
          : [],
      });
      setTitle('');
      setSlug('');
      setDescription('');
      setProductType('');
      setSku('');
      setPrice('');
      setPkPrice('');
      setMediaUrl('');
      setStoreIdsText('');
      setSuccess('Product created and published.');
      await loadProducts();
      setSection('products');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create product');
    } finally {
      setLoading(false);
    }
  }

  async function bulkSetStatus(status: Product['status']): Promise<void> {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => request<Product>(`/products/${encodeURIComponent(id)}`, 'PATCH', { status })),
      );
      await loadProducts();
      const failed = results.filter((result) => result.status === 'rejected').length;
      if (failed > 0) {
        setError(`${results.length - failed} updated; ${failed} product update${failed === 1 ? '' : 's'} failed.`);
        return;
      }
      setSelectedIds([]);
      setSuccess(`Updated ${selectedIds.length} product${selectedIds.length === 1 ? '' : 's'}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update selected products');
    } finally {
      setLoading(false);
    }
  }

  async function importProducts(file: File): Promise<void> {
    setLoading(true); setError(''); setSuccess('');
    try {
      const lines = (await file.text()).split(/\r?\n/).filter((line) => line.trim());
      const headers = parseCsvRow(lines.shift() ?? '').map((header) => header.trim().toLowerCase());
      const required = ['title', 'slug', 'status', 'sku', 'price_minor', 'currency'];
      if (!required.every((header) => headers.includes(header))) throw new Error(`CSV must include ${required.join(', ')}`);
      const products = lines.map((line) => {
        const values = parseCsvRow(line);
        const row = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
        const amountMinor = Number(row.price_minor);
        if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new Error(`Invalid minor-unit price for ${row.slug}`);
        const status = row.status as Product['status'];
        if (!['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(status)) throw new Error(`Invalid status for ${row.slug}`);
        return {
          title: row.title, slug: row.slug, description: row.description ?? '', status,
          productType: row.product_type ?? '', vendor: row.vendor || 'giftsnmoments', tags: [], storeIds: [], personalizationFields: [],
          variants: [{ sku: row.sku, title: 'Default', price: { amountMinor, currency: row.currency }, optionValues: {}, inventoryTracked: false }],
          media: row.media_url ? [{ sourceUrl: row.media_url, alt: row.title, position: 0 }] : [],
        };
      });
      let imported = 0; let failed = 0;
      for (let offset = 0; offset < products.length; offset += 500) {
        const result = await request<{ imported: number; failed: number }>('/products/import', 'POST', { products: products.slice(offset, offset + 500) });
        imported += result.imported; failed += result.failed;
      }
      setSuccess(`Imported ${imported} product${imported === 1 ? '' : 's'}${failed ? `; ${failed} failed` : ''}.`);
      await loadProducts();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to import catalog CSV'); }
    finally { setLoading(false); }
  }

  async function uploadProductMedia(file: File): Promise<void> {
    if (!file.type.startsWith('image/')) { setError('Choose an image file.'); return; }
    if (file.size > 20 * 1024 * 1024) { setError('Images must be 20 MB or smaller.'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
      const key = `products/${crypto.randomUUID()}-${safeName || 'image'}`;
      const signed = await request<{ uploadUrl: string; publicUrl: string; expiresAt: string }>('/admin/integrations/media/upload', 'POST', { key });
      const upload = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
      if (!upload.ok) throw new Error('Media storage rejected the upload');
      setMediaUrl(signed.publicUrl);
      setSuccess('Image uploaded and attached to this product form.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to upload image'); }
    finally { setLoading(false); }
  }

  async function transitionOrder(orderId: string, status: string): Promise<void> {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await request<AdminOrder>(`/admin/orders/${encodeURIComponent(orderId)}/transitions`, 'POST', { status });
      setSuccess(`Order moved to ${status.replaceAll('_', ' ').toLowerCase()}.`);
      await loadOrders();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update order');
    } finally {
      setLoading(false);
    }
  }

  async function refundOrder(order: AdminOrder): Promise<void> {
    const remainingMinor = (order.totalMinor ?? 0) - (order.refundedMinor ?? 0);
    const amount = window.prompt(
      `Refund amount in ${order.currency ?? 'order currency'} (maximum ${(remainingMinor / 100).toFixed(2)}):`,
      (remainingMinor / 100).toFixed(2),
    );
    if (amount === null) return;
    const amountMinor = minorUnits(amount);
    if (amountMinor === null || amountMinor <= 0 || amountMinor > remainingMinor) {
      setError('Enter a positive refund amount that does not exceed the remaining paid balance.');
      return;
    }
    const reason = window.prompt('Reason for this refund:');
    if (!reason?.trim() || reason.trim().length < 3) return;
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await request(
        `/admin/orders/${encodeURIComponent(order.id)}/refunds`,
        'POST',
        { amountMinor, reason: reason.trim() },
        { 'idempotency-key': `admin-${order.id}-${crypto.randomUUID()}` },
      );
      setSuccess('Refund submitted to the payment provider. Its final state will update by webhook.');
      await loadOrders();
    } catch (reasonValue) {
      setError(reasonValue instanceof Error ? reasonValue.message : 'Unable to submit refund');
    } finally {
      setLoading(false);
    }
  }

  async function adjustInventory(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const delta = Number(inventoryDelta);
    if (!Number.isSafeInteger(delta) || delta === 0) {
      setError('Inventory adjustment must be a non-zero whole number.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await request<InventoryRecord>('/admin/inventory/adjustments', 'POST', {
        productId: inventoryProductId,
        variantSku: inventorySku,
        locationId: inventoryLocationId,
        delta,
        reason: inventoryReason,
        ...(inventoryNote.trim() ? { note: inventoryNote.trim() } : {}),
      });
      setInventoryDelta('');
      setInventoryNote('');
      setSuccess('Inventory adjustment recorded.');
      await loadInventory();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to adjust inventory');
    } finally {
      setLoading(false);
    }
  }

  async function transferInventory(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const quantity = Number(transferQuantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      setError('Transfer quantity must be a positive whole number.'); return;
    }
    setLoading(true); setError(''); setSuccess('');
    try {
      await request('/admin/inventory/transfers', 'POST', {
        productId: inventoryProductId, variantSku: inventorySku,
        fromLocationId: transferFromLocationId, toLocationId: transferToLocationId, quantity,
        ...(transferNote.trim() ? { note: transferNote.trim() } : {}),
      });
      setTransferQuantity(''); setTransferNote(''); setSuccess('Inventory transferred atomically.'); await loadInventory();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to transfer inventory'); }
    finally { setLoading(false); }
  }

  async function createRole(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      await request('/admin/roles', 'POST', { name: roleName, permissions: rolePermissions });
      setRoleName('');
      setRolePermissions(['catalog.view']);
      setSuccess('Custom role created.');
      await loadIdentity();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create role');
    } finally {
      setLoading(false);
    }
  }

  async function inviteStaff(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const result = await request<{ delivery: 'SENT' | 'NOT_CONFIGURED' }>('/admin/staff/invitations', 'POST', {
        email: staffEmail,
        name: staffName,
        roleId: staffRoleId,
        scope: {
          all: staffAllScope,
          countryIds: [],
          cityIds: [],
          storeIds: staffStoreIds.split(',').map((value) => value.trim()).filter(Boolean),
          locationIds: staffLocationIds.split(',').map((value) => value.trim()).filter(Boolean),
        },
      });
      setStaffEmail('');
      setStaffName('');
      setSuccess(result.delivery === 'SENT'
        ? 'Staff invitation sent.'
        : 'Invitation created, but email delivery is not configured yet.');
      await loadIdentity();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to invite staff');
    } finally {
      setLoading(false);
    }
  }

  async function setStaffStatus(member: AdminStaff, status: 'ACTIVE' | 'DISABLED'): Promise<void> {
    setLoading(true);
    setError('');
    try {
      await request(`/admin/staff/${encodeURIComponent(member.membershipId)}`, 'PATCH', { status });
      setSuccess(status === 'DISABLED' ? 'Staff access disabled.' : 'Staff access restored.');
      await loadIdentity();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update staff access');
    } finally {
      setLoading(false);
    }
  }

  async function setCustomerStatus(customer: AdminCustomer, status: 'ACTIVE' | 'DISABLED'): Promise<void> {
    setLoading(true);
    setError('');
    try {
      await request(`/admin/customers/${encodeURIComponent(customer.id)}`, 'PATCH', { status });
      setSuccess(status === 'DISABLED' ? 'Customer account disabled.' : 'Customer account restored.');
      await loadCustomers();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update customer');
    } finally {
      setLoading(false);
    }
  }

  async function createPage(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    try {
      await request('/admin/content/pages', 'POST', {
        title: pageTitle, slug: pageSlug, locale: pageLocale, body: pageBody, status: 'DRAFT',
        ...(pageSeoTitle.trim() ? { seoTitle: pageSeoTitle.trim() } : {}),
        ...(pageSeoDescription.trim() ? { seoDescription: pageSeoDescription.trim() } : {}),
      });
      setPageTitle(''); setPageSlug(''); setPageBody(''); setPageSeoTitle(''); setPageSeoDescription('');
      setSuccess('Content page saved as draft.'); await loadContent();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create page'); }
    finally { setLoading(false); }
  }

  async function setPageStatus(page: ContentPage, status: ContentPage['status']): Promise<void> {
    setLoading(true); setError('');
    try { await request(`/admin/content/pages/${encodeURIComponent(page.id)}`, 'PATCH', { status }); setSuccess(`Page set to ${status.toLowerCase()}.`); await loadContent(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to update page'); }
    finally { setLoading(false); }
  }

  async function createRedirect(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    try { await request('/admin/content/redirects', 'POST', { fromPath: redirectFrom, toPath: redirectTo, statusCode: 301, active: true }); setRedirectFrom(''); setRedirectTo(''); setSuccess('Redirect created.'); await loadContent(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create redirect'); }
    finally { setLoading(false); }
  }

  async function createGeography(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    try {
      await request('/admin/markets/geographies', 'POST', {
        kind: geoKind, ...(geoParentId.trim() ? { parentId: geoParentId.trim() } : {}),
        code: geoCode, name: geoName, locale: geoLocale, currency: geoCurrency,
        timezoneOffsetMinutes: geoCurrency === 'PKR' ? 300 : 240,
      });
      setGeoCode(''); setGeoName(''); setSuccess('Geography record created.'); await loadMarkets();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create geography'); }
    finally { setLoading(false); }
  }

  async function createStore(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    try {
      await request('/admin/markets/stores', 'POST', {
        countryId: storeCountryId, cityId: storeCityId, name: storeName, slug: storeSlug,
        timezone: storeTimezone, currency: storeCurrency,
      });
      setStoreName(''); setStoreSlug(''); setSuccess('Store created.'); await loadMarkets();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create store'); }
    finally { setLoading(false); }
  }

  async function createLocation(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    try {
      await request('/admin/markets/locations', 'POST', {
        storeId: locationStoreId, countryId: locationCountryId, cityId: locationCityId,
        name: locationName, code: locationCode, fulfilsOnlineOrders: true,
      });
      setLocationName(''); setLocationCode(''); setSuccess('Fulfillment location created.'); await loadMarkets();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create fulfillment location'); }
    finally { setLoading(false); }
  }

  async function connectSearchConsole(): Promise<void> {
    setLoading(true); setError(''); setSuccess('');
    try {
      const result = await request<{ authorizationUrl: string }>('/admin/integrations/search-console/authorize', 'POST');
      window.location.assign(result.authorizationUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to begin Search Console authorization');
      setLoading(false);
    }
  }

  async function createDeliveryPolicy(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const baseChargeMinor = minorUnits(deliveryCharge);
    if (baseChargeMinor === null) { setError('Enter a valid delivery charge.'); return; }
    setLoading(true); setError('');
    try {
      await request('/admin/markets/delivery-policies', 'POST', {
        name: deliveryName, countryCode: deliveryCountry, currency: deliveryCurrency,
        timezoneOffsetMinutes: deliveryCountry === 'PK' ? 300 : 240,
        zones: [{ name: 'Primary zone', cityCodes: deliveryCities.split(',').map((value) => value.trim()).filter(Boolean), baseChargeMinor, sameDaySurchargeMinor: 0, cutoffLocalHour: 14 }],
      });
      setSuccess('Delivery policy created.'); await loadMarkets();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create delivery policy'); }
    finally { setLoading(false); }
  }

  async function saveTaxRule(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const percentage = Number(taxRate);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) { setError('Tax rate must be between 0 and 100.'); return; }
    setLoading(true); setError('');
    try { await request('/admin/markets/tax-rules', 'PUT', { countryCode: taxCountry, rateBasisPoints: Math.round(percentage * 100), active: true }); setSuccess('Tax rule saved.'); await loadMarkets(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save tax rule'); }
    finally { setLoading(false); }
  }

  async function createPromotion(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const amount = promotionKind === 'PERCENTAGE' ? Math.round(Number(promotionValue) * 100) : minorUnits(promotionValue);
    if (amount === null || !Number.isSafeInteger(amount) || amount < 0) { setError('Enter a valid promotion value.'); return; }
    setLoading(true); setError('');
    try {
      await request('/admin/marketing/promotions', 'POST', {
        title: promotionTitle, ...(promotionCode.trim() ? { code: promotionCode.trim() } : {}),
        kind: promotionKind, value: amount, ...(promotionKind === 'FIXED' ? { currency: 'AED' } : {}), active: true,
      });
      setPromotionTitle(''); setPromotionCode(''); setSuccess('Promotion created.'); await loadMarketing();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create promotion'); }
    finally { setLoading(false); }
  }

  async function createSegment(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    try { await request('/admin/marketing/segments', 'POST', { name: segmentName, rules: [{ field: segmentField, operator: 'equals', value: segmentValue }] }); setSegmentName(''); setSuccess('Customer segment created.'); await loadMarketing(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create segment'); }
    finally { setLoading(false); }
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    try {
      const scheduledAt = campaignScheduledAt ? new Date(campaignScheduledAt) : null;
      if (scheduledAt && scheduledAt <= new Date()) throw new Error('Choose a future campaign time.');
      await request('/admin/marketing/campaigns', 'POST', {
        name: campaignName, channel: 'EMAIL', segmentId: campaignSegmentId,
        subject: campaignSubject, content: campaignContent,
        ...(scheduledAt ? { scheduledAt: scheduledAt.toISOString() } : {}),
      });
      setCampaignName(''); setCampaignSubject(''); setCampaignContent(''); setCampaignScheduledAt('');
      setSuccess(scheduledAt ? 'Campaign scheduled.' : 'Campaign saved as draft.'); await loadMarketing();
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create campaign'); }
    finally { setLoading(false); }
  }

  async function createGiftCard(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const balanceMinor = minorUnits(giftCardValue);
    if (balanceMinor === null || balanceMinor <= 0) { setError('Enter a positive gift card value.'); return; }
    setLoading(true); setError(''); setSuccess(''); setIssuedGiftCardCode('');
    try {
      const card = await request<{ id: string; code: string }>('/admin/marketing/gift-cards', 'POST', { currency: giftCardCurrency, balanceMinor });
      setIssuedGiftCardCode(card.code); setSuccess('Gift card issued. Copy the code now; it will not be shown again.'); await loadMarketing();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to issue gift card'); }
    finally { setLoading(false); }
  }

  async function createReferral(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    try {
      const referral = await request<{ code: string }>('/admin/marketing/referrals', 'POST', { customerId: referralCustomerId });
      setReferralCustomerId(''); setSuccess(`Referral ${referral.code} created.`); await loadMarketing();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create referral'); }
    finally { setLoading(false); }
  }

  if (authenticated === null) {
    return <section className="admin-login"><p className="admin-empty">Checking your admin session…</p></section>;
  }

  if (!authenticated) {
    return (
      <section className="admin-login">
        <form className="admin-login-card" onSubmit={(event) => void signIn(event)}>
          <p className="eyebrow">GIFTSNMOMENTS COMMERCE</p>
          <h1>Sign in to admin</h1>
          <p>Use your store staff account to manage the catalog and operations.</p>
          <label className="admin-field">
            Email
            <input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <a className="text-button" href="/admin/password/forgot">Forgot password?</a>
          <label className="admin-field">
            Password
            <input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error && <p className="form-message" role="alert">{error}</p>}
          <button className="primary-button full" disabled={loading} type="submit">
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand"><img src="/gnm-logo.png" alt="GNM Logo" width="86" height="42" /><span>Commerce</span></div>
        <p className="admin-store-label">STORE MANAGEMENT</p>
        <nav aria-label="Admin sections">
          {sections.map(([label, id]) => (
            <button
              aria-current={section === id ? 'page' : undefined}
              className={section === id ? 'admin-nav-link active' : 'admin-nav-link'}
              key={id}
              onClick={() => setSection(id)}
              type="button"
            >
              <span>{label}</span>
              {id === 'products' && <span className="admin-nav-count">{products.length}</span>}
            </button>
          ))}
        </nav>
        <button
          className="admin-signout"
          onClick={() => {
            void fetch('/api/admin/logout', { method: 'POST' });
            setAuthenticated(false);
            setProducts([]);
          }}
          type="button"
        >
          Sign out
        </button>
      </aside>

      <main className="admin-content">
        <header className="admin-topbar">
          <span>giftsnmoments <span aria-hidden="true">/</span> Admin</span>
          <span className="admin-account"><span className="admin-avatar">S</span> Store staff</span>
        </header>

        <div className="admin-heading">
          <div>
            <p className="eyebrow">HEAD OFFICE</p>
            <h1>{sections.find(([, id]) => id === section)?.[0] ?? 'Overview'}</h1>
            <p className="admin-subtitle">Manage your giftsnmoments commerce operations.</p>
          </div>
          <button className="secondary-button" disabled={loading} onClick={() => void loadProducts()} type="button">
            Refresh
          </button>
        </div>

        {error && <p className="form-message" role="alert">{error}</p>}
        {success && <p className="admin-success" role="status">{success}</p>}

        {section === 'overview' && (
          <>
            <div className="admin-stats">
              <article><span>Products</span><strong>{products.length}</strong><small>In your permitted catalog scope</small></article>
              <article><span>Published</span><strong>{activeProducts}</strong><small>Visible on the storefront</small></article>
              <article><span>Drafts</span><strong>{products.filter((product) => product.status === 'DRAFT').length}</strong><small>Not yet published</small></article>
            </div>
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Recent products</h2><p>Products available to your staff role and store scope.</p></div><button className="text-button" onClick={() => setSection('products')} type="button">View catalog</button></div>
              <ProductTable products={products.slice(0, 5)} selectedIds={selectedIds} onSelect={setSelectedIds} />
            </section>
          </>
        )}

        {section === 'products' && (
          <div className="admin-two-column">
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div><h2>Catalog</h2><p>Create, publish, and bulk update products.</p></div>
                <div className="admin-order-actions"><label className="table-action">Import CSV<input accept=".csv,text/csv" className="sr-only" disabled={loading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importProducts(file); event.target.value = ''; }} type="file" /></label><button className="secondary-button" onClick={() => downloadProducts(products)} type="button">Export CSV</button></div>
              </div>
              {selectedIds.length > 0 && (
                <div className="bulk-toolbar">
                  <span>{selectedIds.length} selected</span>
                  <button onClick={() => void bulkSetStatus('ACTIVE')} type="button">Publish</button>
                  <button onClick={() => void bulkSetStatus('DRAFT')} type="button">Set draft</button>
                  <button onClick={() => void bulkSetStatus('ARCHIVED')} type="button">Archive</button>
                </div>
              )}
              {loading ? <p className="admin-empty">Loading catalog…</p> : <ProductTable products={products} selectedIds={selectedIds} onSelect={setSelectedIds} />}
            </section>
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Add product</h2><p>New products are published after saving.</p></div></div>
              <form className="admin-product-form" onSubmit={(event) => void createProduct(event)}>
                <label className="admin-field">Title<input required maxLength={240} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
                <label className="admin-field">URL handle<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={slug} onChange={(event) => setSlug(event.target.value)} /></label>
                <label className="admin-field">Product type<input maxLength={120} value={productType} onChange={(event) => setProductType(event.target.value)} /></label>
                <label className="admin-field">Description<textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
                <div className="admin-form-row">
                  <label className="admin-field">SKU<input required value={sku} onChange={(event) => setSku(event.target.value)} /></label>
                  <label className="admin-field">Price (AED)<input inputMode="decimal" required value={price} onChange={(event) => setPrice(event.target.value)} /></label>
                </div>
                {permissions.includes('pricing.manage') ? (
                  <label className="admin-field">Pakistan price (PKR) <span className="admin-field-note">Optional. Empty = converted from AED automatically.</span><input inputMode="decimal" placeholder="Auto" value={pkPrice} onChange={(event) => setPkPrice(event.target.value)} /></label>
                ) : null}
                <label className="admin-field">Media URL <span className="admin-field-note">Paste an approved URL or upload an image below.</span><input type="url" value={mediaUrl} onChange={(event) => setMediaUrl(event.target.value)} /></label>
                <label className="admin-field">Upload image <span className="admin-field-note">Stored in tenant-namespaced R2 media when configured.</span><input accept="image/*" disabled={loading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadProductMedia(file); event.target.value = ''; }} type="file" /></label>
                <label className="admin-field">Store IDs <span className="admin-field-note">Optional for owners; scoped staff must enter only stores they can access.</span><input value={storeIdsText} onChange={(event) => setStoreIdsText(event.target.value)} /></label>
                <button className="primary-button full" disabled={loading} type="submit">Create and publish</button>
              </form>
            </section>
          </div>
        )}

        {section === 'pricing' && (
          <PricingSection
            canManagePricing={permissions.includes('pricing.manage')}
            onError={(message) => { setSuccess(''); setError(message); }}
            onSaved={async (message) => { setError(''); setSuccess(message); await loadProducts(); }}
            products={products as PricedProduct[]}
            request={request}
          />
        )}

        {section === 'orders' && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div><h2>Orders</h2><p>Fulfillment actions are limited to your assigned locations.</p></div>
              <button className="secondary-button" disabled={loading} onClick={() => void loadOrders()} type="button">Refresh orders</button>
            </div>
            {orders.length === 0 ? <p className="admin-empty">No orders in your operational scope.</p> : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Location</th><th>Total</th><th>Action</th></tr></thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td><strong>{order.number}</strong><small>{order.createdAt ? new Date(order.createdAt).toLocaleString('en-AE') : order.id}</small></td>
                        <td>{order.customerName ?? '—'}</td>
                        <td><span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status.replaceAll('_', ' ')}</span></td>
                        <td>{order.fulfillmentLocationId}</td>
                        <td>{order.totalMinor !== undefined && order.currency ? new Intl.NumberFormat('en-AE', { style: 'currency', currency: order.currency }).format(order.totalMinor / 100) : '—'}</td>
                        <td><div className="admin-order-actions">
                          {(nextOrderStatuses[order.status] ?? []).length ? (
                            <select
                              aria-label={`Update ${order.number}`}
                              defaultValue=""
                              disabled={loading}
                              onChange={(event) => {
                                if (event.target.value) void transitionOrder(order.id, event.target.value);
                                event.target.value = '';
                              }}
                            >
                              <option value="">Choose action</option>
                              {(nextOrderStatuses[order.status] ?? []).map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
                            </select>
                          ) : <span>No fulfillment action</span>}
                          {order.paymentProvider && order.paymentProvider !== 'cod' &&
                            (order.totalMinor ?? 0) > (order.refundedMinor ?? 0) &&
                            ['PAID', 'CONFIRMED', 'PREPARING', 'READY_FOR_DISPATCH', 'DISPATCHED', 'DELIVERED', 'PARTIALLY_REFUNDED', 'RETURNED'].includes(order.status) && (
                              <button className="table-action" disabled={loading} onClick={() => void refundOrder(order)} type="button">Refund</button>
                            )}
                        </div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {section === 'inventory' && (
          <div className="admin-two-column">
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Inventory</h2><p>On-hand, reserved, and available stock by fulfillment location.</p></div></div>
              {inventory.length === 0 ? <p className="admin-empty">No inventory levels in your scope.</p> : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead><tr><th>SKU</th><th>Location</th><th>On hand</th><th>Reserved</th><th>Available</th></tr></thead>
                    <tbody>{inventory.map((level) => (
                      <tr key={level.id}>
                        <td><strong>{level.variantSku}</strong><small>{level.productId}</small></td>
                        <td>{level.locationId}</td><td>{level.onHand}</td><td>{level.reserved}</td><td>{level.onHand - level.reserved}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Adjust stock</h2><p>Every adjustment is recorded with the staff actor and reason.</p></div></div>
              <form className="admin-product-form" onSubmit={(event) => void adjustInventory(event)}>
                <label className="admin-field">Product ID<input required value={inventoryProductId} onChange={(event) => setInventoryProductId(event.target.value)} /></label>
                <label className="admin-field">Variant SKU<input required value={inventorySku} onChange={(event) => setInventorySku(event.target.value)} /></label>
                <label className="admin-field">Location ID<input required value={inventoryLocationId} onChange={(event) => setInventoryLocationId(event.target.value)} /></label>
                <div className="admin-form-row">
                  <label className="admin-field">Quantity change<input inputMode="numeric" required value={inventoryDelta} onChange={(event) => setInventoryDelta(event.target.value)} placeholder="10 or -2" /></label>
                  <label className="admin-field">Reason<select value={inventoryReason} onChange={(event) => setInventoryReason(event.target.value)}><option value="RECEIVED">Received</option><option value="CORRECTION">Correction</option><option value="DAMAGE">Damage</option><option value="RETURN">Return</option><option value="TRANSFER">Transfer</option></select></label>
                </div>
                <label className="admin-field">Note<textarea maxLength={500} rows={3} value={inventoryNote} onChange={(event) => setInventoryNote(event.target.value)} /></label>
                <button className="primary-button full" disabled={loading} type="submit">Record adjustment</button>
              </form>
              <div className="admin-panel-heading admin-panel-spaced"><div><h2>Transfer stock</h2><p>Source and destination update together or the transfer is rolled back.</p></div></div>
              <form className="admin-product-form" onSubmit={(event) => void transferInventory(event)}>
                <p className="admin-field-note">Uses the product ID and SKU entered above.</p>
                <div className="admin-form-row"><label className="admin-field">From location<input required value={transferFromLocationId} onChange={(event) => setTransferFromLocationId(event.target.value)} /></label><label className="admin-field">To location<input required value={transferToLocationId} onChange={(event) => setTransferToLocationId(event.target.value)} /></label></div>
                <label className="admin-field">Quantity<input inputMode="numeric" min="1" required value={transferQuantity} onChange={(event) => setTransferQuantity(event.target.value)} /></label>
                <label className="admin-field">Note<textarea maxLength={500} rows={2} value={transferNote} onChange={(event) => setTransferNote(event.target.value)} /></label>
                <button className="secondary-button full" disabled={loading || !inventoryProductId || !inventorySku} type="submit">Transfer inventory</button>
              </form>
            </section>
          </div>
        )}

        {section === 'staff' && (
          <div className="admin-two-column">
            <div>
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Staff</h2><p>Role and geographic scope are enforced on every request.</p></div></div>
                {staff.length === 0 ? <p className="admin-empty">No staff memberships are visible in your scope.</p> : (
                  <div className="admin-table-wrap"><table className="admin-table">
                    <thead><tr><th>Staff member</th><th>Role</th><th>Scope</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>{staff.map((member) => <tr key={member.membershipId}>
                      <td><strong>{member.name}</strong><small>{member.email}</small></td>
                      <td>{member.roleName}</td>
                      <td>{member.scope.all ? 'All locations' : [...member.scope.storeIds, ...member.scope.locationIds].join(', ') || 'Restricted'}</td>
                      <td><span className={`status-pill status-${member.status.toLowerCase()}`}>{member.status}</span></td>
                      <td>{member.status === 'ACTIVE'
                        ? <button className="table-action" disabled={loading} onClick={() => void setStaffStatus(member, 'DISABLED')} type="button">Disable</button>
                        : member.status === 'DISABLED'
                          ? <button className="table-action" disabled={loading} onClick={() => void setStaffStatus(member, 'ACTIVE')} type="button">Restore</button>
                          : 'Awaiting acceptance'}</td>
                    </tr>)}</tbody>
                  </table></div>
                )}
              </section>
              <section className="admin-panel admin-panel-spaced">
                <div className="admin-panel-heading"><div><h2>Roles</h2><p>System roles are protected; custom roles can use any permission you hold.</p></div></div>
                <div className="admin-table-wrap"><table className="admin-table">
                  <thead><tr><th>Role</th><th>Type</th><th>Permissions</th></tr></thead>
                  <tbody>{roles.map((role) => <tr key={role.id}><td><strong>{role.name}</strong></td><td>{role.system ? 'System' : 'Custom'}</td><td>{role.permissions.length}</td></tr>)}</tbody>
                </table></div>
              </section>
            </div>
            <div>
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Invite staff</h2><p>An invite remains inactive until its one-time link is accepted.</p></div></div>
                <form className="admin-product-form" onSubmit={(event) => void inviteStaff(event)}>
                  <label className="admin-field">Name<input required value={staffName} onChange={(event) => setStaffName(event.target.value)} /></label>
                  <label className="admin-field">Email<input required type="email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} /></label>
                  <label className="admin-field">Role<select required value={staffRoleId} onChange={(event) => setStaffRoleId(event.target.value)}><option value="">Choose a role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
                  <label className="admin-check"><input checked={staffAllScope} onChange={(event) => setStaffAllScope(event.target.checked)} type="checkbox" /> All countries, stores, and locations</label>
                  {!staffAllScope && <>
                    <label className="admin-field">Store IDs <span className="admin-field-note">Comma separated</span><input value={staffStoreIds} onChange={(event) => setStaffStoreIds(event.target.value)} /></label>
                    <label className="admin-field">Location IDs <span className="admin-field-note">Comma separated</span><input value={staffLocationIds} onChange={(event) => setStaffLocationIds(event.target.value)} /></label>
                  </>}
                  <button className="primary-button full" disabled={loading || !staffRoleId} type="submit">Create invitation</button>
                </form>
              </section>
              <section className="admin-panel admin-panel-spaced">
                <div className="admin-panel-heading"><div><h2>Create custom role</h2><p>Select the exact capabilities this role needs.</p></div></div>
                <form className="admin-product-form" onSubmit={(event) => void createRole(event)}>
                  <label className="admin-field">Role name<input required value={roleName} onChange={(event) => setRoleName(event.target.value)} /></label>
                  <div className="permission-grid">{permissionOptions.map((permission) => <label key={permission}><input checked={rolePermissions.includes(permission)} onChange={(event) => setRolePermissions(event.target.checked ? [...rolePermissions, permission] : rolePermissions.filter((value) => value !== permission))} type="checkbox" /> {permission}</label>)}</div>
                  <button className="secondary-button full" disabled={loading || rolePermissions.length === 0} type="submit">Create role</button>
                </form>
              </section>
            </div>
          </div>
        )}

        {section === 'customers' && (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div><h2>Customers</h2><p>Customer records are limited to orders inside your assigned operational scope.</p></div>
              <form className="admin-inline-search" onSubmit={(event) => { event.preventDefault(); void loadCustomers(); }}>
                <input aria-label="Search customers" placeholder="Search name, email, or phone" value={customerQuery} onChange={(event) => setCustomerQuery(event.target.value)} />
                <button className="secondary-button" disabled={loading} type="submit">Search</button>
              </form>
            </div>
            {customers.length === 0 ? <p className="admin-empty">No customers found in your scope.</p> : (
              <div className="admin-table-wrap"><table className="admin-table">
                <thead><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Marketing</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{customers.map((customer) => <tr key={customer.id}>
                  <td><strong>{customer.name}</strong><small>{customer.email}</small></td>
                  <td>{customer.phone ?? '—'}</td>
                  <td><strong>{customer.orderCount}</strong><small>{customer.lastOrderAt ? `Last ${new Date(customer.lastOrderAt).toLocaleDateString('en-AE')}` : 'No orders'}</small></td>
                  <td>{customer.marketingConsent ? 'Opted in' : 'Not opted in'}</td>
                  <td><span className={`status-pill status-${customer.status.toLowerCase()}`}>{customer.status}</span></td>
                  <td><button className="table-action" disabled={loading} onClick={() => void setCustomerStatus(customer, customer.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')} type="button">{customer.status === 'ACTIVE' ? 'Disable' : 'Restore'}</button></td>
                </tr>)}</tbody>
              </table></div>
            )}
          </section>
        )}

        {section === 'content' && (
          <div className="admin-two-column">
            <div>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Pages</h2><p>Localized page content and SEO fields are stored in the CMS.</p></div></div>{pages.length === 0 ? <p className="admin-empty">No CMS pages yet.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Page</th><th>Locale</th><th>Status</th><th>Action</th></tr></thead><tbody>{pages.map((page) => <tr key={page.id}><td><strong>{page.title}</strong><small>/{page.slug}</small></td><td>{page.locale}</td><td><span className={`status-pill status-${page.status.toLowerCase()}`}>{page.status}</span></td><td><select aria-label={`Change ${page.title} status`} disabled={loading} value={page.status} onChange={(event) => void setPageStatus(page, event.target.value as ContentPage['status'])}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></td></tr>)}</tbody></table></div>}</section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Redirects</h2><p>Permanent and temporary URL forwarding rules.</p></div></div>{redirects.length === 0 ? <p className="admin-empty">No redirects configured.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>From</th><th>To</th><th>Code</th></tr></thead><tbody>{redirects.map((redirect) => <tr key={redirect.id}><td>{redirect.fromPath}</td><td>{redirect.toPath}</td><td>{redirect.statusCode}</td></tr>)}</tbody></table></div>}<form className="admin-form-row admin-panel-spaced" onSubmit={(event) => void createRedirect(event)}><label className="admin-field">From path<input placeholder="/old-page" required value={redirectFrom} onChange={(event) => setRedirectFrom(event.target.value)} /></label><label className="admin-field">To path<input placeholder="/new-page" required value={redirectTo} onChange={(event) => setRedirectTo(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Add redirect</button></form></section>
            </div>
            <section className="admin-panel"><div className="admin-panel-heading"><div><h2>New page</h2><p>Create a localized CMS page without changing code.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createPage(event)}><label className="admin-field">Title<input required value={pageTitle} onChange={(event) => setPageTitle(event.target.value)} /></label><div className="admin-form-row"><label className="admin-field">Slug<input pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required value={pageSlug} onChange={(event) => setPageSlug(event.target.value)} /></label><label className="admin-field">Locale<input required value={pageLocale} onChange={(event) => setPageLocale(event.target.value)} /></label></div><label className="admin-field">Body HTML<textarea maxLength={1000000} required rows={10} value={pageBody} onChange={(event) => setPageBody(event.target.value)} /></label><label className="admin-field">SEO title<input maxLength={70} value={pageSeoTitle} onChange={(event) => setPageSeoTitle(event.target.value)} /></label><label className="admin-field">SEO description<textarea maxLength={180} rows={3} value={pageSeoDescription} onChange={(event) => setPageSeoDescription(event.target.value)} /></label><button className="primary-button full" disabled={loading} type="submit">Save draft</button></form></section>
          </div>
        )}

        {section === 'audit' && (
          <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Activity log</h2><p>Tenant-scoped administrative changes without sensitive request payloads.</p></div><button className="secondary-button" onClick={() => void loadAudit()} type="button">Refresh</button></div>{auditEvents.length === 0 ? <p className="admin-empty">No activity has been recorded.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Time</th><th>Action</th><th>Resource</th><th>Actor</th></tr></thead><tbody>{auditEvents.map((event) => <tr key={event.id}><td>{event.createdAt ? new Date(event.createdAt).toLocaleString('en-AE') : '—'}</td><td><strong>{event.action}</strong></td><td>{event.resourceType}<small>{event.resourceId}</small></td><td>{event.actorUserId}</td></tr>)}</tbody></table></div>}</section>
        )}

        {section === 'markets' && (
          <div className="admin-two-column">
            <div>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Markets and geography</h2><p>Head office hierarchy used by staff scope, pricing, delivery, and inventory.</p></div></div>{markets.geographies.length === 0 ? <p className="admin-empty">No geography records are visible in your scope.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Kind</th><th>Code</th><th>Locale</th><th>Currency</th></tr></thead><tbody>{markets.geographies.map((geo) => <tr key={geo.id}><td><strong>{geo.name}</strong><small>{geo.id}</small></td><td>{geo.kind}</td><td>{geo.code}</td><td>{geo.locale}</td><td>{geo.currency}</td></tr>)}</tbody></table></div>}</section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Stores and locations</h2><p>{markets.stores.length} stores and {markets.locations.length} fulfillment locations in scope.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Store</th><th>City</th><th>Currency</th><th>Locations</th></tr></thead><tbody>{markets.stores.map((store) => <tr key={store.id}><td><strong>{store.name}</strong><small>/{store.slug}</small></td><td>{store.cityId}</td><td>{store.currency}</td><td>{markets.locations.filter((location) => location.storeId === store.id).length}</td></tr>)}</tbody></table></div></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Delivery and tax</h2><p>All amounts use integer minor units in storage.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Policy</th><th>Country</th><th>Currency</th><th>Zones</th></tr></thead><tbody>{markets.deliveryPolicies.map((policy) => <tr key={policy.id}><td>{policy.name}</td><td>{policy.countryCode}</td><td>{policy.currency}</td><td>{policy.zones.length}</td></tr>)}</tbody></table></div><div className="admin-table-wrap admin-panel-spaced"><table className="admin-table"><thead><tr><th>Country</th><th>Tax rate</th><th>Status</th></tr></thead><tbody>{markets.taxRules.map((rule) => <tr key={rule.id}><td>{rule.countryCode}</td><td>{(rule.rateBasisPoints / 100).toFixed(2)}%</td><td>{rule.active ? 'Active' : 'Inactive'}</td></tr>)}</tbody></table></div></section>
            </div>
            <div>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Add geography</h2><p>Markets contain countries; countries contain cities.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createGeography(event)}><label className="admin-field">Type<select value={geoKind} onChange={(event) => setGeoKind(event.target.value as typeof geoKind)}><option value="MARKET">Market</option><option value="COUNTRY">Country</option><option value="CITY">City</option></select></label><label className="admin-field">Parent ID <span className="admin-field-note">Required for countries and cities</span><input value={geoParentId} onChange={(event) => setGeoParentId(event.target.value)} /></label><div className="admin-form-row"><label className="admin-field">Code<input required value={geoCode} onChange={(event) => setGeoCode(event.target.value.toUpperCase())} /></label><label className="admin-field">Name<input required value={geoName} onChange={(event) => setGeoName(event.target.value)} /></label></div><div className="admin-form-row"><label className="admin-field">Locale<input required value={geoLocale} onChange={(event) => setGeoLocale(event.target.value)} /></label><label className="admin-field">Currency<input maxLength={3} minLength={3} required value={geoCurrency} onChange={(event) => setGeoCurrency(event.target.value.toUpperCase())} /></label></div><button className="primary-button full" disabled={loading} type="submit">Create geography</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Create store</h2><p>Attach a store to existing country and city records.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createStore(event)}><div className="admin-form-row"><label className="admin-field">Country ID<input required value={storeCountryId} onChange={(event) => setStoreCountryId(event.target.value)} /></label><label className="admin-field">City ID<input required value={storeCityId} onChange={(event) => setStoreCityId(event.target.value)} /></label></div><div className="admin-form-row"><label className="admin-field">Name<input required value={storeName} onChange={(event) => setStoreName(event.target.value)} /></label><label className="admin-field">Slug<input pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required value={storeSlug} onChange={(event) => setStoreSlug(event.target.value.toLowerCase())} /></label></div><div className="admin-form-row"><label className="admin-field">Timezone<input required value={storeTimezone} onChange={(event) => setStoreTimezone(event.target.value)} /></label><label className="admin-field">Currency<input maxLength={3} minLength={3} required value={storeCurrency} onChange={(event) => setStoreCurrency(event.target.value.toUpperCase())} /></label></div><button className="secondary-button full" disabled={loading} type="submit">Create store</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Create fulfillment location</h2><p>Locations hold stock and receive scoped orders.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createLocation(event)}><label className="admin-field">Store<select required value={locationStoreId} onChange={(event) => { const value = event.target.value; setLocationStoreId(value); const store = markets.stores.find((item) => item.id === value); if (store) { setLocationCountryId(store.countryId); setLocationCityId(store.cityId); } }}><option value="">Choose store</option>{markets.stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label><div className="admin-form-row"><label className="admin-field">Country ID<input required value={locationCountryId} onChange={(event) => setLocationCountryId(event.target.value)} /></label><label className="admin-field">City ID<input required value={locationCityId} onChange={(event) => setLocationCityId(event.target.value)} /></label></div><div className="admin-form-row"><label className="admin-field">Name<input required value={locationName} onChange={(event) => setLocationName(event.target.value)} /></label><label className="admin-field">Code<input required value={locationCode} onChange={(event) => setLocationCode(event.target.value.toUpperCase())} /></label></div><button className="secondary-button full" disabled={loading || !locationStoreId} type="submit">Create location</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Delivery policy</h2><p>Create a country policy with an initial city zone.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createDeliveryPolicy(event)}><label className="admin-field">Name<input required value={deliveryName} onChange={(event) => setDeliveryName(event.target.value)} /></label><div className="admin-form-row"><label className="admin-field">Country code<input maxLength={2} minLength={2} required value={deliveryCountry} onChange={(event) => setDeliveryCountry(event.target.value.toUpperCase())} /></label><label className="admin-field">Currency<input maxLength={3} minLength={3} required value={deliveryCurrency} onChange={(event) => setDeliveryCurrency(event.target.value.toUpperCase())} /></label></div><label className="admin-field">City codes <span className="admin-field-note">Comma separated</span><input required value={deliveryCities} onChange={(event) => setDeliveryCities(event.target.value)} /></label><label className="admin-field">Base charge<input inputMode="decimal" required value={deliveryCharge} onChange={(event) => setDeliveryCharge(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Create delivery policy</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Tax rule</h2><p>Rates are stored in basis points.</p></div></div><form className="admin-form-row" onSubmit={(event) => void saveTaxRule(event)}><label className="admin-field">Country code<input maxLength={2} minLength={2} required value={taxCountry} onChange={(event) => setTaxCountry(event.target.value.toUpperCase())} /></label><label className="admin-field">Rate %<input inputMode="decimal" required value={taxRate} onChange={(event) => setTaxRate(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Save tax rule</button></form></section>
            </div>
          </div>
        )}

        {section === 'marketing' && (
          <div className="admin-two-column">
            <div>
              <div className="admin-stats"><article><span>Promotions</span><strong>{marketing.promotions.length}</strong><small>Discount and delivery offers</small></article><article><span>Segments</span><strong>{marketing.segments.length}</strong><small>Rule-based audiences</small></article><article><span>Abandoned carts</span><strong>{marketing.abandonedCheckoutCount}</strong><small>Active carts idle over one hour</small></article></div>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Promotions</h2><p>Checkout validates active dates, currency, and integer minor-unit values.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Promotion</th><th>Code</th><th>Type</th><th>Value</th></tr></thead><tbody>{marketing.promotions.map((promotion) => <tr key={promotion.id}><td><strong>{promotion.title}</strong></td><td>{promotion.code ?? 'Automatic'}</td><td>{promotion.kind}</td><td>{promotion.kind === 'PERCENTAGE' ? `${(promotion.value / 100).toFixed(2)}%` : promotion.kind === 'FIXED' ? `${promotion.currency} ${(promotion.value / 100).toFixed(2)}` : 'Delivery'}</td></tr>)}</tbody></table></div></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Campaigns</h2><p>Delivery remains gated until email/SMS provider credentials are connected.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Campaign</th><th>Channel</th><th>Status</th><th>Segment</th></tr></thead><tbody>{marketing.campaigns.map((campaign) => <tr key={campaign.id}><td><strong>{campaign.name}</strong><small>{campaign.subject}</small></td><td>{campaign.channel}</td><td>{campaign.status}</td><td>{marketing.segments.find((segment) => segment.id === campaign.segmentId)?.name ?? campaign.segmentId}</td></tr>)}</tbody></table></div></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Gift cards and referrals</h2><p>{marketing.loyaltyAccountCount} loyalty accounts are currently enrolled.</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Gift card</th><th>Balance</th><th>Status</th></tr></thead><tbody>{marketing.giftCards.map((card) => <tr key={card.id}><td>•••• {card.lastFour}</td><td>{new Intl.NumberFormat('en-AE', { style: 'currency', currency: card.currency }).format(card.balanceMinor / 100)}</td><td>{card.status}</td></tr>)}</tbody></table></div><div className="admin-table-wrap admin-panel-spaced"><table className="admin-table"><thead><tr><th>Referral</th><th>Customer</th><th>Uses</th></tr></thead><tbody>{marketing.referrals.map((referral) => <tr key={referral.id}><td>{referral.code}</td><td>{referral.customerId}</td><td>{referral.uses}</td></tr>)}</tbody></table></div></section>
            </div>
            <div>
              <section className="admin-panel"><div className="admin-panel-heading"><div><h2>Create promotion</h2><p>Percentage values are entered as percent; fixed values as currency.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createPromotion(event)}><label className="admin-field">Title<input required value={promotionTitle} onChange={(event) => setPromotionTitle(event.target.value)} /></label><label className="admin-field">Code<input value={promotionCode} onChange={(event) => setPromotionCode(event.target.value.toUpperCase())} /></label><div className="admin-form-row"><label className="admin-field">Type<select value={promotionKind} onChange={(event) => setPromotionKind(event.target.value as typeof promotionKind)}><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed amount</option><option value="FREE_DELIVERY">Free delivery</option></select></label><label className="admin-field">Value<input inputMode="decimal" required value={promotionValue} onChange={(event) => setPromotionValue(event.target.value)} /></label></div><button className="primary-button full" disabled={loading} type="submit">Create promotion</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Create segment</h2><p>Segments store portable rules for campaign providers.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createSegment(event)}><label className="admin-field">Name<input required value={segmentName} onChange={(event) => setSegmentName(event.target.value)} /></label><div className="admin-form-row"><label className="admin-field">Field<select value={segmentField} onChange={(event) => setSegmentField(event.target.value)}><option value="marketingConsent">Marketing consent</option><option value="country">Country</option><option value="city">City</option><option value="status">Customer status</option><option value="email">Email</option></select></label><label className="admin-field">Equals<input required value={segmentValue} onChange={(event) => setSegmentValue(event.target.value)} /></label></div><button className="secondary-button full" disabled={loading} type="submit">Create segment</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Email campaign</h2><p>Save a draft or schedule delivery through the signed provider connector.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createCampaign(event)}><label className="admin-field">Name<input required value={campaignName} onChange={(event) => setCampaignName(event.target.value)} /></label><label className="admin-field">Segment<select required value={campaignSegmentId} onChange={(event) => setCampaignSegmentId(event.target.value)}><option value="">Choose segment</option>{marketing.segments.map((segment) => <option key={segment.id} value={segment.id}>{segment.name}</option>)}</select></label><label className="admin-field">Subject<input required value={campaignSubject} onChange={(event) => setCampaignSubject(event.target.value)} /></label><label className="admin-field">Content<textarea required rows={6} value={campaignContent} onChange={(event) => setCampaignContent(event.target.value)} /></label><label className="admin-field">Schedule <span className="admin-field-note">Optional; leave empty to save a draft.</span><input type="datetime-local" value={campaignScheduledAt} onChange={(event) => setCampaignScheduledAt(event.target.value)} /></label><button className="secondary-button full" disabled={loading || !campaignSegmentId} type="submit">{campaignScheduledAt ? 'Schedule campaign' : 'Save campaign draft'}</button></form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Issue gift card</h2><p>The full code is returned once and only a hash is stored.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createGiftCard(event)}><div className="admin-form-row"><label className="admin-field">Value<input inputMode="decimal" required value={giftCardValue} onChange={(event) => setGiftCardValue(event.target.value)} /></label><label className="admin-field">Currency<input minLength={3} maxLength={3} required value={giftCardCurrency} onChange={(event) => setGiftCardCurrency(event.target.value.toUpperCase())} /></label></div><button className="secondary-button full" disabled={loading} type="submit">Issue gift card</button>{issuedGiftCardCode && <p className="admin-success"><strong>{issuedGiftCardCode}</strong></p>}</form></section>
              <section className="admin-panel admin-panel-spaced"><div className="admin-panel-heading"><div><h2>Create referral</h2><p>Generate a unique referral code for an active customer.</p></div></div><form className="admin-product-form" onSubmit={(event) => void createReferral(event)}><label className="admin-field">Customer ID<input required value={referralCustomerId} onChange={(event) => setReferralCustomerId(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Create referral code</button></form></section>
            </div>
          </div>
        )}

        {section === 'settings' && (
          <div className="admin-two-column">
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Search and analytics</h2><p>OAuth tokens are encrypted at rest and never returned to this browser.</p></div><button className="secondary-button" onClick={() => void loadIntegrations()} type="button">Refresh</button></div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Integration</th><th>Status</th><th>Updated</th><th>Action</th></tr></thead><tbody><tr><td><strong>Google Search Console</strong><small>Sitemap ownership and search performance</small></td><td><span className={`status-pill status-${(integrations.find((item) => item.provider === 'google-search-console')?.status ?? 'DISABLED').toLowerCase()}`}>{integrations.find((item) => item.provider === 'google-search-console')?.status ?? 'NOT CONNECTED'}</span></td><td>{integrations.find((item) => item.provider === 'google-search-console')?.updatedAt ? new Date(integrations.find((item) => item.provider === 'google-search-console')!.updatedAt!).toLocaleString('en-AE') : '—'}</td><td><button className="table-action" disabled={loading} onClick={() => void connectSearchConsole()} type="button">Connect</button></td></tr></tbody></table></div>
            </section>
            <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Payment and delivery gates</h2><p>Live switches stay disabled until provider credentials and sandbox certification are complete.</p></div></div>
              <ul className="admin-gate-list"><li><strong>Safepay</strong><span>Configured by Railway environment</span></li><li><strong>JazzCash</strong><span>Merchant signing contract required</span></li><li><strong>Easypaisa</strong><span>Merchant signing contract required</span></li><li><strong>Azan Pay</strong><span>Merchant signing contract required</span></li><li><strong>Email/SMS</strong><span>Delivery provider credentials required</span></li></ul>
            </section>
          </div>
        )}

      </main>
    </div>
  );
}

function ProductTable({
  products,
  selectedIds,
  onSelect,
}: {
  products: Product[];
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}) {
  if (products.length === 0) return <p className="admin-empty">No products in this catalog scope yet.</p>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr><th><span className="sr-only">Select</span></th><th>Product</th><th>Status</th><th>SKU</th><th>Price</th></tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td><input aria-label={`Select ${product.title}`} checked={selectedIds.includes(product.id)} onChange={(event) => onSelect(event.target.checked ? [...selectedIds, product.id] : selectedIds.filter((id) => id !== product.id))} type="checkbox" /></td>
              <td><strong>{product.title}</strong><small>/{product.slug}</small></td>
              <td><span className={`status-pill status-${product.status.toLowerCase()}`}>{product.status}</span></td>
              <td>{product.variants[0]?.sku ?? '—'}</td>
              <td>{product.variants[0] ? new Intl.NumberFormat('en-AE', { style: 'currency', currency: product.variants[0].price.currency }).format(product.variants[0].price.amountMinor / 100) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
