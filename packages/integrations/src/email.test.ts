import { describe, expect, it } from 'vitest';
import { DisabledEmailProvider, FakeEmailProvider, ResendEmailProvider } from './email.js';

const message = {
  to: 'customer@example.com',
  subject: 'Your order',
  text: 'Thank you',
  html: '<p>Thank you</p>',
  idempotencyKey: 'order-confirmation:abc',
};

describe('email providers', () => {
  it('reports NOT_CONFIGURED without sending when disabled', async () => {
    await expect(new DisabledEmailProvider().send(message)).resolves.toEqual({ status: 'NOT_CONFIGURED' });
  });

  it('records messages in the fake', async () => {
    const fake = new FakeEmailProvider();
    await expect(fake.send(message)).resolves.toEqual({ status: 'SENT', providerMessageId: 'fake_1' });
    expect(fake.sent).toEqual([message]);
  });

  it('posts to Resend with the API key and idempotency key', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 'msg_123' }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = new ResendEmailProvider('re_test_key', 'Store <orders@example.com>', fakeFetch);
    await expect(provider.send(message)).resolves.toEqual({ status: 'SENT', providerMessageId: 'msg_123' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.resend.com/emails');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer re_test_key');
    expect(headers['idempotency-key']).toBe('order-confirmation:abc');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      from: 'Store <orders@example.com>',
      to: ['customer@example.com'],
      subject: 'Your order',
      text: 'Thank you',
      html: '<p>Thank you</p>',
    });
  });

  it('fails with a typed error and no response body on provider errors', async () => {
    const fakeFetch = (async () => new Response('{"message":"secret detail"}', { status: 422 })) as unknown as typeof fetch;
    const provider = new ResendEmailProvider('re_test_key', 'orders@example.com', fakeFetch);
    const error = await provider.send(message).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: 'EMAIL_DELIVERY_FAILED', status: 502 });
    expect(String((error as Error).message)).not.toContain('secret detail');
  });
});
