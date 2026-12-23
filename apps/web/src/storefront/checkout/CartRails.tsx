'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CartLine } from '../../lib/cart';
import type { StorefrontProduct } from '../../lib/catalog';
import { formatPrice } from '../../lib/market';
import { Icon } from './ui';

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export async function collection(path: string, marketCode: string, limit: number, signal: AbortSignal): Promise<StorefrontProduct[]> {
  const response = await fetch(`${apiUrl}/storefront/collections/by-path?path=${encodeURIComponent(path)}&limit=${limit}&market=${marketCode}`, {
    headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? window.location.hostname },
    signal,
  });
  if (!response.ok) return [];
  return ((await response.json()) as { data: { products: StorefrontProduct[] } }).data.products;
}

/** Add-on collections mixed into "Make it extra special", in fnp's order: balloons, cards, chocolates. */
const ADD_ON_PATHS = ['/balloons', '/greeting-cards', '/chocolates'];

function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let index = 0; lists.some((list) => index < list.length); index += 1) {
    for (const list of lists) if (index < list.length) out.push(list[index]!);
  }
  return out;
}

export const productHref = (slug: string) => `/gift/${slug.replaceAll('--', '/')}`;
export const needsInput = (product: StorefrontProduct) => (product.personalizationFields ?? []).some((field) => field.required);

export function Rail({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState({ start: 0, size: 1 });
  const update = () => {
    const node = ref.current;
    if (!node || node.scrollWidth <= node.clientWidth) return setProgress({ start: 0, size: 1 });
    setProgress({ start: node.scrollLeft / node.scrollWidth, size: node.clientWidth / node.scrollWidth });
  };
  useEffect(update, [children]);
  const scroll = (direction: 1 | -1) => ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const atEnd = progress.start + progress.size >= 0.999;
  return (
    <div className="relative">
      <div ref={ref} onScroll={update} aria-label={label} className="flex gap-3 md:gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </div>
      {progress.start > 0.001 ? (
        <button type="button" aria-label="Previous" onClick={() => scroll(-1)} className="hidden md:flex absolute start-1 top-[72px] w-11 h-11 rounded-full bg-white shadow-md items-center justify-center cursor-pointer"><Icon name="right" size={22} className="rotate-180" /></button>
      ) : null}
      {!atEnd ? (
        <button type="button" aria-label="Next" onClick={() => scroll(1)} className="hidden md:flex absolute end-1 top-[72px] w-11 h-11 rounded-full bg-white shadow-md items-center justify-center cursor-pointer"><Icon name="right" size={22} /></button>
      ) : null}
      {progress.size < 1 ? (
        <div className="mx-auto mt-4 h-1 w-1/2 rounded-full bg-slate-200 relative overflow-hidden" aria-hidden="true">
          <span className="absolute inset-y-0 rounded-full bg-slate-600" style={{ left: `${progress.start * 100}%`, width: `${progress.size * 100}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function Tile({
  product,
  line,
  busy,
  onAdd,
  onQuantity,
}: {
  product: StorefrontProduct;
  line: CartLine | undefined;
  busy: boolean;
  onAdd: (product: StorefrontProduct) => void;
  onQuantity: (line: CartLine, quantity: number) => void;
}) {
  const variant = product.variants[0];
  const image = product.media?.[0]?.sourceUrl;
  if (!variant) return null;
  return (
    <div className="snap-start shrink-0 w-[150px] sm:w-[170px] md:w-[184px]">
      <div className="relative aspect-square rounded-xl border border-slate-200 bg-white overflow-hidden">
        <Link href={productHref(product.slug)} aria-label={product.title} className="block w-full h-full">
          {image ? <img src={image} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : null}
        </Link>
        <div className="absolute bottom-2 end-2">
          {needsInput(product) ? (
            <Link href={productHref(product.slug)} className="min-h-10 inline-flex items-center rounded-full border border-slate-900 bg-white px-3 text-[0.875rem] text-slate-900">Customize</Link>
          ) : line ? (
            <span className="min-h-10 inline-flex items-center rounded-full border border-slate-900 bg-white">
              <button type="button" disabled={busy} aria-label={`One less ${product.title}`} onClick={() => onQuantity(line, line.quantity - 1)} className="w-10 h-10 flex items-center justify-center cursor-pointer disabled:opacity-50"><Icon name="minus" size={18} /></button>
              <span className="min-w-4 text-center text-[0.9375rem]" aria-live="polite">{line.quantity}</span>
              <button type="button" disabled={busy || line.quantity >= 99} aria-label={`One more ${product.title}`} onClick={() => onQuantity(line, line.quantity + 1)} className="w-10 h-10 flex items-center justify-center cursor-pointer disabled:opacity-50"><Icon name="plus" size={18} /></button>
            </span>
          ) : (
            <button type="button" disabled={busy} aria-label={`Add ${product.title}`} onClick={() => onAdd(product)} className="w-10 h-10 rounded-full border border-slate-900 bg-white flex items-center justify-center cursor-pointer touch-manipulation disabled:opacity-50">
              <Icon name="plus" size={20} />
            </button>
          )}
        </div>
      </div>
      <Link href={productHref(product.slug)} className="mt-2 block text-[0.9375rem] text-slate-900 truncate">{product.title}</Link>
      <p className="mt-1 text-[0.9375rem] font-semibold text-slate-900">{formatPrice(variant.price.amountMinor, variant.price.currency)}</p>
    </div>
  );
}

export function SkeletonTiles() {
  return (
    <>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="shrink-0 w-[150px] sm:w-[170px] md:w-[184px]">
          <div className="aspect-square rounded-xl bg-slate-100 animate-pulse" />
          <div className="mt-2 h-4 w-3/4 rounded bg-slate-100 animate-pulse" />
          <div className="mt-2 h-4 w-1/3 rounded bg-slate-100 animate-pulse" />
        </div>
      ))}
    </>
  );
}

/** "Make it extra special" add-ons and "Shop from Bestsellers", both with + to add straight to the bag. */
export function CartRails({
  marketCode,
  lines,
  busySku,
  onAdd,
  onQuantity,
}: {
  marketCode: string;
  lines: CartLine[];
  busySku: string | null;
  onAdd: (product: StorefrontProduct) => void;
  onQuantity: (line: CartLine, quantity: number) => void;
}) {
  const [addOns, setAddOns] = useState<StorefrontProduct[] | null>(null);
  const [bestsellers, setBestsellers] = useState<StorefrontProduct[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // A cancelled request (unmount, market change) must not hide the rails.
    const failed = (set: (value: StorefrontProduct[]) => void) => () => {
      if (!controller.signal.aborted) set([]);
    };
    Promise.all(ADD_ON_PATHS.map((path) => collection(path, marketCode, 8, controller.signal)))
      .then((lists) => setAddOns(interleave(lists.map((list) => list.filter((product) => !needsInput(product)))).slice(0, 16)))
      .catch(failed(setAddOns));
    collection('/gifts-bestsellers', marketCode, 16, controller.signal).then(setBestsellers).catch(failed(setBestsellers));
    return () => controller.abort();
  }, [marketCode]);

  const lineFor = (product: StorefrontProduct) => lines.find((line) => line.productId === product.id && line.variantSku === product.variants[0]?.sku);
  const tile = (product: StorefrontProduct) => (
    <Tile key={product.id} product={product} line={lineFor(product)} busy={busySku === product.variants[0]?.sku} onAdd={onAdd} onQuantity={onQuantity} />
  );

  return (
    <>
      {addOns === null || addOns.length ? (
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="relative bg-gradient-to-b from-orange-50 to-amber-50/40 px-4 md:px-5 pt-5 pb-4 border-b-2 border-rose-300">
            <h2 className="text-[1.375rem] md:text-[1.625rem] font-semibold text-slate-900">Make it extra special</h2>
            <span className="absolute left-1/2 -bottom-[13px] -translate-x-1/2 text-[1.375rem] leading-none text-rose-500" aria-hidden="true">🎀</span>
          </div>
          <div className="px-4 md:px-5 pt-6 pb-6">
            <Rail label="Add-ons">{addOns === null ? <SkeletonTiles /> : addOns.map(tile)}</Rail>
          </div>
        </section>
      ) : null}
      {bestsellers === null || bestsellers.length ? (
        <section className="rounded-2xl border border-slate-200 bg-white px-4 md:px-5 pt-6 pb-6">
          <h2 className="mb-5 text-[1.375rem] md:text-[1.625rem] font-semibold text-slate-900">Shop from Bestsellers</h2>
          <Rail label="Bestsellers">{bestsellers === null ? <SkeletonTiles /> : bestsellers.map(tile)}</Rail>
        </section>
      ) : null}
    </>
  );
}
