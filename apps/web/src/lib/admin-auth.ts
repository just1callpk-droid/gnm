export const adminSessionCookieName = 'gnm_admin_session';
export const customerSessionCookieName = 'gnm_customer_session';

export function adminApiUrl(
  pathname: string,
  configuredBase = process.env.API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000/api/v1',
): string {
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('..')) {
    throw new Error('Invalid admin API path');
  }
  const base = new URL(configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`);
  const target = new URL(pathname.slice(1), base);
  if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname)) {
    throw new Error('Invalid admin API path');
  }
  return target.toString();
}

export function adminSessionCookieOptions(production = process.env.NODE_ENV === 'production') {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: production,
    path: '/',
    maxAge: 15 * 60,
  };
}

export function customerSessionCookieOptions(production = process.env.NODE_ENV === 'production') {
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: production,
    path: '/',
    maxAge: 60 * 60,
  };
}
