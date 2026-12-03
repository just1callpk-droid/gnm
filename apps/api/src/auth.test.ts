import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './auth.js';

describe('admin password hashing', () => {
  it('stores only a salted scrypt hash and verifies the original password', async () => {
    const encoded = await hashPassword('a-long-development-password');

    expect(encoded).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(encoded).not.toContain('a-long-development-password');
    await expect(verifyPassword('a-long-development-password', encoded)).resolves.toBe(true);
    await expect(verifyPassword('incorrect-password', encoded)).resolves.toBe(false);
  });
});
