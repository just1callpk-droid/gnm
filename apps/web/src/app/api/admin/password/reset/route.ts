import { NextResponse } from 'next/server';

import { adminApiUrl } from '../../../../../lib/admin-auth';

export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? '';
  let serialized: string;
  if (contentType.includes('application/json')) {
    serialized = await request.text();
  } else {
    const form = await request.formData();
    serialized = JSON.stringify({
      token: String(form.get('token') ?? ''),
      password: String(form.get('password') ?? ''),
    });
  }
  const response = await fetch(adminApiUrl('/admin/auth/password/reset'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: serialized,
    cache: 'no-store',
  });
  if (contentType.includes('application/json')) {
    return new Response(await response.arrayBuffer(), {
      status: response.status,
      headers: { 'content-type': response.headers.get('content-type') ?? 'application/json' },
    });
  }
  return NextResponse.redirect(
    new URL(response.ok ? '/admin?reset=complete' : '/admin/password/reset?error=invalid', request.url),
    { status: 303 },
  );
}
