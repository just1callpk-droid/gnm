'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MARKETS, MARKET_COOKIE, type MarketCode } from '../lib/market';

/** Location chip / currency button from the captured header, wired to the market cookie. */
export function MarketPicker({ current, variant }: { current: MarketCode; variant: 'location' | 'currency' }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const market = MARKETS[current];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  function choose(code: MarketCode) {
    document.cookie = `${MARKET_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
    setOpen(false);
    router.refresh();
  }

  return (
    <div ref={root} className="relative inline-block">
      {variant === 'location' ? (
        <button
          type="button"
          className="min-w-[154px] h-12 flex items-center gap-2 px-3 py-1.5 cursor-pointer rounded-full bg-slate-100"
          aria-expanded={open}
          aria-label={`Delivering to ${market.label}. Change country`}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="bg-white border border-slate-200 rounded-lg flex items-center justify-center shrink-0 overflow-hidden relative w-[38px] h-7 text-lg">
            {market.flag}
          </span>
          <span className="w-full flex gap-1 justify-between items-center">
            <span className="font-medium text-[14px] leading-[20px]">{market.city}</span>
            <span aria-hidden="true">⌄</span>
          </span>
        </button>
      ) : (
        <button
          type="button"
          className="flex items-center justify-center gap-2 rounded-4xl transition-all cursor-pointer min-w-30 h-12 px-3.5 py-3 border border-slate-200 hover:bg-slate-50 active:scale-95 active:bg-slate-200"
          aria-label="Select currency"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="font-medium truncate text-center text-slate-500 text-[0.875rem] lg:text-base">{market.currency}</span>
          <span aria-hidden="true">⌄</span>
        </button>
      )}
      {open ? (
        <ul className="absolute start-0 top-14 z-100 min-w-[220px] rounded-2xl border border-slate-200 bg-white p-2 shadow-lg" role="listbox">
          {Object.values(MARKETS).map((option) => (
            <li key={option.code}>
              <button
                type="button"
                role="option"
                aria-selected={option.code === current}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm cursor-pointer hover:bg-slate-50 ${option.code === current ? 'font-semibold' : ''}`}
                onClick={() => choose(option.code)}
              >
                <span className="text-lg">{option.flag}</span>
                <span className="flex-1">{option.label}</span>
                <span className="text-slate-500">{option.currency}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
