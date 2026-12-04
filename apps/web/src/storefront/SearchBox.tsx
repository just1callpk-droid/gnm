'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { localePath, t, type Locale } from '../lib/i18n';

export function SearchBox({ compact = false, locale = 'en' }: { compact?: boolean; locale?: Locale }) {
  const router = useRouter();
  const text = t(locale);
  const [query, setQuery] = useState('');
  return (
    <form
      role="search"
      className={`relative flex items-center justify-center transition-all ${compact ? 'w-full' : 'min-w-[260px] w-[60%]'}`}
      onSubmit={(event) => {
        event.preventDefault();
        const value = query.trim();
        if (value) router.push(`${localePath(locale, '/search')}?q=${encodeURIComponent(value)}`);
      }}
    >
      <button
        type="submit"
        aria-label={text.search}
        className="cursor-pointer absolute rounded-full start-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center z-10 bg-lime-600 w-9 h-9 text-white"
      >
        <svg width="18" height="18" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z" />
        </svg>
      </button>
      <input
        type="search"
        maxLength={100}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label={text.searchPlaceholder}
        placeholder={text.searchPlaceholder}
        className="w-full h-12 py-4 ps-12 pe-4 rounded-full text-sm text-slate-900 placeholder-slate-500 focus:outline-none text-start bg-white border border-slate-300 focus:ring-2 focus:ring-lime-200 focus:border-lime-200"
      />
    </form>
  );
}
