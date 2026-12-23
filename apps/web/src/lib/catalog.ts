import { FACET_PARAMS, productSlugFromPath, type FacetGroup, type SortOption } from '@gnm/shared';
import type { Locale } from './i18n';
import { formatPrice, type Market } from './market';

export interface StorefrontProduct {
  id: string;
  title: string;
  slug: string;
  description?: string;
  /** Plain text, one tip per line. */
  careInstructions?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  variants: Array<{
    sku: string;
    title: string;
    price: { amountMinor: number; currency: string };
    compareAt?: { amountMinor: number; currency: string };
  }>;
  reviews?: {
    rating: number;
    count: number;
    items: Array<{ author: string; rating: number; text: string; date?: string }>;
  };
  media?: Array<{ sourceUrl: string; alt: string; position: number }>;
  personalizationFields?: Array<{
    key: string;
    label: string;
    type: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'IMAGE' | 'SELECT';
    required: boolean;
    options: string[];
  }>;
}

export interface CollectionPage {
  collection: { slug: string; path: string; title: string; description: string };
  products: StorefrontProduct[];
  /** Products matching the filters. */
  total: number;
  facets?: FacetGroup[];
  sort?: SortOption;
}

/** Listing query parameters the API understands: filters (FACET_PARAMS) and sort. */
export type ListingQuery = Record<string, string | string[] | undefined>;

const LISTING_PARAMS = new Set<string>([...Object.values(FACET_PARAMS), 'sort']);

/** Only the filter and sort parameters of a page's query, in a stable order. */
export function listingParams(query: ListingQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    if (!LISTING_PARAMS.has(key)) continue;
    const value = query[key];
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  return params;
}

const apiUrl = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export class StorefrontNotFound extends Error {}

async function apiFetch<T>(path: string, revalidate = 300): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { 'x-storefront-domain': process.env.STOREFRONT_DOMAIN ?? 'localhost' },
    next: { revalidate },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) throw new StorefrontNotFound(path);
  if (!response.ok) throw new Error(`Storefront API returned ${response.status}`);
  const payload = (await response.json()) as { data: T };
  return payload.data;
}

function withLang(params: URLSearchParams, _locale: Locale): URLSearchParams {
  return params;
}

export function listProducts(
  market: Market,
  limit = 24,
  filters: { query?: string; productType?: string } = {},
  locale: Locale = 'en',
): Promise<StorefrontProduct[]> {
  const params = withLang(new URLSearchParams({ limit: String(limit), market: market.code }), locale);
  if (filters.query) params.set('q', filters.query);
  if (filters.productType) params.set('productType', filters.productType);
  return apiFetch(`/storefront/products?${params.toString()}`, 60);
}

/** Products by capture path ("bahrain/red-roses") or slug, in the given order; unknown ones are skipped. */
export async function productsByPaths(market: Market, paths: string[], locale: Locale = 'en'): Promise<StorefrontProduct[]> {
  const slugs = [...new Set(paths.map(productSlugFromPath).filter(Boolean))].slice(0, 60);
  if (slugs.length === 0) return [];
  return apiFetch(`/storefront/products?${withLang(new URLSearchParams({ market: market.code, slugs: slugs.join(',') }), locale).toString()}`);
}

export function getProduct(market: Market, path: string, locale: Locale = 'en'): Promise<StorefrontProduct> {
  const params = withLang(new URLSearchParams({ market: market.code }), locale);
  return apiFetch(`/storefront/products/${encodeURIComponent(productSlugFromPath(path))}?${params.toString()}`);
}

export function getCollection(
  market: Market,
  path: string,
  page = 1,
  pageSize = 48,
  locale: Locale = 'en',
  query: ListingQuery = {},
): Promise<CollectionPage> {
  const params = new URLSearchParams({
    path,
    market: market.code,
    limit: String(pageSize),
    offset: String((Math.max(page, 1) - 1) * pageSize),
  });
  for (const [key, value] of listingParams(query)) params.append(key, value);
  return apiFetch(`/storefront/collections/by-path?${withLang(params, locale).toString()}`);
}

/** Kept for existing callers (cart/checkout); prefer formatPrice. */
export function formatMoney(amountMinor: number, currency: string): string {
  return formatPrice(amountMinor, currency);
}
