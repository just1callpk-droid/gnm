import type { StoredOrder } from '@gnm/db';
import type { EmailProvider } from '@gnm/integrations';
import type { PasswordResetNotifier } from './auth.js';
import type { StaffInvitationNotifier } from './admin-identity.js';
import type { EmailVerificationNotifier } from './customer-auth.js';

export interface OrderEmail {
  orgId: string;
  number: string;
  email: string;
  name: string;
  currency: string;
  totalMinor: number;
  lines: ReadonlyArray<{ title: string; quantity: number; totalMinor: number }>;
  delivery?: { date: string; slotLabel?: string };
}

export interface OrderNotifier {
  orderConfirmed(order: OrderEmail): Promise<void>;
}

export interface EmailNotifiers {
  adminPasswordReset: PasswordResetNotifier;
  customerPasswordReset: PasswordResetNotifier;
  staffInvitation: StaffInvitationNotifier;
  customerEmailVerification: EmailVerificationNotifier;
  orders: OrderNotifier;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Display-only formatting at the email edge; amounts stay integer minor units everywhere else. */
export function formatMinor(amountMinor: number, currency: string): string {
  return new Intl.NumberFormat('en-AE', { style: 'currency', currency }).format(amountMinor / 100);
}

function layout(storeName: string, heading: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f6f6;font-family:Arial,sans-serif;color:#222">`
    + `<div style="max-width:560px;margin:0 auto;background:#fff;padding:32px">`
    + `<p style="font-weight:bold;font-size:18px;margin:0 0 24px">${escapeHtml(storeName)}</p>`
    + `<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(heading)}</h1>${bodyHtml}</div></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#222;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px">${escapeHtml(label)}</a></p>`;
}

/** Notifications never fail the request that triggered them; delivery errors are reported by name only. */
async function deliver(send: () => Promise<unknown>, onError: (errorName: string) => void): Promise<void> {
  try {
    await send();
  } catch (error) {
    onError(error instanceof Error ? error.name : 'UnknownError');
  }
}

export function createEmailNotifiers(
  provider: EmailProvider,
  options: { webUrl: string; storeName: string; onError?: (kind: string, errorName: string) => void },
): EmailNotifiers {
  const webUrl = options.webUrl.replace(/\/$/, '');
  const report = (kind: string) => (errorName: string) => options.onError?.(kind, errorName);

  function passwordReset(path: string, kind: string): PasswordResetNotifier {
    return {
      async send({ email, name, token, expiresAt }) {
        const link = `${webUrl}${path}${encodeURIComponent(token)}`;
        const minutes = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 60_000));
        await deliver(
          () => provider.send({
            to: email,
            subject: `Reset your ${options.storeName} password`,
            text: `Hello ${name},\n\nUse this link to choose a new password. It expires in ${minutes} minutes and works once:\n${link}\n\nIf you did not ask for this, ignore this email.`,
            html: layout(
              options.storeName,
              'Reset your password',
              `<p>Hello ${escapeHtml(name)},</p><p>Use the button below to choose a new password. The link expires in ${minutes} minutes and works once.</p>${button(link, 'Choose a new password')}<p style="color:#666">If you did not ask for this, ignore this email.</p>`,
            ),
            idempotencyKey: `${kind}:${token.slice(0, 16)}`,
          }),
          report(kind),
        );
      },
    };
  }

  return {
    adminPasswordReset: passwordReset('/admin/password/reset?token=', 'admin-password-reset'),
    customerPasswordReset: passwordReset('/account?reset=', 'customer-password-reset'),

    customerEmailVerification: {
      async send({ email, name, code, expiresAt }) {
        const minutes = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / 60_000));
        try {
          const result = await provider.send({
            to: email,
            subject: `${code} is your ${options.storeName} verification code`,
            text: `Hello ${name},\n\nYour verification code is ${code}. It expires in ${minutes} minutes.\n\nIf you did not create an account, ignore this email.`,
            html: layout(
              options.storeName,
              'Verify your email',
              `<p>Hello ${escapeHtml(name)},</p><p>Enter this code to finish creating your account. It expires in ${minutes} minutes.</p>`
                + `<p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:24px 0">${escapeHtml(code)}</p>`
                + `<p style="color:#666">If you did not create an account, ignore this email.</p>`,
            ),
            // A fresh code per send: a retry of the same send is deduplicated, a resend is not.
            idempotencyKey: `email-verification:${email}:${expiresAt.getTime()}`,
          });
          return result.status === 'SENT' ? 'SENT' : 'NOT_CONFIGURED';
        } catch (error) {
          report('email-verification')(error instanceof Error ? error.name : 'UnknownError');
          return 'NOT_CONFIGURED';
        }
      },
    },

    staffInvitation: {
      async send({ email, name, token, expiresAt }) {
        const link = `${webUrl}/admin/invite?token=${encodeURIComponent(token)}`;
        const expires = expiresAt.toISOString().slice(0, 10);
        try {
          const result = await provider.send({
            to: email,
            subject: `You're invited to the ${options.storeName} admin`,
            text: `Hello ${name},\n\nYou have been invited to the ${options.storeName} admin. Accept before ${expires}:\n${link}`,
            html: layout(
              options.storeName,
              'You have been invited',
              `<p>Hello ${escapeHtml(name)},</p><p>You have been invited to the ${escapeHtml(options.storeName)} admin. The invitation expires on ${expires}.</p>${button(link, 'Accept invitation')}`,
            ),
            idempotencyKey: `staff-invitation:${token.slice(0, 16)}`,
          });
          return result.status === 'SENT' ? 'SENT' : 'NOT_CONFIGURED';
        } catch (error) {
          report('staff-invitation')(error instanceof Error ? error.name : 'UnknownError');
          return 'NOT_CONFIGURED';
        }
      },
    },

    orders: {
      async orderConfirmed(order) {
        const link = `${webUrl}/order-confirmed?number=${encodeURIComponent(order.number)}`;
        const rows = order.lines
          .map((line) => `<tr><td style="padding:6px 0">${escapeHtml(line.title)} × ${line.quantity}</td><td style="padding:6px 0;text-align:right">${formatMinor(line.totalMinor, order.currency)}</td></tr>`)
          .join('');
        const deliveryText = order.delivery
          ? `Delivery: ${order.delivery.date}${order.delivery.slotLabel ? `, ${order.delivery.slotLabel}` : ''}`
          : '';
        await deliver(
          () => provider.send({
            to: order.email,
            subject: `Order ${order.number} confirmed`,
            text: [
              `Hello ${order.name},`,
              '',
              `Thank you for your order ${order.number}.`,
              ...order.lines.map((line) => `- ${line.title} x ${line.quantity}: ${formatMinor(line.totalMinor, order.currency)}`),
              `Total: ${formatMinor(order.totalMinor, order.currency)}`,
              deliveryText,
              '',
              link,
            ].filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n'),
            html: layout(
              options.storeName,
              `Order ${order.number} confirmed`,
              `<p>Hello ${escapeHtml(order.name)}, thank you for your order.</p>`
                + `<table style="width:100%;border-collapse:collapse">${rows}<tr><td style="padding:12px 0;font-weight:bold;border-top:1px solid #ddd">Total</td><td style="padding:12px 0;text-align:right;font-weight:bold;border-top:1px solid #ddd">${formatMinor(order.totalMinor, order.currency)}</td></tr></table>`
                + (deliveryText ? `<p>${escapeHtml(deliveryText)}</p>` : '')
                + button(link, 'View order'),
            ),
            idempotencyKey: `order-confirmed:${order.orgId}:${order.number}`,
          }),
          report('order-confirmed'),
        );
      },
    },
  };
}

/** Builds the confirmation email payload from a stored order. */
export function orderEmail(order: StoredOrder, slotLabel?: string): OrderEmail {
  return {
    orgId: order.orgId,
    number: order.number,
    email: order.customer.email,
    name: order.customer.name,
    currency: order.currency,
    totalMinor: order.totals.totalMinor,
    lines: order.lines.map((line) => ({ title: line.title, quantity: line.quantity, totalMinor: line.totalMinor })),
    ...(order.delivery ? { delivery: { date: order.delivery.date, ...(slotLabel ? { slotLabel } : {}) } } : {}),
  };
}

/** Order confirmation is off until an email provider is configured. */
export const disabledOrderNotifier: OrderNotifier = {
  async orderConfirmed() {},
};
