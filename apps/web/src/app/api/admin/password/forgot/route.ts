import { NextResponse } from 'next/server';

import { adminApiUrl } from '../../../../../lib/admin-auth';

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? '';
  const body = contentType.includes('application/json')
    ? await request.text()
    : JSON.stringify({ email: String((await request.formData()).get('email') ?? '') });
  const response = await fetch(adminApiUrl('/admin/auth/password/forgot'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    cache: 'no-store',
  });
  if (contentType.includes('application/json')) {
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }
  return NextResponse.redirect(
    new URL(response.ok ? '/admin?reset=requested' : '/admin/password/forgot?error=delivery', request.url),
    { status: 303 },
  );
}
