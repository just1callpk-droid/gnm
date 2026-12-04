'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addToCart } from '../lib/cart';
import { t, type Locale } from '../lib/i18n';

interface PersonalizationField {
  key: string;
  label: string;
  type: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'IMAGE' | 'SELECT';
  required: boolean;
  options: string[];
}

export function ProductPurchasePanel({ productId, variantSku, currency, fields, locale = 'en' }: {
  productId: string;
  variantSku: string;
  currency: string;
  fields: PersonalizationField[];
  locale?: Locale;
}) {
  const text = t(locale);
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(destination: 'cart' | 'checkout') {
    const missing = fields.find((field) => field.required && !values[field.key]?.trim());
    if (missing) return setMessage(text.required(missing.label));
    setBusy(true);
    setMessage('');
    try {
      await addToCart({ productId, variantSku, currency, quantity: 1, personalization: values });
      if (destination === 'checkout') router.push('/checkout');
      else {
        setMessage(text.added);
        window.dispatchEvent(new Event('gnm-cart-changed'));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : text.couldNotAdd);
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-lime-200 focus:border-lime-200';
  const update = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <div className="flex flex-col gap-6">
      {fields.length ? (
        <div className="flex flex-col gap-4">
          {fields.map((field) => (
            <label className="flex flex-col gap-2 text-sm font-medium text-slate-900" key={field.key}>
              <span>{field.label}{field.required ? ' *' : ''}</span>
              {field.type === 'TEXTAREA' ? (
                <textarea className={`${input} min-h-24`} maxLength={500} required={field.required} value={values[field.key] ?? ''} onChange={(event) => update(field.key, event.target.value)} />
              ) : field.type === 'SELECT' ? (
                <select className={input} required={field.required} value={values[field.key] ?? ''} onChange={(event) => update(field.key, event.target.value)}>
                  <option value="">{text.select}</option>
                  {field.options.map((option) => <option key={option}>{option}</option>)}
                </select>
              ) : (
                <input className={input} maxLength={200} required={field.required} type={field.type === 'DATE' ? 'date' : field.type === 'NUMBER' ? 'number' : 'text'} value={values[field.key] ?? ''} onChange={(event) => update(field.key, event.target.value)} />
              )}
            </label>
          ))}
        </div>
      ) : null}
      {message ? <p className="text-sm font-medium text-slate-700" role="status">{message}</p> : null}
      <div className="sticky bottom-0 bg-white pt-4 pb-4 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit('cart')}
            className="h-12 flex-1 rounded-[14px] border border-slate-900 bg-white font-semibold text-slate-900 cursor-pointer hover:bg-slate-50 active:scale-95 transition-transform"
          >
            {text.addToCart}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit('checkout')}
            className="h-12 flex-1 rounded-[14px] bg-lime-600 font-semibold text-white cursor-pointer hover:bg-lime-700 active:scale-95 transition-transform"
          >
            {text.buyNow}
          </button>
        </div>
      </div>
    </div>
  );
}
