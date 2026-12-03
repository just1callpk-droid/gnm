import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { adminApiUrl, customerSessionCookieName } from '../../../../lib/admin-auth';

async function proxy(request: Request): Promise<Response> {
  const token = (await cookies()).get(customerSessionCookieName)?.value;
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
  const contentType = request.headers.get('content-type');
  const response = await fetch(adminApiUrl('/storefront/account'), {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(request.url).hostname,
      ...(contentType ? { 'content-type': contentType } : {}),
    },
    ...(!['GET', 'HEAD'].includes(request.method) ? { body: await request.arrayBuffer() } : {}),
    cache: 'no-store',
  });
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' },
  });
}

export const GET = proxy;
export const PATCH = proxy;
