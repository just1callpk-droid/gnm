import { formatPrice } from './market';

/** The store's WhatsApp number in international form, digits only (0326… → 92326…). */
export function whatsappNumber(raw = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '03265744095'): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0')) return `92${digits.slice(1)}`;
  return digits;
}

export interface WhatsAppOrder {
  title: string;
  variantTitle?: string;
  sku: string;
  quantity: number;
  price: { amountMinor: number; currency: string };
  /** Filled personalisation fields, label → value. */
  details?: Array<{ label: string; value: string }>;
  city?: string;
  url: string;
}

/** The order message, with WhatsApp's *bold* for the product name. */
export function whatsappOrderText(order: WhatsAppOrder): string {
  const each = formatPrice(order.price.amountMinor, order.price.currency);
  const total = formatPrice(order.price.amountMinor * order.quantity, order.price.currency);
  const lines = [
    'Hi! I would like to order this gift:',
    '',
    `*${order.title}*`,
    ...(order.variantTitle && order.variantTitle !== 'Default' ? [`Option: ${order.variantTitle}`] : []),
    `Product code: ${order.sku}`,
    `Quantity: ${order.quantity}`,
    order.quantity > 1 ? `Price: ${each} each (Total: ${total})` : `Price: ${each}`,
    ...(order.details ?? []).filter((detail) => detail.value.trim()).map((detail) => `${detail.label}: ${detail.value.trim()}`),
    ...(order.city ? [`Delivery city: ${order.city}`] : []),
    '',
    `Product link: ${order.url}`,
  ];
  return lines.join('\n');
}

export function whatsappOrderUrl(order: WhatsAppOrder, number = whatsappNumber()): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(whatsappOrderText(order))}`;
}
