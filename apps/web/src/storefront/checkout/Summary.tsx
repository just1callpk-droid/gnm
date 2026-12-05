'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type { CartQuote } from '../../lib/cart';
import { Icon } from './ui';

/** "AED 982.00": the cart shows two decimals like fnp; PKR stays whole rupees. */
export function money(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  if (currency === 'PKR') return `Rs ${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(major)}`;
  return `${currency} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(major)}`;
}

/** "Total Amount" card: collapsible breakdown and the main action button. */
export function TotalCard({
  quote,
  fallbackSubtotalMinor,
  currency,
  action,
  error,
}: {
  quote: CartQuote | null;
  fallbackSubtotalMinor: number;
  currency: string;
  action: ReactNode;
  error?: string | undefined;
}) {
  const [open, setOpen] = useState(true);
  const total = quote?.totalMinor ?? fallbackSubtotalMinor;
  const rows: Array<[string, string, string?]> = quote
    ? [
        ['Item total', money(quote.subtotalMinor, currency)],
        ...(quote.discountMinor ? ([[`Discount${quote.promotionCode ? ` (${quote.promotionCode})` : ''}`, `− ${money(quote.discountMinor, currency)}`, 'text-emerald-700']] as Array<[string, string, string]>) : []),
        ...(quote.platformFeeMinor ? ([['Platform Fee', money(quote.platformFeeMinor, currency)]] as Array<[string, string]>) : []),
        ['Delivery Charges', quote.deliveryMinor ? money(quote.deliveryMinor, currency) : 'Free'],
        ...(quote.taxMinor ? ([['VAT', money(quote.taxMinor, currency)]] as Array<[string, string]>) : []),
      ]
    : [['Item total', money(fallbackSubtotalMinor, currency)]];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-start gap-3 px-4 md:px-5 py-4 text-start cursor-pointer">
        <Icon name="receipt" size={24} className="mt-0.5 text-slate-600" />
        <span className="flex-1">
          <span className="block text-[1.0625rem] md:text-[1.1875rem] font-semibold text-slate-900">
            Total Amount <span className="ms-2">{money(total, currency)}</span>
          </span>
          <span className="block text-[0.8125rem] text-slate-500">
            {quote?.taxMinor ? `Including ${money(quote.taxMinor, currency)} in taxes` : quote ? 'Including all charges' : 'Delivery is added once you pick a slot'}
          </span>
        </span>
        <Icon name={open ? 'up' : 'down'} size={22} className="mt-1 text-slate-800" />
      </button>
      {open ? (
        <dl className="border-t border-slate-200 px-4 md:px-5 py-3 flex flex-col gap-3">
          {rows.map(([label, value, tone]) => (
            <div key={label} className="flex items-center justify-between text-[0.9375rem]">
              <dt className="text-slate-600">{label}</dt>
              <dd className={tone ?? 'text-slate-900'}>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className="px-4 md:px-5 pb-5 pt-2">
        {error ? <p className="mb-3 text-[0.875rem] text-red-600" role="alert">{error}</p> : null}
        {action}
      </div>
    </section>
  );
}

/** "Apply coupon here": validates the code against the cart before keeping it. */
export function CouponCard({
  applied,
  onApply,
  onRemove,
}: {
  applied: string | undefined;
  onApply: (code: string) => Promise<string | null>;
  onRemove: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = code.trim();
    if (!value) return;
    setBusy(true);
    setMessage('');
    const failure = await onApply(value);
    setBusy(false);
    if (failure) setMessage(failure);
    else setCode('');
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white px-4 md:px-5 py-4">
      <h2 className="flex items-center gap-2 text-[1rem] md:text-[1.0625rem] font-semibold text-slate-900">
        <Icon name="tag" size={20} className="text-lime-600" /> Apply coupon here
      </h2>
      {applied ? (
        <div className="mt-3 min-h-[56px] rounded-xl border border-dashed border-lime-500 bg-lime-50 flex items-center gap-3 px-4">
          <Icon name="check" size={18} className="text-lime-700" strokeWidth={2.2} />
          <span className="flex-1 text-[0.9375rem] font-semibold text-lime-800">{applied} applied</span>
          <button type="button" onClick={onRemove} className="min-h-10 px-2 text-[0.9375rem] text-slate-600 cursor-pointer">Remove</button>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="mt-3 h-[56px] rounded-xl border border-slate-200 flex items-center focus-within:border-lime-500">
          <input
            value={code}
            onChange={(event) => { setCode(event.target.value.toUpperCase()); setMessage(''); }}
            placeholder="Enter Coupon Code"
            aria-label="Coupon code"
            maxLength={40}
            className="flex-1 min-w-0 h-full bg-transparent ps-4 text-[1rem] text-slate-900 outline-none placeholder:text-slate-400"
          />
          <button type="submit" disabled={busy || !code.trim()} className="h-full px-4 text-[1rem] font-medium text-lime-700 cursor-pointer disabled:text-slate-400 disabled:cursor-not-allowed">
            {busy ? 'Checking…' : 'Apply'}
          </button>
        </form>
      )}
      {message ? <p className="mt-2 text-[0.8125rem] text-red-600" role="alert">{message}</p> : null}
    </section>
  );
}
