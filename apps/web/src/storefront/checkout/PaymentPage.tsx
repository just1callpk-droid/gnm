'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  checkoutCart,
  loadCart,
  loadDeliveryOptions,
  loadPaymentMethods,
  quoteCart,
  type CartQuote,
  type CartView,
  type DeliveryDayOption,
  type PaymentProvider,
} from '../../lib/cart';
import {
  addressLine,
  checkoutPayload,
  clearDraft,
  fullName,
  loadAddresses,
  loadDraft,
  MARKET_COUNTRY,
  slotRange,
  type CheckoutDraft,
  type RecipientAddress,
} from '../../lib/checkout-state';
import { money, TotalCard } from './Summary';
import { CheckoutHeader, Icon, PrimaryButton, TrustBlock, type IconName } from './ui';

const METHODS: Record<PaymentProvider, { label: string; note: string; icon: IconName; detail?: string }> = {
  safepay: {
    label: 'Card',
    note: 'Visa, Mastercard and debit cards',
    icon: 'card',
    detail: "You'll enter your card details on Safepay's secure payment page. We never see or store your card number.",
  },
  jazzcash: { label: 'JazzCash', note: 'Pay from your JazzCash wallet', icon: 'phone', detail: "You'll confirm the payment in JazzCash." },
  easypaisa: { label: 'Easypaisa', note: 'Pay from your Easypaisa account', icon: 'phone', detail: "You'll confirm the payment in Easypaisa." },
  azanpay: { label: 'Azan Pay', note: 'Pay online with Azan Pay', icon: 'card', detail: "You'll finish the payment on Azan Pay's secure page." },
  cod: { label: 'Cash on delivery', note: 'Pay when your order is delivered', icon: 'cash' },
};

function longDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

/** fnp-style "Checkout": sender and delivery summary, payment methods, and Pay. */
export function PaymentPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [cart, setCart] = useState<CartView | null | undefined>(undefined);
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);
  const [address, setAddress] = useState<RecipientAddress | undefined>(undefined);
  const [days, setDays] = useState<DeliveryDayOption[]>([]);
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [methods, setMethods] = useState<PaymentProvider[] | null>(null);
  const [provider, setProvider] = useState<PaymentProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get('payment') === 'cancelled' ? 'Payment was cancelled. Choose a method to try again.' : '');

  useEffect(() => {
    const loaded = loadDraft();
    setDraft(loaded);
    loadCart()
      .then((result) => {
        const country = result ? MARKET_COUNTRY[result.marketCode] ?? 'AE' : 'AE';
        const selected = loadAddresses().find((candidate) => candidate.id === loaded.addressId && candidate.country === country);
        if (!result || !result.lines.length || !loaded.sender || !selected || !loaded.delivery) {
          router.replace('/cart');
          return;
        }
        setCart(result);
        setAddress(selected);
        const delivery = loaded.delivery;
        void loadDeliveryOptions({ country, city: selected.city, currency: result.currency, subtotalMinor: result.subtotalMinor, days: 14 })
          .then((options) => setDays(options.days))
          .catch(() => setDays([]));
        void quoteCart({
          shippingAddress: { country, city: selected.city },
          delivery,
          ...(loaded.couponCode ? { promotionCode: loaded.couponCode } : {}),
          customerEmail: loaded.sender.email,
        })
          .then(setQuote)
          .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : 'Totals could not be loaded.'));
        void loadPaymentMethods(result.currency)
          .then((list) => {
            setMethods(list);
            setProvider((current) => current ?? list[0] ?? null);
          })
          .catch(() => {
            setMethods(['cod']);
            setProvider('cod');
          });
      })
      .catch(() => setCart(null));
  }, [router]);

  async function pay() {
    if (!cart || !draft?.sender || !address || !draft.delivery || !provider) return;
    setBusy(true);
    setError('');
    try {
      const result = await checkoutCart(
        checkoutPayload({
          sender: draft.sender,
          address,
          delivery: draft.delivery,
          giftMessage: draft.giftMessage,
          instructions: draft.instructions,
          couponCode: draft.couponCode,
          provider,
        }),
      );
      clearDraft();
      window.dispatchEvent(new Event('gnm-cart-changed'));
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else router.push(`/order-confirmed?number=${encodeURIComponent(result.orderNumber)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your order could not be placed.');
      setBusy(false);
    }
  }

  if (!cart || !draft?.sender || !address || !draft.delivery) {
    return (
      <>
        <CheckoutHeader done={{}} showSteps={false} />
        <div className="mx-auto max-w-[1440px] px-4 md:px-10 py-10 grid lg:grid-cols-[1fr_420px] gap-6">
          <div className="flex flex-col gap-4">
            <div className="h-10 w-48 rounded-lg bg-slate-200/70 animate-pulse" />
            <div className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          </div>
          <div className="h-60 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </>
    );
  }

  const sender = draft.sender;
  const day = days.find((candidate) => candidate.date === draft.delivery!.date);
  const slot = day?.slots.find((candidate) => candidate.code === draft.delivery!.slotCode);
  const total = quote?.totalMinor ?? cart.subtotalMinor;
  const payLabel = provider === 'cod' ? `Place order • ${money(total, cart.currency)}` : `Pay ${money(total, cart.currency)}`;

  const action = (
    <PrimaryButton onClick={() => void pay()} disabled={busy || !provider || !quote}>
      {busy ? 'Placing your order…' : payLabel}
    </PrimaryButton>
  );

  return (
    <>
      <CheckoutHeader done={{ sender: true, address: true, slot: true }} />
      <div className="mx-auto max-w-[1440px] px-4 md:px-10 pt-6 md:pt-10 pb-32 lg:pb-16">
        <h1 className="mb-5 md:mb-7 text-[1.75rem] md:text-[2.25rem] font-semibold text-slate-900">Checkout</h1>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_440px] gap-5 xl:gap-8 items-start">
          <div className="flex flex-col gap-6 min-w-0">
            <section className="rounded-2xl border border-slate-200 bg-white grid md:grid-cols-2">
              <div className="md:border-e border-slate-200">
                <h2 className="px-4 md:px-5 h-14 flex items-center border-b border-slate-200 text-[1.0625rem] text-slate-900">Sender Details</h2>
                <ul className="px-4 md:px-5 py-4 flex flex-col gap-3 text-[0.9375rem] md:text-[1rem]">
                  <li className="flex items-center gap-3 font-semibold text-slate-900"><Icon name="user" size={20} /> {fullName(sender)}</li>
                  <li className="flex items-center gap-3 text-slate-600 break-all"><Icon name="mail" size={20} /> {sender.email}</li>
                  <li className="flex items-center gap-3 text-slate-600"><Icon name="phone" size={20} /> {sender.dialCode} {sender.phone}</li>
                  {sender.surprise ? <li className="text-[0.8125rem] text-lime-700">Surprise gift: your details won&apos;t be shared at delivery</li> : null}
                </ul>
              </div>
              <div className="border-t md:border-t-0 border-slate-200">
                <div className="px-4 md:px-5 h-14 flex items-center justify-between border-b border-slate-200">
                  <h2 className="text-[1.0625rem] text-slate-900">Delivery Details</h2>
                  <Link href="/cart" className="min-h-11 inline-flex items-center gap-1.5 text-[0.9375rem] text-slate-900 underline decoration-dotted underline-offset-4">Edit <Icon name="pencil" size={16} /></Link>
                </div>
                <ul className="px-4 md:px-5 py-4 flex flex-col gap-3 text-[0.9375rem] md:text-[1rem]">
                  <li className="flex items-center gap-3 font-semibold text-slate-900">
                    <Icon name="clock" size={20} /> {longDate(draft.delivery.date)}{slot ? ` • ${slotRange(slot)}` : ''}
                  </li>
                  <li className="flex items-center gap-3 text-slate-600"><Icon name="user" size={20} /> {fullName(address)}</li>
                  <li className="flex items-center gap-3 text-slate-600"><Icon name="phone" size={20} /> {address.dialCode} {address.phone}</li>
                  <li className="flex items-start gap-3 text-slate-600"><Icon name="pin" size={20} className="mt-0.5" /> {addressLine(address)}</li>
                  {draft.instructions ? <li className="text-[0.875rem] text-slate-500">Instructions: {draft.instructions}</li> : null}
                </ul>
              </div>
            </section>

            <section>
              <h2 className="mb-3 ps-1 text-[1.125rem] md:text-[1.25rem] text-slate-900">Choose payment method</h2>
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-200" role="radiogroup" aria-label="Payment method">
                {methods === null
                  ? [0, 1].map((index) => <div key={index} className="h-[72px] animate-pulse bg-slate-50" />)
                  : methods.map((method) => {
                      const info = METHODS[method];
                      const selected = provider === method;
                      return (
                        <div key={method} className={selected ? 'bg-[#FBF8F1]' : ''}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setProvider(method)}
                            className="w-full min-h-[76px] flex items-center gap-4 px-4 md:px-5 text-start cursor-pointer touch-manipulation"
                          >
                            <span className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700"><Icon name={info.icon} size={22} /></span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-[1rem] md:text-[1.0625rem] text-slate-900">{info.label}</span>
                              <span className="block text-[0.8125rem] md:text-[0.875rem] text-slate-500">{info.note}</span>
                            </span>
                            <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${selected ? 'border-lime-500' : 'border-slate-300'}`} aria-hidden="true">
                              {selected ? <span className="w-3 h-3 rounded-full bg-lime-500" /> : null}
                            </span>
                          </button>
                          {selected && info.detail ? (
                            <p className="mx-4 md:mx-5 mb-4 -mt-1 flex items-start gap-2 rounded-xl bg-white border border-slate-200 px-4 py-3 text-[0.875rem] text-slate-600">
                              <Icon name="shield" size={18} className="mt-0.5 text-emerald-600" /> {info.detail}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
              </div>
            </section>
          </div>

          <aside className="flex flex-col gap-4 lg:sticky lg:top-[96px]">
            <TotalCard quote={quote} fallbackSubtotalMinor={cart.subtotalMinor} currency={cart.currency} action={action} error={error} />
            <TrustBlock cards={methods?.includes('safepay') ?? false} />
          </aside>
        </div>
      </div>
      <div className="lg:hidden fixed inset-x-0 bottom-0 bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]" style={{ zIndex: 40, paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        {error ? <p className="mb-2 text-[0.8125rem] text-red-600" role="alert">{error}</p> : null}
        {action}
      </div>
    </>
  );
}
