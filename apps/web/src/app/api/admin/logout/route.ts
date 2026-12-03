import { NextResponse } from 'next/server';

import {
  adminSessionCookieName,
  adminSessionCookieOptions,
} from '../../../../lib/admin-auth';

export async function POST(): Promise<Response> {
  const response = NextResponse.json({ data: { signedOut: true } });
  response.cookies.set(adminSessionCookieName, '', {
    ...adminSessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}
