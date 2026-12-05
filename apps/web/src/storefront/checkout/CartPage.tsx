'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addToCart,
  loadCart,
  loadDeliveryOptions,
  quoteCart,
  removeCartLine,
  updateCartLine,
  type CartLine,
  type CartQuote,
  type CartView,
  type DeliveryDayOption,
} from '../../lib/cart';
import type { StorefrontProduct } from '../../lib/catalog';
import {
  addressLine,
  checkoutSteps,
  DEFAULT_CITY,
  fullName,
  loadAddresses,
  loadDraft,
  MARKET_COUNTRY,
  saveAddresses,
  saveDraft,
  slotRange,
  weekdayDayMonth,
  type CheckoutDraft,
  type RecipientAddress,
  type SenderDetails,
} from '../../lib/checkout-state';
import { defaultDeliveryChoice, type DeliveryChoice } from '../../lib/delivery';
import { AddressDrawer, AddressTypeIcon } from './AddressDrawer';
import { CartRails, productHref } from './CartRails';
import { SenderDialog } from './SenderDialog';
import { SlotDialog } from './SlotDialog';
import { CouponCard, money, TotalCard } from './Summary';
import { CheckoutHeader, Icon, Modal, PillButton, PrimaryButton, TrustBlock } from './ui';

const FLAGS: Record<string, string> = { AE: '🇦🇪', PK: '🇵🇰' };
const DIAL: Record<string, string> = { AE: '+971', PK: '+92' };
const INSTRUCTIONS_MAX = 50;

function cartChanged() {
  window.dispatchEvent(new Event('gnm-cart-changed'));
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Whether a stored delivery choice is still offered in the loaded days. */
function stillOffered(days: readonly DeliveryDayOption[], choice: DeliveryChoice | undefined): boolean {
  if (!choice) return false;
  const day = days.find((candidate) => candidate.date === choice.date);
  if (!day?.available) return false;
  return day.slots.length === 0 || day.slots.some((slot) => slot.code === choice.slotCode && slot.available);
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white ${className}`}>{children}</section>;
}

/** fnp-style cart: sender, recipient address, time slot, items, message card, add-ons and the total. */
export function CartPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartView | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [draft, setDraftState] = useState<CheckoutDraft>({});
  const [addresses, setAddresses] = useState<RecipientAddress[]>([]);
  const [days, setDays] = useState<DeliveryDayOption[]>([]);
  const [daysError, setDaysError] = useState('');
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [busySku, setBusySku] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | 'sender' | 'address' | 'slot' | 'message'>(null);
  const [editingAddress, setEditingAddress] = useState<RecipientAddress | undefined>(undefined);
  const [personalizing, setPersonalizing] = useState<CartLine | null>(null);
  const [showRecipient, setShowRecipient] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(true);
  const autoOpened = useRef(false);

  const setDraft = useCallback((update: (current: CheckoutDraft) => CheckoutDraft) => {
    setDraftState((current) => {
      const next = update(current);
      saveDraft(next);
      return next;
    });
  }, []);

  useEffect(() => {
    setDraftState(loadDraft());
    setAddresses(loadAddresses());
    loadCart()
      .then(setCart)
      .catch(() => {
        setError('Could not load your bag. Please refresh.');
        setCart(null);
      });
  }, []);

  const country = cart ? MARKET_COUNTRY[cart.marketCode] ?? 'AE' : 'AE';
  const address = addresses.find((candidate) => candidate.id === draft.addressId && candidate.country === country);
  const city = address?.city ?? DEFAULT_CITY[country] ?? 'Dubai';
  const subtotal = cart?.subtotalMinor ?? 0;
  const hasLines = Boolean(cart && cart.lines.length);

  // Ask for the sender first, like fnp, the first time the bag opens.
  useEffect(() => {
    if (cart && cart.lines.length && !draft.sender && !autoOpened.current) {
      autoOpened.current = true;
      setDialog('sender');
    }
  }, [cart, draft.sender]);

  // Delivery days and slots for the recipient's city; keep the shopper's choice if it is still offered.
  useEffect(() => {
    if (!cart || !hasLines) return;
    let cancelled = false;
    setDaysError('');
    loadDeliveryOptions({ country, city, currency: cart.currency, subtotalMinor: subtotal, days: 14 })
      .then((result) => {
        if (cancelled) return;
        setDays(result.days);
        setDraft((current) => {
          if (stillOffered(result.days, current.delivery)) return current;
          const fallback = defaultDeliveryChoice(result.days);
          const { delivery: _old, ...rest } = current;
          return fallback ? { ...rest, delivery: fallback } : rest;
        });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setDays([]);
        setDaysError(errorText(caught, `We can't deliver to ${city} yet.`));
      });
    return () => {
      cancelled = true;
    };
  }, [cart?.currency, country, city, subtotal, hasLines, setDraft]);

  // Server totals: item total, delivery, platform fee, tax and the coupon.
  useEffect(() => {
    if (!cart || !hasLines) return;
    let cancelled = false;
    quoteCart({
      shippingAddress: { country, city },
      ...(draft.delivery ? { delivery: draft.delivery } : {}),
      ...(draft.couponCode ? { promotionCode: draft.couponCode } : {}),
      ...(draft.sender ? { customerEmail: draft.sender.email } : {}),
    })
      .then((result) => {
        if (cancelled) return;
        setQuote(result);
        setQuoteError('');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setQuote(null);
        setQuoteError(errorText(caught, 'Totals could not be updated.'));
      });
    return () => {
      cancelled = true;
    };
  }, [cart, hasLines, country, city, draft.delivery?.date, draft.delivery?.slotCode, draft.couponCode, draft.sender?.email]);

  const selectedDay = days.find((day) => day.date === draft.delivery?.date);
  const selectedSlot = selectedDay?.slots.find((slot) => slot.code === draft.delivery?.slotCode);
  const deliveryCharge = selectedDay ? (selectedSlot ? selectedSlot.chargeMinor : selectedDay.slots.length ? null : selectedDay.chargeMinor) : null;
  const steps = checkoutSteps({ sender: draft.sender, address, delivery: address && draft.delivery && stillOffered(days, draft.delivery) ? draft.delivery : undefined });

  async function mutate(sku: string, action: () => Promise<CartView>) {
    setBusySku(sku);
    setError('');
    try {
      setCart(await action());
      cartChanged();
    } catch (caught) {
      setError(errorText(caught, 'Could not update your bag.'));
    } finally {
      setBusySku(null);
    }
  }

  const setQuantity = (line: CartLine, quantity: number) =>
    mutate(line.variantSku, () => (quantity <= 0 ? removeCartLine(line.variantSku) : updateCartLine(line, cart!.currency, { quantity })));

  const addProduct = (product: StorefrontProduct) => {
    const variant = product.variants[0];
    if (!variant || !cart) return;
    void mutate(variant.sku, () => addToCart({ productId: product.id, variantSku: variant.sku, currency: cart.currency, quantity: 1, personalization: {} }));
  };

  function saveSender(sender: SenderDetails) {
    setDraft((current) => ({ ...current, sender }));
    setDialog(address ? null : 'address');
  }

  function saveAddress(saved: RecipientAddress) {
    const next = [saved, ...addresses.filter((candidate) => candidate.id !== saved.id)];
    setAddresses(next);
    saveAddresses(next);
    setDraft((current) => ({ ...current, addressId: saved.id }));
    setEditingAddress(undefined);
    setDialog(null);
  }

  function deleteAddress(id: string) {
    const next = addresses.filter((candidate) => candidate.id !== id);
    setAddresses(next);
    saveAddresses(next);
    if (draft.addressId === id) setDraft(({ addressId: _removed, ...rest }) => rest);
  }

  async function applyCoupon(code: string): Promise<string | null> {
    try {
      const result = await quoteCart({
        shippingAddress: { country, city },
        ...(draft.delivery ? { delivery: draft.delivery } : {}),
        promotionCode: code,
        ...(draft.sender ? { customerEmail: draft.sender.email } : {}),
      });
      setQuote(result);
      setDraft((current) => ({ ...current, couponCode: result.promotionCode ?? code.toUpperCase() }));
      return null;
    } catch (caught) {
      return errorText(caught, 'This coupon cannot be applied.');
    }
  }

  function primaryAction() {
    if (steps.next === 'sender') setDialog('sender');
    else if (steps.next === 'address') setDialog('address');
    else if (steps.next === 'slot') setDialog('slot');
    else router.push('/checkout');
  }

  const primaryLabel = { sender: 'Add sender details', address: 'Add delivery address', slot: 'Select delivery slot', payment: 'Continue to checkout' }[steps.next];
  const canContinue = steps.next !== 'payment' || !quoteError;

  const itemCount = useMemo(() => cart?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0, [cart]);

  if (cart === undefined) {
    return (
      <>
        <CheckoutHeader done={{}} />
        <div className="mx-auto max-w-[1440px] px-4 md:px-10 py-8 grid lg:grid-cols-[1fr_400px] xl:grid-cols-[1fr_440px] gap-6">
          <div className="flex flex-col gap-4">
            {[96, 88, 260].map((height) => <div key={height} className="rounded-2xl bg-white border border-slate-200 animate-pulse" style={{ height }} />)}
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 animate-pulse h-64" />
        </div>
      </>
    );
  }

  if (!cart || cart.lines.length === 0) {
    return (
      <>
        <CheckoutHeader done={{}} showSteps={false} />
        <div className="mx-auto max-w-[560px] px-4 py-20 flex flex-col items-center text-center gap-4">
          <span className="w-20 h-20 rounded-full bg-lime-50 text-lime-600 flex items-center justify-center"><Icon name="gift" size={36} /></span>
          <h1 className="text-[1.75rem] font-semibold text-slate-900">Your cart is empty</h1>
          {error ? <p className="text-red-600" role="alert">{error}</p> : null}
          <p className="text-slate-600">Find something thoughtful for someone special.</p>
          <Link href="/" className="min-h-12 inline-flex items-center rounded-full bg-lime-500 border-b-[3px] border-lime-700 px-8 text-white font-medium">Continue shopping</Link>
        </div>
      </>
    );
  }

  const action = (
    <PrimaryButton onClick={primaryAction} disabled={!canContinue}>{primaryLabel}</PrimaryButton>
  );

  return (
    <>
      <CheckoutHeader done={{ sender: steps.sender, address: steps.address, slot: steps.slot }} />
      <div className="mx-auto max-w-[1440px] px-4 md:px-10 pt-6 md:pt-10 pb-32 lg:pb-16">
        <h1 className="mb-5 md:mb-7 text-[1.75rem] md:text-[2.25rem] font-semibold text-slate-900">
          Cart <span className="font-normal text-slate-500 text-[1.375rem] md:text-[1.75rem]">({itemCount} {itemCount === 1 ? 'item' : 'items'})</span>
        </h1>
        {error ? <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-red-700" role="alert">{error}</p> : null}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_440px] gap-5 xl:gap-8 items-start">
          <div className="flex flex-col gap-4 min-w-0">
            {/* Sender */}
            <Card className="px-4 md:px-5 py-4 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <h2 className="text-[1.125rem] md:text-[1.25rem] font-semibold text-slate-900">Sender details</h2>
                {draft.sender ? (
                  <p className="mt-1 text-[0.9375rem] md:text-[1.0625rem] text-slate-500 break-words">
                    {fullName(draft.sender)} • {draft.sender.email} • {draft.sender.phone}
                    {draft.sender.surprise ? <span className="ms-2 inline-flex rounded-full bg-lime-100 px-2 py-0.5 text-[0.75rem] font-medium text-lime-800 align-middle">Surprise gift</span> : null}
                  </p>
                ) : (
                  <p className="mt-1 text-[0.9375rem] text-slate-500">Add your details so we can share order updates.</p>
                )}
              </div>
              <PillButton onClick={() => setDialog('sender')} icon={draft.sender ? 'pencil' : 'plus'}>{draft.sender ? 'Edit' : 'Add'}</PillButton>
            </Card>

            {/* Recipient address */}
            <Card className="px-4 md:px-5 py-4">
              {address ? (
                <div className="flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <button type="button" onClick={() => setShowRecipient(!showRecipient)} aria-expanded={showRecipient} className="flex items-center gap-2 text-[1.125rem] md:text-[1.25rem] font-semibold text-slate-900 cursor-pointer">
                      <AddressTypeIcon type={address.type} size={22} />
                      <span className="truncate">{fullName(address)}</span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={`transition-transform ${showRecipient ? 'rotate-180' : ''}`}><path d="M4 8h16l-8 10Z" /></svg>
                    </button>
                    <p className="mt-1 text-[0.9375rem] md:text-[1rem] text-slate-500">{addressLine(address)}</p>
                    {showRecipient ? (
                      <div className="mt-2 text-[0.875rem] text-slate-600 flex flex-col gap-0.5">
                        <span>{address.dialCode} {address.phone}</span>
                        {address.directions ? <span>Directions: {address.directions}</span> : null}
                      </div>
                    ) : null}
                  </div>
                  <PillButton onClick={() => { setEditingAddress(undefined); setDialog('address'); }}>Change</PillButton>
                </div>
              ) : (
                <div className="flex items-center gap-4">
                  <span className="w-14 h-14 rounded-xl bg-slate-50 flex items-center justify-center text-[2rem] leading-none" aria-hidden="true">{FLAGS[country] ?? '🌐'}</span>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-[1.0625rem] md:text-[1.1875rem] font-semibold text-slate-900">Delivery to: {city}</h2>
                    <p className="text-[0.875rem] md:text-[1rem] text-slate-500">Please add address to choose preferred time slot.</p>
                  </div>
                  <button type="button" onClick={() => setDialog('address')} className="shrink-0 min-h-11 rounded-full bg-lime-500 border-b-[3px] border-lime-700 px-5 text-[0.9375rem] md:text-[1rem] font-medium text-white cursor-pointer touch-manipulation hover:bg-lime-600">
                    Add Address
                  </button>
                </div>
              )}
            </Card>

            {/* Membership banner (display only) */}
            <section className="rounded-2xl overflow-hidden border border-amber-200 shadow-sm">
              <div className="flex items-center gap-3 md:gap-4 px-4 md:px-5 py-4 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-100">
                <span className="w-12 h-12 md:w-14 md:h-14 shrink-0 rounded-full bg-slate-900 border-2 border-amber-400 flex items-center justify-center text-amber-300 text-[0.6875rem] font-bold tracking-wide" aria-hidden="true">GOLD</span>
                <div className="flex-1 min-w-0">
                  <p className="text-[1rem] md:text-[1.1875rem] font-semibold text-slate-900">GNM Gold<span className="hidden sm:inline"> • Free delivery for a year</span></p>
                  <p className="text-[0.875rem] md:text-[0.9375rem] text-slate-600">Members-only perks <span className="sm:hidden">• coming soon</span><span className="hidden sm:inline">are on the way.</span></p>
                </div>
                <span className="hidden sm:inline-flex shrink-0 min-h-11 items-center rounded-full bg-gradient-to-r from-amber-200 to-amber-300 px-5 text-[0.875rem] md:text-[1rem] font-medium text-slate-700" aria-disabled="true">Coming soon</span>
              </div>
              <p className="bg-slate-900 py-2 text-center text-[0.8125rem] md:text-[0.9375rem] text-amber-200">Free delivery on every order with GNM Gold</p>
            </section>

            {/* Delivery schedule and items */}
            <Card>
              <div className="flex flex-col md:flex-row md:items-stretch border-b border-slate-200">
                <div className="px-4 md:px-5 py-4 md:w-[42%] md:border-e border-slate-200">
                  <h2 className="text-[1.0625rem] md:text-[1.1875rem] font-semibold text-slate-900">Delivery details</h2>
                  <p className="text-[0.875rem] md:text-[0.9375rem] text-slate-500">Choose delivery schedule</p>
                </div>
                <div className="flex-1 flex items-center gap-3 px-4 md:px-5 py-3 border-t md:border-t-0 border-slate-200">
                  <Icon name="clock" size={26} className="text-red-500" />
                  <div className="flex-1 min-w-0">
                    {daysError ? (
                      <p className="text-[0.875rem] text-red-600">{daysError}</p>
                    ) : draft.delivery && selectedDay ? (
                      <>
                        <p className="text-[0.75rem] md:text-[0.8125rem] text-slate-500">Scheduled</p>
                        <p className="text-[0.9375rem] md:text-[1rem] text-slate-900">
                          {weekdayDayMonth(draft.delivery.date)}
                          {selectedSlot ? ` • ${slotRange(selectedSlot)}` : ''}
                          {deliveryCharge !== null ? ` • ${deliveryCharge === 0 ? 'Free' : money(deliveryCharge, cart.currency)}` : ''}
                        </p>
                      </>
                    ) : (
                      <p className="text-[0.9375rem] text-slate-500">Loading delivery slots…</p>
                    )}
                  </div>
                  <PillButton onClick={() => (address ? setDialog('slot') : setDialog('address'))}>Change</PillButton>
                </div>
              </div>
              <ul className="px-4 md:px-5">
                {cart.lines.map((line) => {
                  const personalization = Object.entries(line.personalization).filter(([, value]) => value.trim());
                  const busy = busySku === line.variantSku;
                  return (
                    <li key={line.variantSku} className={`py-4 border-b border-dashed border-slate-200 last:border-b-0 ${busy ? 'opacity-60' : ''}`}>
                      <div className="flex gap-4">
                        <Link href={productHref(line.slug)} className="shrink-0 w-[84px] h-[84px] md:w-[96px] md:h-[96px] rounded-xl overflow-hidden bg-slate-100">
                          {line.imageUrl ? <img src={line.imageUrl} alt="" className="w-full h-full object-cover" /> : null}
                        </Link>
                        <div className="flex-1 min-w-0 flex flex-col">
                          <div className="flex items-start gap-3">
                            <Link href={productHref(line.slug)} className="flex-1 text-[0.9375rem] md:text-[1.0625rem] text-slate-900 leading-snug">
                              {line.title}
                              {line.variantTitle && line.variantTitle !== 'Default' && line.variantTitle !== 'Default Title' ? <span className="block text-[0.8125rem] text-slate-500">{line.variantTitle}</span> : null}
                            </Link>
                            <strong className="shrink-0 text-[0.9375rem] md:text-[1.0625rem] font-semibold text-slate-900">{money(line.totalMinor, cart.currency)}</strong>
                          </div>
                          <div className="mt-auto pt-3 flex items-center gap-2">
                            <button type="button" aria-label={`Remove ${line.title}`} disabled={busy} onClick={() => void setQuantity(line, 0)} className="w-10 h-10 -ms-2 flex items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer disabled:cursor-wait">
                              <Icon name="trash" size={20} />
                            </button>
                            <label className="relative inline-flex items-center gap-1 min-h-10 text-[0.9375rem] text-slate-600 cursor-pointer">
                              Quantity : {line.quantity}
                              <Icon name="down" size={18} />
                              <select
                                aria-label={`Quantity of ${line.title}`}
                                value={line.quantity}
                                disabled={busy}
                                onChange={(event) => void setQuantity(line, Number(event.target.value))}
                                className="absolute inset-0 opacity-0 cursor-pointer"
                              >
                                {Array.from({ length: Math.max(10, line.quantity) }, (_, index) => index + 1).map((quantity) => (
                                  <option key={quantity} value={quantity}>{quantity}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      </div>
                      {personalization.length ? (
                        <div className="mt-3 pt-3 border-t border-dashed border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-2 text-[0.875rem] md:text-[0.9375rem]">
                          {personalization.map(([key, value]) => (
                            <span key={key} className="text-slate-500">{key === 'text' || key === 'message' ? 'Text on Product' : key}: <span className="text-slate-900">{value}</span></span>
                          ))}
                          <button type="button" onClick={() => setPersonalizing(line)} className="min-h-9 inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 text-slate-900 cursor-pointer hover:bg-slate-50">
                            Edit <Icon name="pencil" size={14} />
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Message card */}
            <section className={`rounded-2xl border px-4 md:px-5 py-4 ${draft.giftMessage ? 'border-amber-200 bg-gradient-to-b from-white to-amber-50/60' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center gap-3">
                <Icon name="gift" size={22} className="text-lime-600" />
                <h2 className="flex-1 flex items-center gap-2 text-[1rem] md:text-[1.0625rem] font-semibold text-slate-900">
                  {draft.giftMessage ? 'Message card added' : 'Add a message card'}
                  <span className="rounded-full bg-lime-600 px-2 py-0.5 text-[0.6875rem] font-semibold text-white">FREE</span>
                </h2>
                <PillButton onClick={() => setDialog('message')} icon={draft.giftMessage ? 'pencil' : 'plus'}>{draft.giftMessage ? 'Edit' : 'Add'}</PillButton>
              </div>
              {draft.giftMessage ? (
                <p className="mt-2 text-[0.875rem] text-slate-700 truncate"><span className="text-slate-400">Message: </span>{draft.giftMessage}</p>
              ) : (
                <p className="mt-2 text-[0.875rem] text-slate-500">We hand-write your words on a card that goes with the gift.</p>
              )}
            </section>

            {/* Delivery instructions */}
            <Card>
              <button type="button" onClick={() => setInstructionsOpen(!instructionsOpen)} aria-expanded={instructionsOpen} className="w-full flex items-center justify-between px-4 md:px-5 py-4 cursor-pointer">
                <h2 className="text-[1rem] md:text-[1.0625rem] font-semibold text-slate-900">Delivery Instructions</h2>
                <Icon name={instructionsOpen ? 'up' : 'down'} size={20} />
              </button>
              {instructionsOpen ? (
                <div className="px-4 md:px-5 pb-4">
                  <textarea
                    value={draft.instructions ?? ''}
                    maxLength={INSTRUCTIONS_MAX}
                    onChange={(event) => {
                      const instructions = event.target.value;
                      setDraft((current) => ({ ...current, instructions }));
                    }}
                    placeholder="Add delivery instruction here"
                    aria-label="Delivery instructions"
                    rows={4}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[0.9375rem] text-slate-900 outline-none focus:border-lime-500 placeholder:text-slate-400 resize-none"
                  />
                  <p className="text-end text-[0.75rem] text-slate-400">{(draft.instructions ?? '').length}/{INSTRUCTIONS_MAX}</p>
                </div>
              ) : null}
            </Card>

            <CartRails marketCode={cart.marketCode} lines={cart.lines} busySku={busySku} onAdd={addProduct} onQuantity={(line, quantity) => void setQuantity(line, quantity)} />
          </div>

          <aside className="flex flex-col gap-4 lg:sticky lg:top-[96px]">
            <TotalCard quote={quote} fallbackSubtotalMinor={subtotal} currency={cart.currency} action={action} error={quoteError} />
            <CouponCard
              applied={draft.couponCode}
              onApply={applyCoupon}
              onRemove={() => setDraft(({ couponCode: _removed, ...rest }) => rest)}
            />
            <TrustBlock cards={cart.currency === 'PKR'} />
          </aside>
        </div>
      </div>

      {/* Phones: total and the next step stay in reach. */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 bg-white border-t border-slate-200 px-4 py-3 flex items-center gap-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]" style={{ zIndex: 40, paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <div className="shrink-0">
          <p className="text-[0.75rem] text-slate-500">Total</p>
          <p className="text-[1.0625rem] font-semibold text-slate-900">{money(quote?.totalMinor ?? subtotal, cart.currency)}</p>
        </div>
        <div className="flex-1">{action}</div>
      </div>

      <SenderDialog open={dialog === 'sender'} initial={draft.sender} defaultDialCode={DIAL[country] ?? '+971'} onClose={() => setDialog(null)} onSave={saveSender} />
      <AddressDrawer
        open={dialog === 'address'}
        country={country}
        defaultCity={city}
        addresses={addresses}
        selectedId={draft.addressId}
        sender={draft.sender}
        editing={editingAddress}
        onClose={() => { setDialog(null); setEditingAddress(undefined); }}
        onSelect={(selected) => { setDraft((current) => ({ ...current, addressId: selected.id })); setDialog(null); }}
        onSave={saveAddress}
        onDelete={deleteAddress}
      />
      <SlotDialog
        open={dialog === 'slot'}
        days={days}
        currency={cart.currency}
        value={draft.delivery ?? null}
        onClose={() => setDialog(null)}
        onConfirm={(delivery) => { setDraft((current) => ({ ...current, delivery })); setDialog(null); }}
      />
      <MessageDialog
        open={dialog === 'message'}
        initial={draft.giftMessage ?? ''}
        onClose={() => setDialog(null)}
        onSave={(giftMessage) => {
          setDraft(({ giftMessage: _old, ...rest }) => (giftMessage ? { ...rest, giftMessage } : rest));
          setDialog(null);
        }}
      />
      <PersonalizeDialog
        line={personalizing}
        onClose={() => setPersonalizing(null)}
        onSave={(line, personalization) => {
          setPersonalizing(null);
          void mutate(line.variantSku, () => updateCartLine(line, cart.currency, { quantity: line.quantity, personalization }));
        }}
      />
    </>
  );
}

const MESSAGE_MAX = 500;

function MessageDialog({ open, initial, onClose, onSave }: { open: boolean; initial: string; onClose: () => void; onSave: (message: string) => void }) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    if (open) setText(initial);
  }, [open, initial]);
  return (
    <Modal open={open} onClose={onClose} label="Message card">
      <div className="px-5 md:px-9 pt-6 md:pt-8 pb-5 overflow-y-auto">
        <h2 className="pe-12 text-[1.375rem] md:text-[1.5rem] font-semibold text-slate-900">Message card <span className="ms-1 align-middle rounded-full bg-lime-600 px-2 py-0.5 text-[0.75rem] font-semibold text-white">FREE</span></h2>
        <p className="mt-1 mb-4 text-[0.9375rem] text-slate-500">Write a few words; we print them on a card that goes with the gift.</p>
        <textarea
          value={text}
          maxLength={MESSAGE_MAX}
          onChange={(event) => setText(event.target.value)}
          rows={6}
          aria-label="Card message"
          placeholder="Happy birthday! With love…"
          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-[1rem] text-slate-900 outline-none focus:border-lime-500 resize-none"
        />
        <p className="text-end text-[0.75rem] text-slate-400">{text.length}/{MESSAGE_MAX}</p>
      </div>
      <div className="border-t border-slate-100 px-5 md:px-9 py-4 flex gap-3">
        {initial ? <button type="button" onClick={() => onSave('')} className="min-h-12 px-5 rounded-full border border-slate-200 text-slate-700 cursor-pointer">Remove</button> : null}
        <PrimaryButton onClick={() => onSave(text.trim())}>Save message</PrimaryButton>
      </div>
    </Modal>
  );
}

function PersonalizeDialog({ line, onClose, onSave }: { line: CartLine | null; onClose: () => void; onSave: (line: CartLine, personalization: Record<string, string>) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (line) setValues(line.personalization);
  }, [line]);
  if (!line) return null;
  return (
    <Modal open onClose={onClose} label="Edit text on product">
      <div className="px-5 md:px-9 pt-6 md:pt-8 pb-5 overflow-y-auto">
        <h2 className="pe-12 mb-4 text-[1.375rem] font-semibold text-slate-900">Edit {line.title}</h2>
        <div className="flex flex-col gap-3">
          {Object.keys(line.personalization).map((key) => (
            <label key={key} className="flex flex-col gap-1 text-[0.875rem] text-slate-600">
              {key === 'text' || key === 'message' ? 'Text on Product' : key}
              <input
                value={values[key] ?? ''}
                maxLength={500}
                onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                className="h-12 rounded-xl border border-slate-200 px-4 text-[1rem] text-slate-900 outline-none focus:border-lime-500"
              />
            </label>
          ))}
        </div>
      </div>
      <div className="border-t border-slate-100 px-5 md:px-9 py-4">
        <PrimaryButton onClick={() => onSave(line, values)}>Save</PrimaryButton>
      </div>
    </Modal>
  );
}
