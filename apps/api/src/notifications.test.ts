import { describe, expect, it } from 'vitest';
import { FakeEmailProvider, type EmailProvider } from '@gnm/integrations';
import { createEmailNotifiers, escapeHtml } from './notifications.js';

const options = { webUrl: 'https://shop.example.com/', storeName: 'giftsnmoments' };

describe('email notifiers', () => {
  it('sends customer password resets to the account page with an escaped name', async () => {
    const provider = new FakeEmailProvider();
    const notifiers = createEmailNotifiers(provider, options);
    await notifiers.customerPasswordReset.send({
      email: 'a@example.com',
      name: '<b>Ana</b>',
      token: 'tok/en+1',
      expiresAt: new Date(Date.now() + 30 * 60_000),
    });
    const [message] = provider.sent;
    expect(message?.to).toBe('a@example.com');
    expect(message?.text).toContain('https://shop.example.com/account?reset=tok%2Fen%2B1');
    expect(message?.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    expect(message?.html).not.toContain('<b>Ana</b>');
  });

  it('emails the sign-up code with the name escaped and reports a disabled provider', async () => {
    const provider = new FakeEmailProvider();
    const notifiers = createEmailNotifiers(provider, options);
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await expect(
      notifiers.customerEmailVerification.send({ email: 'a@example.com', name: '<i>Ana</i>', code: '042913', expiresAt }),
    ).resolves.toBe('SENT');
    const [message] = provider.sent;
    expect(message?.subject).toContain('042913');
    expect(message?.text).toContain('042913');
    expect(message?.html).toContain('&lt;i&gt;Ana&lt;/i&gt;');

    const disabled = createEmailNotifiers({ async send() { return { status: 'NOT_CONFIGURED' as const }; } }, options);
    await expect(
      disabled.customerEmailVerification.send({ email: 'a@example.com', name: 'Ana', code: '111111', expiresAt }),
    ).resolves.toBe('NOT_CONFIGURED');
  });

  it('points admin resets and invitations at the admin pages', async () => {
    const provider = new FakeEmailProvider();
    const notifiers = createEmailNotifiers(provider, options);
    const expiresAt = new Date(Date.now() + 60_000);
    await notifiers.adminPasswordReset.send({ email: 's@example.com', name: 'Sam', token: 'abc', expiresAt });
    await expect(
      notifiers.staffInvitation.send({ email: 's@example.com', name: 'Sam', token: 'inv', expiresAt }),
    ).resolves.toBe('SENT');
    expect(provider.sent.map((message) => message.text)).toEqual([
      expect.stringContaining('https://shop.example.com/admin/password/reset?token=abc'),
      expect.stringContaining('https://shop.example.com/admin/invite?token=inv'),
    ]);
  });

  it('sends one idempotent order confirmation with totals', async () => {
    const provider = new FakeEmailProvider();
    const notifiers = createEmailNotifiers(provider, options);
    await notifiers.orders.orderConfirmed({
      orgId: 'org_a',
      number: 'GNM-1',
      email: 'c@example.com',
      name: 'Cy',
      currency: 'AED',
      totalMinor: 23_450,
      lines: [{ title: 'Roses', quantity: 2, totalMinor: 20_000 }],
      delivery: { date: '2026-12-05', slotLabel: '6pm - 10pm' },
    });
    const [message] = provider.sent;
    expect(message?.idempotencyKey).toBe('order-confirmed:org_a:GNM-1');
    expect(message?.text).toContain('Roses x 2');
    expect(message?.text).toContain('234.50');
    expect(message?.text).toContain('2026-12-05, 6pm - 10pm');
  });

  it('never throws when the provider fails, and reports only the error name', async () => {
    const failing: EmailProvider = { async send() { throw new TypeError('boom with c@example.com'); } };
    const errors: Array<[string, string]> = [];
    const notifiers = createEmailNotifiers(failing, { ...options, onError: (kind, name) => errors.push([kind, name]) });
    await expect(
      notifiers.customerPasswordReset.send({ email: 'c@example.com', name: 'C', token: 't', expiresAt: new Date() }),
    ).resolves.toBeUndefined();
    await expect(
      notifiers.staffInvitation.send({ email: 'c@example.com', name: 'C', token: 't', expiresAt: new Date() }),
    ).resolves.toBe('NOT_CONFIGURED');
    expect(errors).toEqual([['customer-password-reset', 'TypeError'], ['staff-invitation', 'TypeError']]);
  });

  it('escapes every HTML-significant character', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
