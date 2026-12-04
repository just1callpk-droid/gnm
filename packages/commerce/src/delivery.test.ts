import { describe, expect, it } from 'vitest';
import { scheduleDelivery, type ScheduleDeliveryInput } from './delivery.js';

// 2026-12-04 09:30 in Dubai (UTC+4) is 05:30 UTC.
const morning = new Date('2026-12-04T05:30:00.000Z');
// 2026-12-04 17:15 in Dubai.
const evening = new Date('2026-12-04T13:15:00.000Z');

const base: ScheduleDeliveryInput = {
  now: morning,
  timezoneOffsetMinutes: 240,
  cutoffLocalHour: 16,
  maxAdvanceDays: 30,
  baseChargeMinor: 2000,
  sameDaySurchargeMinor: 1500,
  subtotalMinor: 10_000,
  currency: 'AED',
  slots: [],
};

const slots = [
  { code: 'MORNING', label: '9am - 1pm', startHour: 9, endHour: 13, surchargeMinor: 0 },
  { code: 'EVENING', label: '6pm - 10pm', startHour: 18, endHour: 22, surchargeMinor: 500, capacity: 10 },
];

describe('scheduleDelivery', () => {
  it('defaults to same-day delivery before the cutoff and charges the surcharge', () => {
    expect(scheduleDelivery(base)).toEqual({
      date: '2026-12-04',
      sameDay: true,
      chargeMinor: 3500,
      currency: 'AED',
    });
  });

  it('defaults to the next local day after the cutoff', () => {
    expect(scheduleDelivery({ ...base, now: evening })).toMatchObject({
      date: '2026-12-05',
      sameDay: false,
      chargeMinor: 2000,
    });
  });

  it('rejects a same-day request after the cutoff', () => {
    expect(() => scheduleDelivery({ ...base, now: evening, requestedDate: '2026-12-04' })).toThrow(
      expect.objectContaining({ code: 'DELIVERY_CUTOFF_PASSED' }),
    );
  });

  it('uses the local calendar date, not the UTC one', () => {
    // 2026-12-04 22:30 UTC is already 2026-12-05 02:30 in Dubai.
    const lateUtc = new Date('2026-12-04T22:30:00.000Z');
    expect(scheduleDelivery({ ...base, now: lateUtc }).date).toBe('2026-12-05');
  });

  it('rejects past dates, malformed dates and dates beyond the advance window', () => {
    for (const requestedDate of ['2026-12-03', '2026-13-01', '04-12-2026', '2027-01-04']) {
      expect(() => scheduleDelivery({ ...base, requestedDate })).toThrow(
        expect.objectContaining({ code: 'DELIVERY_DATE_UNAVAILABLE' }),
      );
    }
    expect(scheduleDelivery({ ...base, requestedDate: '2027-01-03' }).date).toBe('2027-01-03');
  });

  it('requires a valid slot when the zone defines slots and adds its surcharge', () => {
    expect(() => scheduleDelivery({ ...base, slots, requestedDate: '2026-12-06' })).toThrow(
      expect.objectContaining({ code: 'DELIVERY_SLOT_REQUIRED' }),
    );
    expect(() => scheduleDelivery({ ...base, slots, requestedDate: '2026-12-06', slotCode: 'NIGHT' })).toThrow(
      expect.objectContaining({ code: 'DELIVERY_SLOT_UNAVAILABLE' }),
    );
    expect(scheduleDelivery({ ...base, slots, requestedDate: '2026-12-06', slotCode: 'EVENING' })).toEqual({
      date: '2026-12-06',
      sameDay: false,
      slot: slots[1],
      chargeMinor: 2500,
      currency: 'AED',
    });
  });

  it('rejects a same-day slot that has already started', () => {
    expect(() => scheduleDelivery({ ...base, slots, slotCode: 'MORNING' })).toThrow(
      expect.objectContaining({ code: 'DELIVERY_SLOT_UNAVAILABLE' }),
    );
    expect(scheduleDelivery({ ...base, slots, slotCode: 'EVENING' }).chargeMinor).toBe(4000);
  });

  it('waives every delivery charge above the free-delivery threshold', () => {
    expect(
      scheduleDelivery({ ...base, slots, slotCode: 'EVENING', freeDeliveryAboveMinor: 10_000 }).chargeMinor,
    ).toBe(0);
  });

  it('ignores a slot code when the zone has no slots', () => {
    expect(scheduleDelivery({ ...base, slotCode: 'EVENING' })).not.toHaveProperty('slot');
  });
});
