'use client';

import { useCallback, useEffect, useState } from 'react';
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

/** Small extras next to the product, each added to the bag with one tap and adjusted in place. */
export function ProductAddOns({ marketCode, currency, excludeId }: { marketCode: string; currency: string; excludeId: string }) {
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

  const tabs = lists ? TABS.map((tab, index) => ({ ...tab, products: lists[index] ?? [] })).filter((tab) => tab.products.length > 0) : [];
  if (lists && tabs.length === 0) return null;
  const products = active < 0 ? interleave(tabs.map((tab) => tab.products)).slice(0, 18) : tabs[active]?.products ?? [];
  const lines = cart && cart.currency === currency ? cart.lines : [];
  const lineFor = (product: StorefrontProduct) => lines.find((line) => line.productId === product.id && line.variantSku === product.variants[0]?.sku);
  const chip = (selected: boolean) =>
    `shrink-0 min-h-10 rounded-full border px-4 text-[0.9375rem] font-medium whitespace-nowrap cursor-pointer transition-colors ${selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'}`;

  return (
    <section className="bg-gradient-to-b from-orange-50 to-amber-50/40 py-8 md:py-12" aria-labelledby="addons-title">
      <div className="px-4 lg:px-12">
        <h2 id="addons-title" className="font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem]">Make it extra special</h2>
        {tabs.length > 1 ? (
          <div className="mt-4 flex gap-2 overflow-x-auto scrollbar-hide" role="tablist" aria-label="Add-on categories">
            <button type="button" role="tab" aria-selected={active < 0} onClick={() => setActive(-1)} className={chip(active < 0)}>All</button>
            {tabs.map((tab, index) => (
              <button key={tab.path} type="button" role="tab" aria-selected={active === index} onClick={() => setActive(index)} className={chip(active === index)}>{tab.label}</button>
            ))}
          </div>
        ) : null}
        {error ? <p className="mt-3 text-sm text-rose-700" role="alert">{error}</p> : null}
        <div className="mt-6">
          <Rail label="Add-ons">
            {lists === null ? <SkeletonTiles /> : products.map((product) => (
              <Tile key={product.id} product={product} line={lineFor(product)} busy={busySku === product.variants[0]?.sku} onAdd={onAdd} onQuantity={onQuantity} />
            ))}
          </Rail>
        </div>
      </div>
    </section>
  );
}
