'use client';

import { useState } from 'react';
import { addToCart } from '../lib/cart';

export function QuickAdd({ productId, variantSku, currency, title }: { productId: string; variantSku: string; currency: string; title: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  return (
    <button
      type="button"
      aria-label={`Add ${title} to cart`}
      disabled={state === 'busy'}
      className="absolute bottom-2 right-2 z-10 cursor-pointer w-10 h-10 rounded-full bg-white border border-slate-900 text-slate-900 flex items-center justify-center touch-manipulation active:scale-95 transition-transform duration-100 ease-out"
      onClick={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        setState('busy');
        try {
          await addToCart({ productId, variantSku, currency, quantity: 1, personalization: {} });
          setState('done');
          window.dispatchEvent(new Event('gnm-cart-changed'));
        } catch {
          setState('error');
        }
      }}
    >
      {state === 'done' ? '✓' : state === 'error' ? '!' : (
        <svg width="20" height="20" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z" />
        </svg>
      )}
    </button>
  );
}
