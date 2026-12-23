'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { addToCart, loadCart, removeCartLine, updateCartLine, type CartLine, type CartView } from '../lib/cart';
import type { StorefrontProduct } from '../lib/catalog';
import { collection, needsInput, Rail, SkeletonTiles, Tile } from './checkout/CartRails';

/** Add-on tabs, fnp's "Make it extra special": each tab is a collection; tabs with no products are hidden. */
const TABS = [
  { label: 'Cards', path: '/greeting-cards' },
  { label: 'Balloons', path: '/balloons' },
  { label: 'Chocolates', path: '/chocolates' },
  { label: 'Cakes', path: '/cakes' },
  { label: 'Flowers', path: '/flowers' },
] as const;

function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let index = 0; lists.some((list) => index < list.length); index += 1) {
    for (const list of lists) if (index < list.length) out.push(list[index]!);
  }
  return out;
}

/**
 * The popup after "Add to Cart": confirms the product is in the bag and offers small extras
 * ("Make it extra special"), each added with one tap and adjusted in place.
 */
export function ProductAddOns({ open, onClose, marketCode, currency, excludeId, added }: {
  open: boolean;
  onClose: () => void;
  marketCode: string;
  currency: string;
  excludeId: string;
  added: { title: string; image?: string; quantity: number };
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [lists, setLists] = useState<StorefrontProduct[][] | null>(null);
  const [active, setActive] = useState(-1);
  const [cart, setCart] = useState<CartView | null>(null);
  const [busySku, setBusySku] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(TABS.map((tab) => collection(tab.path, marketCode, 12, controller.signal).catch(() => [])))
      .then((result) => setLists(result.map((list) => list.filter((product) => product.id !== excludeId && !needsInput(product)))))
      .catch(() => {
        if (!controller.signal.aborted) setLists([]);
      });
    return () => controller.abort();
  }, [marketCode, excludeId]);

  const refresh = useCallback(() => {
    loadCart().then(setCart).catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('gnm-cart-changed', refresh);
    return () => window.removeEventListener('gnm-cart-changed', refresh);
  }, [refresh]);

  async function run(sku: string, action: () => Promise<CartView | null>) {
    setBusySku(sku);
    setError('');
    try {
      const next = await action();
      if (next) setCart(next);
      window.dispatchEvent(new Event('gnm-cart-changed'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update your bag.');
    } finally {
      setBusySku(null);
    }
  }
  const onAdd = (product: StorefrontProduct) => {
    const variant = product.variants[0];
    if (!variant) return;
    void run(variant.sku, () => addToCart({ productId: product.id, variantSku: variant.sku, currency, quantity: 1, personalization: {} }));
  };
  const onQuantity = (line: CartLine, quantity: number) =>
    void run(line.variantSku, () => (quantity < 1 ? removeCartLine(line.variantSku) : updateCartLine(line, currency, { quantity })));

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const tabs = lists ? TABS.map((tab, index) => ({ ...tab, products: lists[index] ?? [] })).filter((tab) => tab.products.length > 0) : [];
  if (!open) return null;
  const products = active < 0 ? interleave(tabs.map((tab) => tab.products)).slice(0, 18) : tabs[active]?.products ?? [];
  const lines = cart && cart.currency === currency ? cart.lines : [];
  const lineFor = (product: StorefrontProduct) => lines.find((line) => line.productId === product.id && line.variantSku === product.variants[0]?.sku);
  const chip = (selected: boolean) =>
    `shrink-0 min-h-10 rounded-full border px-4 text-[0.9375rem] font-medium whitespace-nowrap cursor-pointer transition-colors ${selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'}`;

  return (
    <div className="fixed inset-0 z-[200] flex items-end md:items-center justify-center bg-black/50" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="added-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full md:max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-t-2xl md:rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 md:px-6 py-4">
          {added.image ? <img src={added.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : null}
          <div className="min-w-0 flex-1">
            <p id="added-title" className="flex items-center gap-1.5 text-sm font-semibold text-lime-700">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              Added to your bag
            </p>
            <p className="truncate text-sm text-slate-700">{added.quantity > 1 ? `${added.quantity} × ` : ''}{added.title}</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl text-slate-500 cursor-pointer hover:bg-slate-100">×</button>
        </div>
        {lists === null || tabs.length ? (
          <div className="overflow-y-auto bg-gradient-to-b from-orange-50 to-white px-4 md:px-6 py-5">
            <h2 className="font-semibold text-slate-900 text-[1.25rem] md:text-[1.5rem]">Make it extra special</h2>
            {tabs.length > 1 ? (
              <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide" role="tablist" aria-label="Add-on categories">
                <button type="button" role="tab" aria-selected={active < 0} onClick={() => setActive(-1)} className={chip(active < 0)}>All</button>
                {tabs.map((tab, index) => (
                  <button key={tab.path} type="button" role="tab" aria-selected={active === index} onClick={() => setActive(index)} className={chip(active === index)}>{tab.label}</button>
                ))}
              </div>
            ) : null}
            {error ? <p className="mt-3 text-sm text-rose-700" role="alert">{error}</p> : null}
            <div className="mt-5">
              <Rail label="Add-ons">
                {lists === null ? <SkeletonTiles /> : products.map((product) => (
                  <Tile key={product.id} product={product} line={lineFor(product)} busy={busySku === product.variants[0]?.sku} onAdd={onAdd} onQuantity={onQuantity} />
                ))}
              </Rail>
            </div>
          </div>
        ) : null}
        <div className="flex gap-3 border-t border-slate-200 px-4 md:px-6 py-4">
          <button type="button" onClick={onClose} className="h-12 flex-1 rounded-[14px] border-2 border-slate-300 font-semibold text-slate-900 cursor-pointer hover:bg-slate-50">Continue shopping</button>
          <Link href="/cart" className="h-12 flex-1 flex items-center justify-center rounded-[14px] bg-lime-600 font-semibold text-white hover:bg-lime-700">Go to bag</Link>
        </div>
      </div>
    </div>
  );
}
