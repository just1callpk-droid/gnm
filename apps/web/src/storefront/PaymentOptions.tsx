'use client';

import { useEffect, useState } from 'react';
import { loadPaymentMethods, type PaymentProvider } from '../lib/cart';

const LABELS: Record<PaymentProvider, { name: string; detail: string }> = {
  safepay: { name: 'Debit / Credit card', detail: 'Visa, Mastercard and more via Safepay' },
  azanpay: { name: 'Card payment', detail: 'Secure online card payment' },
  jazzcash: { name: 'JazzCash', detail: 'Pay from your JazzCash wallet' },
  easypaisa: { name: 'Easypaisa', detail: 'Pay from your Easypaisa wallet' },
  cod: { name: 'Cash on delivery', detail: 'Pay when your gift arrives' },
};

/** The ways this store takes payment for the shopper's currency, so nobody has to reach checkout to find out. */
export function PaymentOptions({ currency }: { currency: string }) {
  const [methods, setMethods] = useState<PaymentProvider[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadPaymentMethods(currency)
      .then((list) => {
        if (!cancelled) setMethods(list.filter((method) => method in LABELS));
      })
      .catch(() => {
        if (!cancelled) setMethods([]);
      });
    return () => {
      cancelled = true;
    };
  }, [currency]);
  if (!methods?.length) return null;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-slate-900">Ways to pay</h2>
      <ul className="rounded-2xl border border-slate-200 divide-y divide-slate-200">
        {methods.map((method) => (
          <li key={method} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-50 text-lime-700" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {method === 'cod' ? <path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" /> : <path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM2 10h20M6 15h4" />}
              </svg>
            </span>
            <span className="flex flex-col">
              <span className="text-sm font-medium text-slate-900">{LABELS[method].name}</span>
              <span className="text-xs text-slate-500">{LABELS[method].detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
