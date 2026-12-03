import { adminApiUrl } from '../../../../../lib/admin-auth';

export async function POST(request: Request): Promise<Response> {
  const response = await fetch(adminApiUrl('/storefront/account/password/forgot'), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(request.url).hostname,
    },
    body: await request.arrayBuffer(),
    cache: 'no-store',
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
  });
}
