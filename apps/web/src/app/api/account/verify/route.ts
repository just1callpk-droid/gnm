import { NextResponse } from 'next/server';
import { adminApiUrl, customerSessionCookieName, customerSessionCookieOptions } from '../../../../lib/admin-auth';

/** Checks the emailed sign-up code and, when it is right, signs the shopper in. */
export async function POST(request: Request): Promise<Response> {
  const response = await fetch(adminApiUrl('/storefront/account/verify'), {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(request.url).hostname },
    body: await request.text(), cache: 'no-store',
  });
  const payload = (await response.json()) as { data?: { accessToken?: string; customer?: unknown }; error?: unknown };
  if (!response.ok || !payload.data?.accessToken) return NextResponse.json({ error: payload.error }, { status: response.status || 400 });
  const result = NextResponse.json({ data: { customer: payload.data.customer } });
  result.cookies.set(customerSessionCookieName, payload.data.accessToken, customerSessionCookieOptions());
  return result;
}
