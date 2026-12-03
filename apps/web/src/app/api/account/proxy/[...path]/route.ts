import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { adminApiUrl, customerSessionCookieName } from '../../../../../lib/admin-auth';

interface RouteContext { params: Promise<{ path?: string[] }> }
async function proxy(request: Request, context: RouteContext): Promise<Response> {
  const token = (await cookies()).get(customerSessionCookieName)?.value;
  if (!token) return NextResponse.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, { status: 401 });
  const { path = [] } = await context.params;
  const suffix = path.length ? `/${path.join('/')}` : '';
  const contentType = request.headers.get('content-type');
  const response = await fetch(adminApiUrl(`/storefront/account${suffix}`), {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(request.url).hostname,
      ...(contentType ? { 'content-type': contentType } : {}),
    },
    ...(!['GET', 'HEAD'].includes(request.method) ? { body: await request.arrayBuffer() } : {}),
    cache: 'no-store',
  });
  return new Response(await response.arrayBuffer(), { status: response.status, headers: { 'content-type': response.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } });
}
export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
