'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadCart } from '../lib/cart';

export function CartButton() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const refresh = () => {
      loadCart()
        .then((cart) => setCount(cart?.lines.reduce((sum, line) => sum + line.quantity, 0) ?? 0))
        .catch(() => setCount(0));
    };
    refresh();
    window.addEventListener('gnm-cart-changed', refresh);
    return () => window.removeEventListener('gnm-cart-changed', refresh);
  }, []);
  return (
    <Link
      href="/cart"
      aria-label={count ? `Cart, ${count} items` : 'Cart'}
      className="relative inline-flex items-center justify-center shrink-0 border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 w-12 h-12 p-3 rounded-full"
    >
      <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
        <path d="M216,64H176a48,48,0,0,0-96,0H40A16,16,0,0,0,24,80V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64ZM128,32a32,32,0,0,1,32,32H96A32,32,0,0,1,128,32Zm88,168H40V80H80V96a8,8,0,0,0,16,0V80h64V96a8,8,0,0,0,16,0V80h40Z" />
      </svg>
      {count ? (
        <span className="absolute -top-1 -end-1 min-w-5 h-5 rounded-full bg-lime-600 px-1 text-[11px] font-semibold leading-5 text-white text-center">
          {count}
        </span>
      ) : null}
    </Link>
  );
}

export function AccountButton() {
  return (
    <Link
      href="/account"
      aria-label="My account"
      className="relative inline-flex items-center justify-center shrink-0 border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 w-12 h-12 p-3 rounded-full"
    >
      <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
        <path d="M230.92,212c-15.23-26.33-38.7-45.21-66.09-54.16a72,72,0,1,0-73.66,0C63.78,166.78,40.31,185.66,25.08,212a8,8,0,1,0,13.85,8c18.84-32.56,52.14-52,89.07-52s70.23,19.44,89.07,52a8,8,0,1,0,13.85-8ZM72,96a56,56,0,1,1,56,56A56.06,56.06,0,0,1,72,96Z" />
      </svg>
    </Link>
  );
}
