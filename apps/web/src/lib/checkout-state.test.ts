import { describe, expect, it } from 'vitest';
import {
  addressLine,
  checkoutPayload,
  checkoutSteps,
  dayTitle,
  fullPhone,
  groupSlots,
  slotRange,
  type RecipientAddress,
  type SenderDetails,
} from './checkout-state';

const sender: SenderDetails = { firstName: 'Advance', lastName: 'LLC', dialCode: '+92', phone: '3245829349', email: 'alex@example.com', surprise: true };
const address: RecipientAddress = {
  id: 'a1',
  firstName: 'Rana',
  lastName: 'Receiver',
  dialCode: '+971',
  phone: '501112222',
  type: 'OFFICE',
  country: 'AE',
  city: 'Dubai',
  line1: '657',
  building: 'Marina Heights',
  floor: '12',
  directions: '',
};

describe('checkout steps', () => {
  it('marks sender, address and time slot done in order', () => {
    expect(checkoutSteps({})).toEqual({ sender: false, address: false, slot: false, next: 'sender' });
    expect(checkoutSteps({ sender })).toMatchObject({ sender: true, next: 'address' });
    expect(checkoutSteps({ sender, address })).toMatchObject({ address: true, next: 'slot' });
    expect(checkoutSteps({ sender, address, delivery: { date: '2026-12-05', slotCode: 'EVE' } })).toEqual({
      sender: true, address: true, slot: true, next: 'payment',
    });
  });
});

describe('time slots', () => {
  it('formats slot hours like fnp and groups them by part of day', () => {
    expect(slotRange({ startHour: 19, endHour: 23 })).toBe('7 pm – 11 pm');
    expect(slotRange({ startHour: 23, endHour: 24 })).toBe('11 pm – 11:59 pm');
    expect(slotRange({ startHour: 0, endHour: 12 })).toBe('12 am – 12 pm');
    const groups = groupSlots([
      { code: 'A', startHour: 5, endHour: 9 },
      { code: 'B', startHour: 12, endHour: 17 },
      { code: 'C', startHour: 23, endHour: 24 },
      { code: 'D', startHour: 8, endHour: 13 },
    ]);
    expect(groups.map((group) => [group.period, group.slots.map((slot) => slot.code)])).toEqual([
      ['Morning', ['A', 'D']],
      ['Afternoon / Evening', ['B']],
      ['Night', ['C']],
    ]);
  });

  it('names today and tomorrow', () => {
    expect(dayTitle('2026-12-05', '2026-12-05')).toBe('Today');
    expect(dayTitle('2026-12-06', '2026-12-05')).toBe('Tomorrow');
    expect(dayTitle('2026-12-09', '2026-12-05')).toBe('Wed');
  });
});

describe('checkout payload', () => {
  it('sends the sender, recipient, address details and trims empty fields', () => {
    expect(fullPhone('+971', '050 111 2222')).toBe('+971501112222');
    expect(addressLine(address)).toBe('657, Floor 12, Marina Heights, Dubai, UAE');
    expect(
      checkoutPayload({
        sender,
        address,
        delivery: { date: '2026-12-05', slotCode: 'EVE' },
        giftMessage: '  Happy birthday ',
        instructions: '',
        couponCode: 'save10',
        provider: 'cod',
      }),
    ).toEqual({
      customer: { name: 'Advance LLC', email: 'alex@example.com', phone: '+923245829349' },
      recipient: { name: 'Rana Receiver', phone: '+971501112222' },
      surpriseGift: true,
      shippingAddress: {
        country: 'AE', city: 'Dubai', line1: '657', building: 'Marina Heights', floor: '12', addressType: 'OFFICE',
      },
      delivery: { date: '2026-12-05', slotCode: 'EVE' },
      giftMessage: 'Happy birthday',
      promotionCode: 'save10',
      provider: 'cod',
    });
  });
});
