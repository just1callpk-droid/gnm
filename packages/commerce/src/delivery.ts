import { AppError, currencyCodeSchema } from '@gnm/shared';

export interface DeliverySlotRule {
  code: string;
  label: string;
  startHour: number;
  endHour: number;
  surchargeMinor: number;
  capacity?: number;
}

export interface ScheduleDeliveryInput {
  now: Date;
  timezoneOffsetMinutes: number;
  cutoffLocalHour: number;
  maxAdvanceDays: number;
  baseChargeMinor: number;
  sameDaySurchargeMinor: number;
  freeDeliveryAboveMinor?: number;
  subtotalMinor: number;
  currency: string;
  slots: readonly DeliverySlotRule[];
  /** Local date the customer asked for (YYYY-MM-DD); defaults to the earliest available day. */
  requestedDate?: string;
  slotCode?: string;
}

export interface ScheduledDelivery {
  date: string;
  sameDay: boolean;
  slot?: DeliverySlotRule;
  chargeMinor: number;
  currency: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function assertMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError('INVALID_MONEY', 400, `${name} must be a non-negative integer`);
  }
}

/** Days since the epoch for a YYYY-MM-DD string, or null when it is not a real calendar date. */
function epochDay(date: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return time / DAY_MS;
}

function formatEpochDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Picks and prices a delivery date and slot in the delivery zone's local time.
 * Same-day delivery needs the order before the cutoff hour and a slot that has not started.
 */
export function scheduleDelivery(input: ScheduleDeliveryInput): ScheduledDelivery {
  const currency = currencyCodeSchema.parse(input.currency);
  assertMinor(input.baseChargeMinor, 'baseChargeMinor');
  assertMinor(input.sameDaySurchargeMinor, 'sameDaySurchargeMinor');
  assertMinor(input.subtotalMinor, 'subtotalMinor');

  const local = new Date(input.now.getTime() + input.timezoneOffsetMinutes * 60_000);
  const localHour = local.getUTCHours();
  const today = Math.floor(local.getTime() / DAY_MS);
  const sameDayOpen = localHour < input.cutoffLocalHour;

  let day: number;
  if (input.requestedDate === undefined) {
    day = sameDayOpen ? today : today + 1;
  } else {
    const requested = epochDay(input.requestedDate);
    if (requested === null || requested < today || requested > today + Math.max(0, input.maxAdvanceDays)) {
      throw new AppError('DELIVERY_DATE_UNAVAILABLE', 409, 'Delivery is not available on that date');
    }
    day = requested;
  }
  const sameDay = day === today;
  if (sameDay && !sameDayOpen) {
    throw new AppError('DELIVERY_CUTOFF_PASSED', 409, 'Same-day delivery has closed for today');
  }

  let slot: DeliverySlotRule | undefined;
  if (input.slots.length > 0) {
    if (!input.slotCode) throw new AppError('DELIVERY_SLOT_REQUIRED', 400, 'Choose a delivery time slot');
    slot = input.slots.find((candidate) => candidate.code === input.slotCode);
    if (!slot || (sameDay && slot.startHour <= localHour)) {
      throw new AppError('DELIVERY_SLOT_UNAVAILABLE', 409, 'That delivery time slot is not available');
    }
    assertMinor(slot.surchargeMinor, 'surchargeMinor');
  }

  return {
    date: formatEpochDay(day),
    sameDay,
    ...(slot ? { slot } : {}),
    chargeMinor: deliveryCharge(input, sameDay, slot),
    currency,
  };
}

function deliveryCharge(
  input: Pick<ScheduleDeliveryInput, 'freeDeliveryAboveMinor' | 'subtotalMinor' | 'baseChargeMinor' | 'sameDaySurchargeMinor'>,
  sameDay: boolean,
  slot: DeliverySlotRule | undefined,
): number {
  const free =
    input.freeDeliveryAboveMinor !== undefined && input.subtotalMinor >= input.freeDeliveryAboveMinor;
  if (free) return 0;
  return input.baseChargeMinor + (sameDay ? input.sameDaySurchargeMinor : 0) + (slot?.surchargeMinor ?? 0);
}

export interface DeliveryOptionsInput extends Omit<ScheduleDeliveryInput, 'requestedDate' | 'slotCode'> {
  /** How many days to list, from the earliest deliverable day; capped by `maxAdvanceDays`. */
  days: number;
  /** Orders already booked per `${date}:${slotCode}`. */
  bookedBySlot?: Readonly<Record<string, number>>;
}

export interface DeliverySlotOption {
  code: string;
  label: string;
  startHour: number;
  endHour: number;
  chargeMinor: number;
  available: boolean;
  /** Only for slots with a capacity. */
  remaining?: number;
}

export interface DeliveryDayOption {
  date: string;
  sameDay: boolean;
  available: boolean;
  /** Charge for the day when the zone has no slots; with slots, each slot carries its own charge. */
  chargeMinor: number;
  slots: DeliverySlotOption[];
}

/**
 * Lists the dates (and slots) a shopper can choose, with charges and remaining slot capacity, using the
 * same rules as `scheduleDelivery`.
 */
export function listDeliveryOptions(input: DeliveryOptionsInput): DeliveryDayOption[] {
  currencyCodeSchema.parse(input.currency);
  assertMinor(input.baseChargeMinor, 'baseChargeMinor');
  assertMinor(input.sameDaySurchargeMinor, 'sameDaySurchargeMinor');
  assertMinor(input.subtotalMinor, 'subtotalMinor');

  const local = new Date(input.now.getTime() + input.timezoneOffsetMinutes * 60_000);
  const localHour = local.getUTCHours();
  const today = Math.floor(local.getTime() / DAY_MS);
  const first = localHour < input.cutoffLocalHour ? today : today + 1;
  const last = Math.min(first + Math.max(0, input.days) - 1, today + Math.max(0, input.maxAdvanceDays));

  const result: DeliveryDayOption[] = [];
  for (let day = first; day <= last; day += 1) {
    const date = formatEpochDay(day);
    const sameDay = day === today;
    const slots = input.slots.map((slot): DeliverySlotOption => {
      assertMinor(slot.surchargeMinor, 'surchargeMinor');
      const remaining =
        slot.capacity === undefined
          ? undefined
          : Math.max(0, slot.capacity - (input.bookedBySlot?.[`${date}:${slot.code}`] ?? 0));
      const started = sameDay && slot.startHour <= localHour;
      return {
        code: slot.code,
        label: slot.label,
        startHour: slot.startHour,
        endHour: slot.endHour,
        chargeMinor: deliveryCharge(input, sameDay, slot),
        available: !started && remaining !== 0,
        ...(remaining !== undefined ? { remaining } : {}),
      };
    });
    result.push({
      date,
      sameDay,
      available: slots.length === 0 || slots.some((slot) => slot.available),
      chargeMinor: deliveryCharge(input, sameDay, undefined),
      slots,
    });
  }
  return result;
}
