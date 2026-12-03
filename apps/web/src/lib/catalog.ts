export interface StorefrontProduct {
  id: string;
  title: string;
  slug: string;
  description?: string;
  productType?: string;
  vendor?: string;
  variants: Array<{
    sku: string;
    title: string;
    price: { amountMinor: number; currency: string };
  }>;
  media?: Array<{ sourceUrl: string; alt: string; position: number }>;
  personalizationFields?: Array<{
    key: string;
    label: string;
    type: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'IMAGE' | 'SELECT';
    required: boolean;
    options: string[];
  }>;
}

const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

async function apiFetch<T>(path: string): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { 'x-storefront-domain': process.env.STOREFRONT_DOMAIN ?? 'localhost' },
    next: { revalidate: 60 },
  });
  if (!response.ok) throw new Error(`Storefront API returned ${response.status}`);
  const payload = (await response.json()) as { data: T };
  return payload.data;
}

export function listProducts(
  limit = 24,
  filters: { query?: string; productType?: string } = {},
): Promise<StorefrontProduct[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (filters.query) params.set('q', filters.query);
  if (filters.productType) params.set('productType', filters.productType);
  return apiFetch(`/storefront/products?${params.toString()}`);
}

export function getProduct(slug: string): Promise<StorefrontProduct> {
  return apiFetch(`/storefront/products/${encodeURIComponent(slug)}`);
}

export function formatMoney(amountMinor: number, currency: string, locale = 'en-AE'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amountMinor / 100);
}
