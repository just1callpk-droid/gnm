import { describe, expect, it } from 'vitest';
import { defaultDeliveryChoice, deliveryCharge, deliveryDayLabel, slotHours } from './delivery';
import type { DeliveryDayOption } from './cart';

const slot = (code: string, available: boolean, chargeMinor = 2_000) => ({ code, label: code, startHour: 9, endHour: 13, chargeMinor, available });
const days: DeliveryDayOption[] = [
  { date: '2026-12-05', sameDay: true, available: false, chargeMinor: 3_500, slots: [slot('AM', false)] },
  { date: '2026-12-06', sameDay: false, available: true, chargeMinor: 2_000, slots: [slot('AM', false), slot('PM', true, 2_500)] },
];

describe('delivery picker helpers', () => {
  it('labels today and other days with weekday and date', () => {
    expect(deliveryDayLabel(days[0]!)).toEqual({ title: 'Today', subtitle: '5 Dec' });
    expect(deliveryDayLabel(days[1]!)).toEqual({ title: 'Sun', subtitle: '6 Dec' });
  });

  it('defaults to the first available day and its first open slot', () => {
    expect(defaultDeliveryChoice(days)).toEqual({ date: '2026-12-06', slotCode: 'PM' });
    expect(defaultDeliveryChoice([{ ...days[1]!, slots: [] }])).toEqual({ date: '2026-12-06' });
    expect(defaultDeliveryChoice([days[0]!])).toBeNull();
  });

  it('prices the chosen slot, or the day when the zone has no slots', () => {
    expect(deliveryCharge(days, { date: '2026-12-06', slotCode: 'PM' })).toBe(2_500);
    expect(deliveryCharge([{ ...days[1]!, slots: [] }], { date: '2026-12-06' })).toBe(2_000);
    expect(deliveryCharge(days, null)).toBeNull();
  });

  it('formats slot hours on a 12-hour clock', () => {
    expect(slotHours({ startHour: 9, endHour: 13 })).toBe('9am – 1pm');
    expect(slotHours({ startHour: 0, endHour: 24 })).toBe('12am – 12am');
    expect(slotHours({ startHour: 12, endHour: 18 })).toBe('12pm – 6pm');
  });
});
