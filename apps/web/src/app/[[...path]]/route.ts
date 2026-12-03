import { readReferenceDocument, rewriteReferenceHtml } from '../../lib/reference-storefront';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ path?: string[] }>;
}

function apiUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
  return `${base}${path}`;
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function sanitizedCmsBody(value: string): string {
  return value
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

async function storefrontFetch(path: string, host: string): Promise<Response | null> {
  try {
    return await fetch(apiUrl(path), {
      headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? host },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    return null;
  }
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const params = await context.params;
  const pathname = `/${params.path?.join('/') ?? ''}`;
  const url = new URL(request.url);
  const redirectResponse = await storefrontFetch(
    `/storefront/seo/redirect?path=${encodeURIComponent(pathname)}`,
    url.hostname,
  );
  if (redirectResponse?.ok) {
    const payload = await redirectResponse.json() as { data: { toPath: string; statusCode: 301 | 302 } | null };
    if (payload.data) return Response.redirect(new URL(payload.data.toPath, url), payload.data.statusCode);
  }
  const userAgent = url.searchParams.get('__capture') === 'mobile'
    ? 'Mobile visual verification'
    : request.headers.get('user-agent') ?? '';
  const file = await readReferenceDocument(pathname, userAgent);
  if (!file || !file.filePath.endsWith('.html')) {
    const pathParts = params.path ?? [];
    const isArabic = pathParts[0] === 'ar';
    const slug = pathParts.at(-1);
    if (slug) {
      const productResponse = await storefrontFetch(
        `/storefront/products/${encodeURIComponent(slug)}`,
        url.hostname,
      );
      if (productResponse?.ok) {
        const payload = await productResponse.json() as { data: {
          id: string; title: string; description?: string; vendor?: string;
          variants: Array<{ sku: string; title: string; price: { amountMinor: number; currency: string } }>;
          media?: Array<{ sourceUrl: string; alt?: string }>;
        } };
        const product = payload.data;
        const variant = product.variants[0];
        if (variant) {
          const image = product.media?.[0];
          const config = JSON.stringify({
            apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
            storefrontDomain: process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? url.hostname,
          }).replaceAll('<', '\\u003c');
          const price = new Intl.NumberFormat(isArabic ? 'ar-AE' : 'en-AE', { style: 'currency', currency: variant.price.currency }).format(variant.price.amountMinor / 100);
          return new Response(`<!doctype html><html lang="${isArabic ? 'ar' : 'en'}" dir="${isArabic ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(product.title)} | giftsnmoments</title><meta name="description" content="${escapeHtml((product.description ?? product.title).slice(0, 180))}"><style>body{margin:0;color:#202820;background:#fff;font:15px/1.5 Arial,sans-serif}header{display:flex;align-items:center;justify-content:space-between;padding:15px max(5vw,20px);border-bottom:1px solid #e5e9e5}header img{width:110px;height:auto}header nav{display:flex;gap:20px}header a{color:#2f3c32;text-decoration:none}.product{display:grid;grid-template-columns:minmax(300px,1fr) minmax(320px,.8fr);gap:48px;max-width:1120px;margin:42px auto;padding:0 24px}.media{display:grid;min-height:520px;place-items:center;border-radius:14px;background:#f6f7f5;overflow:hidden}.media img{width:100%;height:100%;object-fit:contain}.details{padding:22px 0}.details h1{font-size:34px;line-height:1.18}.price{font-size:25px;font-weight:800}.description{color:#657069}.buy{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:30px}.buy button{min-height:50px;border-radius:8px;font-weight:800;cursor:pointer}.secondary{border:1px solid #4d7c0f;color:#4d7c0f;background:#fff}.primary{border:1px solid #4d7c0f;color:#fff;background:#4d7c0f}@media(max-width:720px){.product{grid-template-columns:1fr;gap:20px;margin-top:20px}.media{min-height:360px}.details h1{font-size:27px}}</style></head><body><header><a href="/"><img src="/gnm-logo.png" alt="GNM Logo"></a><nav><a href="/account">Account</a><a href="/cart">Cart</a></nav></header><main class="product"><div class="media">${image?.sourceUrl ? `<img src="${escapeHtml(image.sourceUrl)}" alt="${escapeHtml(image.alt ?? product.title)}">` : ''}</div><section class="details"><p>${escapeHtml(product.vendor ?? 'giftsnmoments')}</p><h1>${escapeHtml(product.title)}</h1><p class="price">${escapeHtml(price)}</p><div class="description">${sanitizedCmsBody(product.description ?? '')}</div><div class="buy"><button class="secondary" type="button">Add to cart</button><button class="primary" type="button">Buy now</button></div></section></main><script>window.__GNM_STORE_CONFIG__=${config};</script><script src="/store-bridge.js" defer></script></body></html>`, {
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' },
          });
        }
      }
      const pageResponse = await storefrontFetch(
        `/storefront/pages/${encodeURIComponent(slug)}?locale=${encodeURIComponent(isArabic ? 'ar-AE' : 'en-AE')}`,
        url.hostname,
      );
      if (pageResponse?.ok) {
        const payload = await pageResponse.json() as { data: { title: string; body: string; seoTitle?: string; seoDescription?: string } };
        const page = payload.data;
        return new Response(`<!doctype html><html lang="${isArabic ? 'ar' : 'en'}" dir="${isArabic ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(page.seoTitle ?? page.title)} | giftsnmoments</title><meta name="description" content="${escapeHtml(page.seoDescription ?? '')}"><style>body{margin:0;color:#1f2a22;font:16px/1.65 Arial,sans-serif}header{display:flex;align-items:center;padding:18px max(5vw,20px);border-bottom:1px solid #e5e9e5}header img{width:110px;height:auto}article{max-width:920px;margin:50px auto;padding:0 24px}h1{font-size:38px;line-height:1.15}</style></head><body><header><a href="/"><img src="/gnm-logo.png" alt="giftsnmoments"></a></header><article><h1>${escapeHtml(page.title)}</h1>${sanitizedCmsBody(page.body)}</article></body></html>`, {
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' },
        });
      }
    }
    return new Response('This route was not captured in the public offline crawl.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const html = rewriteReferenceHtml(file.body.toString('utf8'), {
    apiUrl: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1',
    storefrontDomain: process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? url.hostname,
  });
  return new Response(html, {
    headers: {
      'cache-control': 'no-cache',
      'content-type': 'text/html; charset=utf-8',
      'x-gnm-renderer': 'captured-storefront',
    },
  });
}
