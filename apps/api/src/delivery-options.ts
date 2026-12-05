import { z } from 'zod';
import { listDeliveryOptions, type DeliveryDayOption } from '@gnm/commerce';
import { DeliveryPolicy, DeliverySlotBooking, type StoredDeliveryPolicy } from '@gnm/db';
import { AppError, currencyCodeSchema } from '@gnm/shared';

export const deliveryOptionsQuerySchema = z.object({
  country: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  city: z.string().trim().min(2).max(100),
  currency: currencyCodeSchema,
  subtotalMinor: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
  days: z.coerce.number().int().min(1).max(60).default(14),
});

export type DeliveryOptionsQuery = z.infer<typeof deliveryOptionsQuerySchema>;

export interface DeliveryOptionsView {
  currency: string;
  zoneName: string;
  days: DeliveryDayOption[];
}

export interface StorefrontDeliveryService {
  options(orgId: string, input: z.input<typeof deliveryOptionsQuerySchema>, now?: Date): Promise<DeliveryOptionsView>;
}

export function sameCity(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export type DeliveryZone = StoredDeliveryPolicy['zones'][number];

/** The active delivery policy and zone that serve a city, matched case-insensitively. */
export async function findDeliveryZone(
  orgId: string,
  address: { country: string; city: string },
  currency: string,
): Promise<{ policy: StoredDeliveryPolicy; zone: DeliveryZone }> {
  const policy = await DeliveryPolicy.findOne({ orgId, countryCode: address.country, currency, active: true }).lean();
  if (!policy) throw new AppError('DELIVERY_UNAVAILABLE', 409, 'Delivery is unavailable for this country');
  const zone = policy.zones.find((candidate) => candidate.cityCodes.some((city) => sameCity(city, address.city)));
  if (!zone) throw new AppError('DELIVERY_UNAVAILABLE', 409, 'Delivery is unavailable for this city');
  return { policy, zone };
}

export function createMongoDeliveryOptionsService(): StorefrontDeliveryService {
  return {
    async options(orgId, rawInput, now = new Date()) {
      const input = deliveryOptionsQuerySchema.parse(rawInput);
      const { policy, zone } = await findDeliveryZone(orgId, input, input.currency);
      const slots = zone.slots ?? [];
      const cappedSlots = slots.filter((slot) => slot.capacity != null).map((slot) => slot.code);
      const bookings = cappedSlots.length
        ? await DeliverySlotBooking.find({
            orgId,
            policyId: policy._id.toString(),
            zoneName: zone.name,
            slotCode: { $in: cappedSlots },
            booked: { $gt: 0 },
          })
            .select('date slotCode booked')
            .lean()
        : [];
      const days = listDeliveryOptions({
        now,
        timezoneOffsetMinutes: policy.timezoneOffsetMinutes,
        cutoffLocalHour: zone.cutoffLocalHour,
        maxAdvanceDays: policy.maxAdvanceDays ?? 30,
        baseChargeMinor: zone.baseChargeMinor,
        sameDaySurchargeMinor: zone.sameDaySurchargeMinor,
        ...(zone.freeDeliveryAboveMinor != null ? { freeDeliveryAboveMinor: zone.freeDeliveryAboveMinor } : {}),
        subtotalMinor: input.subtotalMinor,
        currency: input.currency,
        slots: slots.map((slot) => ({
          code: slot.code,
          label: slot.label,
          startHour: slot.startHour,
          endHour: slot.endHour,
          surchargeMinor: slot.surchargeMinor,
          ...(slot.capacity != null ? { capacity: slot.capacity } : {}),
        })),
        days: input.days,
        bookedBySlot: Object.fromEntries(bookings.map((row) => [`${row.date}:${row.slotCode}`, row.booked])),
      });
      return { currency: input.currency, zoneName: zone.name, days };
    },
  };
}
