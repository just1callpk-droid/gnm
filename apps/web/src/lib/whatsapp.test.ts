import { describe, expect, it } from 'vitest';
import { whatsappNumber, whatsappOrderText, whatsappOrderUrl } from './whatsapp';

const order = {
  title: 'Red Velvet Cake',
  variantTitle: '2 Kg',
  sku: 'RV-2',
  quantity: 2,
  price: { amountMinor: 449_900, currency: 'PKR' },
  details: [{ label: 'Message on cake', value: ' Happy Birthday Ali ' }, { label: 'Photo', value: '' }],
  city: 'Multan',
  url: 'https://giftsnmoments.com/gift/red-velvet-cake',
};

describe('whatsapp order', () => {
  it('turns a local Pakistani number into international form', () => {
    expect(whatsappNumber('0326-5744095')).toBe('923265744095');
    expect(whatsappNumber('+92 326 5744095')).toBe('923265744095');
    expect(whatsappNumber('0092 326 5744095')).toBe('923265744095');
  });

  it('lists every product detail, skipping empty fields', () => {
    expect(whatsappOrderText(order)).toBe(
      [
        'Hi! I would like to order this gift:',
        '',
        '*Red Velvet Cake*',
        'Option: 2 Kg',
        'Product code: RV-2',
        'Quantity: 2',
        'Price: Rs 4,499 each (Total: Rs 8,998)',
        'Message on cake: Happy Birthday Ali',
        'Delivery city: Multan',
        '',
        'Product link: https://giftsnmoments.com/gift/red-velvet-cake',
      ].join('\n'),
    );
  });

  it('leaves out the default option name and the total for one item', () => {
    const text = whatsappOrderText({ ...order, variantTitle: 'Default', quantity: 1 });
    expect(text).not.toContain('Option:');
    expect(text).toContain('Price: Rs 4,499\n');
  });

  it('builds a wa.me link with the message encoded', () => {
    const url = new URL(whatsappOrderUrl(order, '923265744095'));
    expect(url.origin + url.pathname).toBe('https://wa.me/923265744095');
    expect(url.searchParams.get('text')).toBe(whatsappOrderText(order));
  });
});
