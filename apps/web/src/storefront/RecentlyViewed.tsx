'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatPrice } from '../lib/market';
import { Rail } from './checkout/CartRails';

const KEY = 'gnm-recently-viewed';
const MAX = 12;

interface Viewed {
  slug: string;
  title: string;
  image?: string;
  amountMinor: number;
  currency: string;
}

function read(): Viewed[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(value) ? (value as Viewed[]).filter((item) => item && typeof item.slug === 'string') : [];
  } catch {
    return [];
  }
}

/** Records this product in the shopper's history and shows the other products they looked at, newest first. */
export function RecentlyViewed({ current, heading }: { current: Viewed; heading: string }) {
  const [items, setItems] = useState<Viewed[]>([]);
  useEffect(() => {
    const previous = read().filter((item) => item.slug !== current.slug);
    try {
      localStorage.setItem(KEY, JSON.stringify([current, ...previous].slice(0, MAX)));
    } catch {
      /* storage full or disabled */
    }
    // Show only items priced in the shopper's current currency.
    setItems(previous.filter((item) => item.currency === current.currency));
  }, [current]);
  if (!items.length) return null;
  return (
    <section className="px-4 lg:px-12 pb-12" aria-labelledby="recent-title">
      <h2 id="recent-title" className="mb-6 font-semibold text-slate-900 text-[1.375rem] lg:text-[1.75rem]">{heading}</h2>
      <Rail label={heading}>
        {items.map((item) => (
          <Link key={item.slug} href={`/gift/${item.slug.replaceAll('--', '/')}`} className="snap-start shrink-0 w-[150px] sm:w-[170px] md:w-[184px]">
            <div className="aspect-square rounded-xl border border-slate-200 bg-[#F5F5F0] overflow-hidden">
              {item.image ? <img src={item.image} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : null}
            </div>
            <p className="mt-2 text-[0.9375rem] text-slate-900 truncate">{item.title}</p>
            <p className="mt-1 text-[0.9375rem] font-semibold text-slate-900">{formatPrice(item.amountMinor, item.currency)}</p>
          </Link>
        ))}
      </Rail>
    </section>
  );
}
