import { adminApiUrl } from '../../lib/admin-auth';

type FeedProduct = { id: string; title: string; slug: string; path: string; description: string; availability: string; priceMinor: number; currency: string; imageUrl: string; brand: string };
const xml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const response = await fetch(adminApiUrl('/storefront/feeds/products'), {
    headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? url.hostname },
    next: { revalidate: 3600 },
  });
  if (!response.ok) return new Response('Feed unavailable', { status: 502 });
  const products = ((await response.json()) as { data: FeedProduct[] }).data;
  const items = products.map((product) => `<item><g:id>${xml(product.id)}</g:id><title>${xml(product.title)}</title><description>${xml(product.description || product.title)}</description><link>${xml(new URL(product.path, url.origin).toString())}</link><g:image_link>${xml(product.imageUrl)}</g:image_link><g:availability>${product.availability}</g:availability><g:price>${(product.priceMinor / 100).toFixed(2)} ${xml(product.currency)}</g:price><g:brand>${xml(product.brand)}</g:brand><g:condition>new</g:condition></item>`).join('');
  const body = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:g="http://base.google.com/ns/1.0" version="2.0"><channel><title>giftsnmoments</title><link>${xml(url.origin)}</link><description>giftsnmoments product feed</description>${items}</channel></rss>`;
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
