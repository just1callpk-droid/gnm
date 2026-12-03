import type { MetadataRoute } from 'next';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://giftsnmoments.com').replace(/\/$/, '');
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
  try {
    const response = await fetch(`${apiUrl}/storefront/seo/sitemap`, {
      headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(siteUrl).hostname },
      next: { revalidate: 3600 },
    });
    if (!response.ok) throw new Error('sitemap API unavailable');
    const payload = await response.json() as { data: Array<{ path: string; updatedAt?: string }> };
    return payload.data.map((entry) => ({
      url: `${siteUrl}${entry.path}`,
      ...(entry.updatedAt ? { lastModified: new Date(entry.updatedAt) } : {}),
      changeFrequency: entry.path === '/' ? 'daily' : 'weekly',
      priority: entry.path === '/' ? 1 : 0.7,
    }));
  } catch {
    return [{ url: siteUrl, changeFrequency: 'daily', priority: 1 }];
  }
}
