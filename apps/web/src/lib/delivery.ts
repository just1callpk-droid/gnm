import type { DeliveryDayOption } from './cart';

export interface DeliveryChoice {
  date: string;
  slotCode?: string;
}

/** "Today" for same-day delivery, otherwise the short weekday; the subtitle is "6 Dec". Dates are local delivery dates. */
export function deliveryDayLabel(day: Pick<DeliveryDayOption, 'date' | 'sameDay'>): { title: string; subtitle: string } {
  const date = new Date(`${day.date}T00:00:00Z`);
  const subtitle = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
  const title = day.sameDay ? 'Today' : new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(date);
  return { title, subtitle };
}

/** First available day, with its first open slot when the zone uses slots. */
export function defaultDeliveryChoice(days: readonly DeliveryDayOption[]): DeliveryChoice | null {
  const day = days.find((candidate) => candidate.available);
  if (!day) return null;
  if (day.slots.length === 0) return { date: day.date };
  const slot = day.slots.find((candidate) => candidate.available);
  return slot ? { date: day.date, slotCode: slot.code } : null;
}

export function deliveryCharge(days: readonly DeliveryDayOption[], choice: DeliveryChoice | null): number | null {
  if (!choice) return null;
  const day = days.find((candidate) => candidate.date === choice.date);
  if (!day) return null;
  if (day.slots.length === 0) return day.chargeMinor;
  return day.slots.find((slot) => slot.code === choice.slotCode)?.chargeMinor ?? null;
}

function hour(value: number): string {
  const h = value % 24;
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
}

export function slotHours(slot: { startHour: number; endHour: number }): string {
  return `${hour(slot.startHour)} – ${hour(slot.endHour)}`;
}
