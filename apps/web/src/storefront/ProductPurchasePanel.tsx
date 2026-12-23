'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addToCart, loadCart } from '../lib/cart';
import { t, type Locale } from '../lib/i18n';
import { formatPrice } from '../lib/market';
import { whatsappOrderUrl } from '../lib/whatsapp';
import { ProductAddOns } from './ProductAddOns';

interface PanelVariant {
  sku: string;
  title: string;
  price: { amountMinor: number; currency: string };
  compareAt?: { amountMinor: number; currency: string };
}

interface PersonalizationField {
  key: string;
  label: string;
  type: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'IMAGE' | 'SELECT';
  required: boolean;
  options: string[];
}

export function ProductPurchasePanel({ productId, title, image, marketCode, variants, fields, locale = 'en', rating }: {
  title: string;
  image?: string | undefined;
  marketCode: string;
  rating?: { rating: number; count: number } | undefined;
  productId: string;
  variants: PanelVariant[];
  fields: PersonalizationField[];
  locale?: Locale;
}) {
  const text = t(locale);
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [popup, setPopup] = useState(false);
  const closePopup = useCallback(() => setPopup(false), []);
  const [favourite, setFavourite] = useState(false);
  useEffect(() => {
    try {
      setFavourite((JSON.parse(localStorage.getItem('gnm-favourites') ?? '[]') as string[]).includes(productId));
    } catch {
      setFavourite(false);
    }
  }, [productId]);
  function toggleFavourite() {
    try {
      const list = new Set(JSON.parse(localStorage.getItem('gnm-favourites') ?? '[]') as string[]);
      if (list.has(productId)) list.delete(productId);
      else list.add(productId);
      localStorage.setItem('gnm-favourites', JSON.stringify([...list]));
      setFavourite(list.has(productId));
    } catch {
      setFavourite((current) => !current);
    }
  }
  const variant = variants[selected] ?? variants[0];
  if (!variant) return null;
  const { sku: variantSku } = variant;
  const { currency } = variant.price;

  async function submit(destination: 'cart' | 'checkout') {
    const missing = fields.find((field) => field.required && !values[field.key]?.trim());
    if (missing) return setMessage(text.required(missing.label));
    setBusy(true);
    setMessage('');
    try {
      // The API replaces a line with the same SKU, so add to what is already in the bag.
      const existing = await loadCart().catch(() => null);
      const inBag = existing?.currency === currency ? existing.lines.find((line) => line.variantSku === variantSku)?.quantity ?? 0 : 0;
      await addToCart({ productId, variantSku, currency, quantity: Math.min(99, inBag + quantity), personalization: values });
      window.dispatchEvent(new Event('gnm-cart-changed'));
      if (destination === 'checkout') router.push('/cart');
      else setPopup(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : text.couldNotAdd);
    } finally {
      setBusy(false);
    }
  }

  function orderOnWhatsApp() {
    const href = whatsappOrderUrl({
      title,
      variantTitle: variant!.title,
      sku: variantSku,
      quantity,
      price: variant!.price,
      details: fields.map((field) => ({ label: field.label, value: values[field.key] ?? '' })),
      city: localStorage.getItem('gnm-delivery-city') ?? (document.getElementById('delivery-city') as HTMLSelectElement | null)?.value ?? '',
      url: window.location.href.split('#')[0]!,
    });
    window.open(href, '_blank', 'noopener,noreferrer');
  }

  const input = 'w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-lime-200 focus:border-lime-200';
  const update = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span className="text-[1.5rem] font-semibold text-slate-900">{formatPrice(variant.price.amountMinor, variant.price.currency)}</span>
          {variant.compareAt ? (
            <span className="text-slate-500 line-through">{formatPrice(variant.compareAt.amountMinor, variant.compareAt.currency)}</span>
          ) : null}
          {rating ? (
            <span className="ms-auto inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-700">
              <span style={{ color: '#f5a623' }} aria-hidden="true">★</span>{rating.rating.toFixed(1)} <span className="text-slate-400">·</span> {rating.count}
            </span>
          ) : null}
        </div>
        <span className="text-sm text-slate-500">{text.inclusiveTaxes}<span className="mx-2 text-slate-300" aria-hidden="true">|</span>{text.productCode}: <span className="font-mono text-slate-600">{variant.sku}</span></span>
      </div>
      {variants.length > 1 ? (
        <div className="flex flex-col gap-3" role="radiogroup" aria-label={text.selectVariant}>
          <span className="text-sm font-medium text-slate-900">{text.selectVariant}</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {variants.map((item, index) => (
              <button
                key={item.sku}
                type="button"
                role="radio"
                aria-checked={index === selected}
                onClick={() => setSelected(index)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-3 py-3 text-sm cursor-pointer transition-colors ${index === selected ? 'border-lime-600 bg-lime-50 text-slate-900 ring-1 ring-lime-600' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}
              >
                <span className="font-medium text-center">{item.title}</span>
                <span className="text-xs text-slate-500">{formatPrice(item.price.amountMinor, item.price.currency)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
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
      <div className="flex items-center gap-4">
        <span id="qty-label" className="text-sm font-medium text-slate-900">{text.quantity}</span>
        <div className="inline-flex items-center rounded-full border border-slate-300" role="group" aria-labelledby="qty-label">
          <button type="button" aria-label={text.decrease} disabled={quantity <= 1} onClick={() => setQuantity((current) => Math.max(1, current - 1))} className="h-10 w-10 flex items-center justify-center text-lg cursor-pointer disabled:opacity-40">−</button>
          <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{quantity}</span>
          <button type="button" aria-label={text.increase} disabled={quantity >= 20} onClick={() => setQuantity((current) => Math.min(20, current + 1))} className="h-10 w-10 flex items-center justify-center text-lg cursor-pointer disabled:opacity-40">+</button>
        </div>
      </div>
      <div className="sticky bottom-0 bg-white pt-4 pb-4 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleFavourite}
            aria-pressed={favourite}
            aria-label={favourite ? text.removeFromFavourites : text.addToFavourites}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] border border-slate-300 bg-white cursor-pointer hover:bg-slate-50 active:scale-95 transition-transform"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill={favourite ? '#e11d48' : 'none'} stroke={favourite ? '#e11d48' : '#0f172a'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6.1 5c2 0 3.2 1.1 3.9 2.2h4C14.7 6.1 15.9 5 17.9 5c3.4 0 5.2 3.4 3.7 6.8C19.5 16.4 12 21 12 21z" />
            </svg>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit('cart')}
            className="h-12 flex-1 rounded-[14px] border-2 border-lime-600 bg-lime-600 font-semibold text-white cursor-pointer hover:bg-lime-700 active:scale-95 transition-transform disabled:opacity-60"
          >
            {text.addToCart}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit('checkout')}
            className="h-12 flex-1 rounded-[14px] border-2 border-lime-600 bg-white font-semibold text-lime-700 cursor-pointer hover:bg-lime-50 active:scale-95 transition-transform disabled:opacity-60"
          >
            {text.buyNow}
          </button>
        </div>
        <button
          type="button"
          onClick={orderOnWhatsApp}
          className="mt-3 h-12 w-full flex items-center justify-center gap-2 rounded-[14px] bg-[#075E54] font-semibold text-white cursor-pointer hover:bg-[#054C44] active:scale-95 transition-transform"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 21.8c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zm8.4-18.2A11.8 11.8 0 0 0 1.7 17.9L0 24l6.3-1.7a11.8 11.8 0 0 0 5.7 1.4A11.8 11.8 0 0 0 20.4 3.6z" />
          </svg>
          {text.orderOnWhatsApp}
        </button>
      </div>
      <ProductAddOns open={popup} onClose={closePopup} marketCode={marketCode} currency={currency} excludeId={productId} added={{ title, ...(image ? { image } : {}), quantity }} />
    </div>
  );
}
