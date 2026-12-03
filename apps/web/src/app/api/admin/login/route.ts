import { NextResponse } from 'next/server';

import {
  adminApiUrl,
  adminSessionCookieName,
  adminSessionCookieOptions,
} from '../../../../lib/admin-auth';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const response = await fetch(adminApiUrl('/admin/auth/login'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: await request.text(),
    cache: 'no-store',
  });
  const payload = (await response.json()) as {
    data?: { accessToken?: string; expiresIn?: number; user?: unknown };
    error?: unknown;
  };
  if (!response.ok || !payload.data?.accessToken) {
    return NextResponse.json(
      { error: payload.error ?? { message: 'Unable to sign in' } },
      { status: response.status || 401 },
    );
  }

  const result = NextResponse.json({ data: { user: payload.data.user } });
  result.cookies.set(
    adminSessionCookieName,
    payload.data.accessToken,
    adminSessionCookieOptions(),
  );
  return result;
}
