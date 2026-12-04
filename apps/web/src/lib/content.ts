import 'server-only';

const apiUrl = (process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
const headers = { 'x-storefront-domain': process.env.STOREFRONT_DOMAIN ?? 'localhost' };

async function optional<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${apiUrl}${path}`, { headers, next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    return ((await response.json()) as { data: T | null }).data;
  } catch {
    return null;
  }
}

export function findRedirect(path: string) {
  return optional<{ toPath: string; statusCode: 301 | 302 }>(`/storefront/seo/redirect?path=${encodeURIComponent(path)}`);
}

export function findContentPage(slug: string) {
  return optional<{ title: string; body: string; seoTitle?: string; seoDescription?: string }>(
    `/storefront/pages/${encodeURIComponent(slug)}?locale=en-AE`,
  );
}

export interface ContentListing {
  pages: Array<{ slug: string; title: string; excerpt: string; updatedAt?: string }>;
  total: number;
}

/** Published pages under a section such as `blog` (slugs `blog--...`), newest first. */
export function listContentPages(prefix: string, page: number, pageSize: number) {
  const params = new URLSearchParams({ prefix, limit: String(pageSize), offset: String((page - 1) * pageSize) });
  return optional<ContentListing>(`/storefront/pages?${params.toString()}`);
}

/** Content slugs follow the product convention: /blog/some-post -> blog--some-post. */
export function contentSlugFromPath(path: string): string {
  return path.replace(/^\/+/, '').split('/').join('--');
}

/** Removes active content from CMS HTML before rendering it. */
export function sanitizeCmsHtml(value: string): string {
  return value
    .replace(/<(script|style|iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form)\b[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|data|vbscript):[^"']*\2/gi, '$1="#"');
}
