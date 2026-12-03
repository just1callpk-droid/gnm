import { describe, expect, it } from 'vitest';

import { adminApiUrl, adminSessionCookieOptions, customerSessionCookieOptions } from './admin-auth';

describe('admin browser session helpers', () => {
  it('builds only API URLs inside the configured admin API base', () => {
    expect(adminApiUrl('/products', 'https://api.example.test/api/v1')).toBe(
      'https://api.example.test/api/v1/products',
    );
    expect(() => adminApiUrl('/../health', 'https://api.example.test/api/v1')).toThrow(
      'Invalid admin API path',
    );
    expect(() => adminApiUrl('https://attacker.example/', 'https://api.example.test/api/v1')).toThrow(
      'Invalid admin API path',
    );
  });

  it('keeps the access token in a strict HTTP-only cookie', () => {
    expect(adminSessionCookieOptions(false)).toMatchObject({
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      path: '/',
      maxAge: 900,
    });
    expect(adminSessionCookieOptions(true).secure).toBe(true);
    expect(customerSessionCookieOptions(false)).toMatchObject({
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
      path: '/',
      maxAge: 3600,
    });
  });
});
