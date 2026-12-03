import { NextResponse } from 'next/server';
import { customerSessionCookieName, customerSessionCookieOptions } from '../../../../lib/admin-auth';

export async function POST(): Promise<Response> {
  const response = NextResponse.json({ data: { signedOut: true } });
  response.cookies.set(customerSessionCookieName, '', { ...customerSessionCookieOptions(), maxAge: 0 });
  return response;
}
