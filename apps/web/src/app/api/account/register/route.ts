import { NextResponse } from 'next/server';
import { adminApiUrl } from '../../../../lib/admin-auth';

export async function POST(request: Request): Promise<Response> {
  const response = await fetch(adminApiUrl('/storefront/account/register'), {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? new URL(request.url).hostname },
    body: await request.text(), cache: 'no-store',
  });
  const payload = (await response.json()) as { data?: { email?: string; verificationRequired?: boolean }; error?: unknown };
  // No session yet: the shopper has to enter the code emailed to them first.
  if (!response.ok || !payload.data?.verificationRequired) return NextResponse.json({ error: payload.error }, { status: response.status || 400 });
  return NextResponse.json({ data: { verificationRequired: true, email: payload.data.email } }, { status: 202 });
}
