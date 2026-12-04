import { AppError } from '@gnm/shared';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Repeated sends with the same key are delivered once by providers that support it. */
  idempotencyKey: string;
}

export type EmailSendResult =
  | { status: 'SENT'; providerMessageId: string }
  | { status: 'NOT_CONFIGURED' };

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** Used until an email provider is configured: nothing leaves the system. */
export class DisabledEmailProvider implements EmailProvider {
  async send(_message: EmailMessage): Promise<EmailSendResult> {
    return { status: 'NOT_CONFIGURED' };
  }
}

export class FakeEmailProvider implements EmailProvider {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.sent.push(message);
    return { status: 'SENT', providerMessageId: `fake_${this.sent.length}` };
  }
}

/** Transactional email through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendEmailProvider implements EmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const response = await this.fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': message.idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!response.ok) {
      // The response body can echo recipient details; never surface it.
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, `Email provider rejected the message (${response.status})`);
    }
    const body = (await response.json()) as { id?: unknown };
    if (typeof body.id !== 'string') {
      throw new AppError('EMAIL_DELIVERY_FAILED', 502, 'Email provider returned an unexpected response');
    }
    return { status: 'SENT', providerMessageId: body.id };
  }
}
