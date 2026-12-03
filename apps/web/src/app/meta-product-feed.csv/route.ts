import { adminApiUrl } from '../../lib/admin-auth';

type FeedProduct = { id: string; title: string; slug: string; path: string; description: string; availability: string; priceMinor: number; currency: string; imageUrl: string; brand: string };
const csv = (value: string) => `"${value.replaceAll('"', '""')}"`;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const response = await fetch(adminApiUrl('/storefront/feeds/products'), {
    headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? url.hostname },
    next: { revalidate: 3600 },
  });
  if (!response.ok) return new Response('Feed unavailable', { status: 502 });
  const products = ((await response.json()) as { data: FeedProduct[] }).data;
  const rows = [
    ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand'],
    ...products.map((product) => [product.id, product.title, product.description || product.title, product.availability, 'new', `${(product.priceMinor / 100).toFixed(2)} ${product.currency}`, new URL(product.path, url.origin).toString(), product.imageUrl, product.brand]),
  ];
  return new Response(rows.map((row) => row.map(csv).join(',')).join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
