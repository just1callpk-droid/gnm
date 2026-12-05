import type { CheckoutAddress, PaymentProvider } from './cart';
import type { DeliveryChoice } from './delivery';

/** The person sending the gift: pays and gets order updates. */
export interface SenderDetails {
  firstName: string;
  lastName: string;
  dialCode: string;
  phone: string;
  email: string;
  /** Surprise gift: the sender's details are not shared with the recipient at delivery. */
  surprise: boolean;
}

export type AddressType = 'HOME' | 'OFFICE' | 'OTHER';

/** A recipient and where the gift goes; saved on this device so the shopper can pick it again. */
export interface RecipientAddress {
  id: string;
  firstName: string;
  lastName: string;
  dialCode: string;
  phone: string;
  type: AddressType;
  country: string;
  city: string;
  /** Apartment & floor no. / villa no. */
  line1: string;
  building: string;
  floor: string;
  directions: string;
  /** "Don't know the address?": the team calls the recipient for it. */
  unknownAddress?: boolean;
}

/** What the shopper has entered on the cart page, kept until the order is placed. */
export interface CheckoutDraft {
  sender?: SenderDetails;
  addressId?: string;
  delivery?: DeliveryChoice;
  giftMessage?: string;
  instructions?: string;
  couponCode?: string;
}

export const COUNTRY_NAMES: Record<string, string> = { AE: 'UAE', PK: 'Pakistan' };

/** Cities the delivery form offers per country; delivery rules decide which of them have slots. */
export const CITIES: Record<string, string[]> = {
  AE: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Al Ain', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain'],
  PK: ['Multan', 'Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Peshawar', 'Quetta', 'Sialkot', 'Gujranwala'],
};

export const DIAL_CODES: Array<{ code: string; country: string; flag: string }> = [
  { code: '+971', country: 'UAE', flag: '🇦🇪' },
  { code: '+92', country: 'Pakistan', flag: '🇵🇰' },
  { code: '+966', country: 'Saudi Arabia', flag: '🇸🇦' },
  { code: '+974', country: 'Qatar', flag: '🇶🇦' },
  { code: '+968', country: 'Oman', flag: '🇴🇲' },
  { code: '+965', country: 'Kuwait', flag: '🇰🇼' },
  { code: '+973', country: 'Bahrain', flag: '🇧🇭' },
  { code: '+91', country: 'India', flag: '🇮🇳' },
  { code: '+44', country: 'United Kingdom', flag: '🇬🇧' },
  { code: '+1', country: 'USA / Canada', flag: '🇺🇸' },
];

export const DEFAULT_CITY: Record<string, string> = { AE: 'Dubai', PK: 'Multan' };
export const MARKET_COUNTRY: Record<string, string> = { AE: 'AE', PK: 'PK' };

const draftKey = 'gnm-checkout-v1';
const addressesKey = 'gnm-addresses-v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadDraft(): CheckoutDraft {
  return read<CheckoutDraft>(draftKey, {});
}

export function saveDraft(draft: CheckoutDraft): void {
  window.localStorage.setItem(draftKey, JSON.stringify(draft));
}

export function clearDraft(): void {
  const draft = loadDraft();
  // Keep the sender for the next order; the rest belongs to this one.
  window.localStorage.setItem(draftKey, JSON.stringify(draft.sender ? { sender: draft.sender } : {}));
}

export function loadAddresses(): RecipientAddress[] {
  return read<RecipientAddress[]>(addressesKey, []);
}

export function saveAddresses(addresses: RecipientAddress[]): void {
  window.localStorage.setItem(addressesKey, JSON.stringify(addresses.slice(0, 20)));
}

export function newAddressId(): string {
  return `addr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Which checkout steps are done and which comes next. */
export function checkoutSteps(state: { sender?: SenderDetails | undefined; address?: RecipientAddress | undefined; delivery?: DeliveryChoice | null | undefined }) {
  const sender = Boolean(state.sender);
  const address = Boolean(state.address);
  const slot = Boolean(state.delivery);
  const next = !sender ? 'sender' : !address ? 'address' : !slot ? 'slot' : 'payment';
  return { sender, address, slot, next } as const;
}

export function fullName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName.trim()} ${person.lastName.trim()}`.trim();
}

/** "+971" and "050 111 2222" -> "+971501112222": digits only, without the trunk zero. */
export function fullPhone(dialCode: string, phone: string): string {
  return `${dialCode}${phone.replace(/\D/g, '').replace(/^0+/, '')}`;
}

export function addressLine(address: RecipientAddress): string {
  if (address.unknownAddress) return `Address to be confirmed with the recipient, ${address.city}, ${COUNTRY_NAMES[address.country] ?? address.country}`;
  return [
    address.line1.trim(),
    address.floor.trim() ? `Floor ${address.floor.trim()}` : '',
    address.building.trim(),
    address.city,
    COUNTRY_NAMES[address.country] ?? address.country,
  ]
    .filter(Boolean)
    .join(', ');
}

function hourLabel(hour: number, end = false): string {
  if (end && hour === 24) return '11:59 pm';
  const h = hour % 24;
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;
}

/** "7 pm – 11 pm"; a slot ending at midnight ends at "11:59 pm" like fnp. */
export function slotRange(slot: { startHour: number; endHour: number }): string {
  return `${hourLabel(slot.startHour)} – ${hourLabel(slot.endHour, true)}`;
}

export type SlotPeriod = 'Morning' | 'Afternoon / Evening' | 'Night';

export function groupSlots<T extends { startHour: number }>(slots: readonly T[]): Array<{ period: SlotPeriod; slots: T[] }> {
  const period = (hour: number): SlotPeriod => (hour < 12 ? 'Morning' : hour < 22 ? 'Afternoon / Evening' : 'Night');
  const order: SlotPeriod[] = ['Morning', 'Afternoon / Evening', 'Night'];
  return order
    .map((name) => ({ period: name, slots: slots.filter((slot) => period(slot.startHour) === name) }))
    .filter((group) => group.slots.length > 0);
}

/** "Today", "Tomorrow" or the short weekday of a local delivery date (YYYY-MM-DD). */
export function dayTitle(date: string, today: string): string {
  const day = Date.parse(`${date}T00:00:00Z`);
  const diff = Math.round((day - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(day));
}

/** "5 Dec" */
export function dayMonth(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/** "Sat 5 Dec" */
export function weekdayDayMonth(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(',', '');
}

/** The checkout request body from what the shopper entered. */
export function checkoutPayload(input: {
  sender: SenderDetails;
  address: RecipientAddress;
  delivery: DeliveryChoice;
  giftMessage?: string | undefined;
  instructions?: string | undefined;
  couponCode?: string | undefined;
  provider: PaymentProvider;
}) {
  const { sender, address } = input;
  const shippingAddress: CheckoutAddress = {
    country: address.country,
    city: address.city,
    line1: address.unknownAddress ? 'Address to be confirmed with the recipient by phone' : address.line1.trim(),
    ...(address.building.trim() ? { building: address.building.trim() } : {}),
    ...(address.floor.trim() ? { floor: address.floor.trim() } : {}),
    ...(address.directions.trim() ? { directions: address.directions.trim() } : {}),
    addressType: address.type,
  };
  const giftMessage = input.giftMessage?.trim();
  const instructions = input.instructions?.trim();
  const coupon = input.couponCode?.trim();
  return {
    customer: { name: fullName(sender), email: sender.email.trim(), phone: fullPhone(sender.dialCode, sender.phone) },
    recipient: { name: fullName(address), phone: fullPhone(address.dialCode, address.phone) },
    surpriseGift: sender.surprise,
    shippingAddress,
    delivery: input.delivery,
    ...(giftMessage ? { giftMessage } : {}),
    ...(instructions ? { deliveryInstructions: instructions } : {}),
    ...(coupon ? { promotionCode: coupon } : {}),
    provider: input.provider,
  };
}
