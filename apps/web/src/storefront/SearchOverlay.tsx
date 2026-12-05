'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { StorefrontProduct } from '../lib/catalog';
import { apiLang, localePath, type Locale } from '../lib/i18n';
import { formatPrice } from '../lib/market';

/** Search: a box in the header that opens the captured storefront's full search overlay. */

export interface SuggestionLink {
  label: string;
  href: string;
}

const IMG = 'https://static-assets-prod.fnp.qa/images/homepage/';
type Tile = { href: string; image: string; label: { en: string; ar: string } };

const TRENDING_SEARCHES: Tile[] = [
  { href: '/gifts/birthday', image: '', label: { en: 'Birthday Gifts', ar: 'هدايا عيد ميلاد' } },
  { href: '/flowers', image: '', label: { en: 'Flowers Delivery', ar: 'توصيل الزهور' } },
  { href: '/cakes/birthday', image: '', label: { en: 'Birthday Cakes', ar: 'كيك عيد ميلاد' } },
  { href: '/premium-gifts', image: '', label: { en: 'Premium Gifts', ar: 'هدايا فاخرة' } },
  { href: '/combos', image: '', label: { en: 'Gift Set', ar: 'مجموعة هدايا' } },
  { href: '/gifts/anniversary', image: '', label: { en: 'Anniversary Gifts', ar: 'هدايا الذكرى السنوية' } },
];

const OCCASIONS: Tile[] = [
  { href: '/gifts/birthday', image: 'cfbf4c87-dfbb-4933-a148-8d9208118ab5.png', label: { en: 'Birthday', ar: 'عيد ميلاد' } },
  { href: '/gifts/anniversary', image: 'a4f2bd53-b0ad-43bc-9283-d501545160eb.png', label: { en: 'Anniversary', ar: 'ذكرى سنوية' } },
  { href: '/gifts/new-born', image: '14fb826b-f7fd-4f2f-85c7-a7eec4d954a9.png', label: { en: 'New Born', ar: 'مولود جديد' } },
  { href: '/gifts/get-well-soon', image: '4090b7f7-aa87-4f6a-b0d3-b7b1287e7713.png', label: { en: 'Get Well', ar: 'تمنيات بالشفاء' } },
  { href: '/gifts/congratulations', image: '9d885778-c8ea-42fa-b819-09ec30eaca0e.png', label: { en: 'Congratulations', ar: 'تهانينا' } },
  { href: '/gifts/miss-you', image: '0bb57747-f576-4a8e-bc13-35b29d001392.png', label: { en: 'Miss You', ar: 'اشتقت إليك' } },
  { href: '/gifts/christmas', image: '1dcee557-3dfc-49c6-bde0-37b6d19ae04d.png', label: { en: 'Christmas', ar: 'عيد الميلاد المجيد' } },
  { href: '/gifts/wedding', image: 'c517c711-28a7-402a-aec4-c83835c3dd8d.png', label: { en: 'Wedding', ar: 'زفاف' } },
];

const CATEGORIES: Tile[] = [
  { href: '/flowers', image: 'af002712-14f7-4dbb-b60f-4c45678864c6.png', label: { en: 'Flowers', ar: 'زهور' } },
  { href: '/cakes', image: '64aa859b-c42c-4f15-a738-979df8de1efa.png', label: { en: 'Cake', ar: 'كيك' } },
  { href: '/combos', image: '6c7ae5f3-517b-4411-aa22-9fb9e408a53b.png', label: { en: 'Gift Set', ar: 'مجموعة هدايا' } },
  { href: '/branded-gifts', image: '56c23a35-7767-4957-b686-39de4ccad800.png', label: { en: 'Brands', ar: 'ماركات' } },
  { href: '/gift-hampers', image: '65b766a4-07d1-4f18-9a2a-98bb12e570f9.png', label: { en: 'Hampers', ar: 'سلال هدايا' } },
  { href: '/plants', image: '72efea8c-57b9-45f4-b840-c41173f8982a.png', label: { en: 'Plants', ar: 'نباتات' } },
  { href: '/balloons', image: 'eab2a7c4-77e6-4875-acb1-bee0c077013f.png', label: { en: 'Balloons', ar: 'بالونات' } },
  { href: '/personalised-gifts', image: 'f988c8f3-a485-414b-8468-42aa695da5e2.png', label: { en: 'Personalised', ar: 'هدايا مخصصة' } },
];

const RELATIONS: Tile[] = [
  { href: '/gifts/for-him', image: 'ed46da9d-e9f0-460d-95f6-1ecc86ec773a.png', label: { en: 'Him', ar: 'له' } },
  { href: '/gifts/for-her', image: 'ea8c6d15-a556-4c5a-be12-9f63d6a89d06.png', label: { en: 'Her', ar: 'لها' } },
  { href: '/gifts/for-mother', image: '6de1af99-e996-4b2b-a33c-56e212963905.png', label: { en: 'Mother', ar: 'الأم' } },
  { href: '/gifts/for-father', image: 'c827660a-5ac9-4224-889d-96ea3d705189.png', label: { en: 'Father', ar: 'الأب' } },
  { href: '/gifts/for-husband', image: '21f27fb0-79e9-4e89-9d79-f609b5469b22.png', label: { en: 'Husband', ar: 'الزوج' } },
  { href: '/gifts/for-wife', image: 'f1ad60a9-fb24-4ec0-bc21-5b80ac24c522.png', label: { en: 'Wife', ar: 'الزوجة' } },
];

const TEXT = {
  en: {
    placeholder: (keyword: string) => `Search '${keyword}' 💐`,
    trendingSearches: 'Trending searches',
    recentSearches: 'Recent searches',
    clear: 'Clear',
    bestsellingGifts: 'Bestselling gifts',
    viewAll: 'View all',
    trendingOccasion: 'Trending occasion',
    trendingCategories: 'Trending categories',
    giftForRelation: 'Gift for relation',
    searchSuggestions: 'Search suggestions',
    relatedProducts: 'Related products',
    cancel: 'Cancel',
    clearSearch: 'Clear search',
    next: 'Next',
    noResultsLead: 'Uh-oh!',
    noResultsBody: (query: string) => `No results for "${query}". Try a different search.`,
    search: 'Search',
  },
  ar: {
    placeholder: (keyword: string) => `ابحث عن '${keyword}' 💐`,
    trendingSearches: 'عمليات البحث الرائجة',
    recentSearches: 'عمليات البحث الأخيرة',
    clear: 'مسح',
    bestsellingGifts: 'الهدايا الأكثر مبيعاً',
    viewAll: 'عرض الكل',
    trendingOccasion: 'المناسبات الرائجة',
    trendingCategories: 'الفئات الرائجة',
    giftForRelation: 'هدايا حسب العلاقة',
    searchSuggestions: 'اقتراحات البحث',
    relatedProducts: 'منتجات ذات صلة',
    cancel: 'إلغاء',
    clearSearch: 'مسح البحث',
    next: 'التالي',
    noResultsLead: 'عذراً!',
    noResultsBody: (query: string) => `لا توجد نتائج لـ "${query}". جرّب بحثاً مختلفاً.`,
    search: 'بحث',
  },
};

const ROTATING = ['anniversary gifts', 'birthday cakes', 'flowers', 'gift hampers', 'red roses'];
const ROTATING_AR = ['هدايا الذكرى السنوية', 'كيك عيد ميلاد', 'زهور', 'سلال هدايا', 'ورد أحمر'];
const RECENT_KEY = 'gnm-recent-searches';
const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

const SEARCH_ICON = 'M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z';
const TREND_ICON = 'M240,56v64a8,8,0,0,1-16,0V75.31l-82.34,82.35a8,8,0,0,1-11.32,0L96,123.31,29.66,189.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0L136,140.69,212.69,64H168a8,8,0,0,1,0-16h64A8,8,0,0,1,240,56Z';
const FLOWER_ICON = 'M210.35,129.36c-.81-.47-1.7-.92-2.62-1.36.92-.44,1.81-.89,2.62-1.36a40,40,0,1,0-40-69.28c-.81.47-1.65,1-2.48,1.59.08-1,.13-2,.13-3a40,40,0,0,0-80,0c0,.94,0,1.94.13,3-.83-.57-1.67-1.12-2.48-1.59a40,40,0,1,0-40,69.28c.81.47,1.7.92,2.62,1.36-.92.44-1.81.89-2.62,1.36a40,40,0,1,0,40,69.28c.81-.47,1.65-1,2.48-1.59-.08,1-.13,2-.13,2.95a40,40,0,0,0,80,0c0-.94-.05-1.94-.13-2.95.83.57,1.67,1.12,2.48,1.59A39.79,39.79,0,0,0,190.29,204a40.43,40.43,0,0,0,10.42-1.38,40,40,0,0,0,9.64-73.28ZM104,128a24,24,0,1,1,24,24A24,24,0,0,1,104,128Zm74.35-56.79a24,24,0,1,1,24,41.57c-6.27,3.63-18.61,6.13-35.16,7.19A40,40,0,0,0,154.53,98.1C163.73,84.28,172.08,74.84,178.35,71.21ZM128,32a24,24,0,0,1,24,24c0,7.24-4,19.19-11.36,34.06a39.81,39.81,0,0,0-25.28,0C108,75.19,104,63.24,104,56A24,24,0,0,1,128,32ZM44.86,80a24,24,0,0,1,32.79-8.79c6.27,3.63,14.62,13.07,23.82,26.89A40,40,0,0,0,88.81,120c-16.55-1-28.89-3.56-35.16-7.18A24,24,0,0,1,44.86,80ZM77.65,184.79a24,24,0,1,1-24-41.57c6.27-3.63,18.61-6.13,35.16-7.19a40,40,0,0,0,12.66,21.87C92.27,171.72,83.92,181.16,77.65,184.79ZM128,224a24,24,0,0,1-24-24c0-7.24,4-19.19,11.36-34.06a39.81,39.81,0,0,0,25.28,0C148,180.81,152,192.76,152,200A24,24,0,0,1,128,224Zm83.14-48a24,24,0,0,1-32.79,8.79c-6.27-3.63-14.62-13.07-23.82-26.89A40,40,0,0,0,167.19,136c16.55,1,28.89,3.56,35.16,7.18A24,24,0,0,1,211.14,176Z';
const CARET = 'M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z';

function Icon({ path, size = 20, className = '' }: { path: string; size?: number; className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} fill="currentColor" viewBox="0 0 256 256" className={className} aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <p className="text-[0.75rem] lg:text-[0.875rem] font-semibold uppercase tracking-[2px] text-slate-500">{children}</p>
      {action}
    </div>
  );
}

/** Horizontal row with the captured storefront's round "next" button. */
function Rail({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="relative">
      <div ref={ref} className="flex gap-4 overflow-x-auto scrollbar-hide scroll-smooth pe-12">
        {children}
      </div>
      <button
        type="button"
        aria-label={label}
        className="hidden md:flex absolute end-0 top-[38%] -translate-y-1/2 w-11 h-11 rounded-full bg-white shadow-md border border-slate-100 items-center justify-center cursor-pointer text-slate-900 active:scale-95 rtl:rotate-180"
        onClick={() => ref.current?.scrollBy({ left: (document.dir === 'rtl' ? -1 : 1) * 320, behavior: 'smooth' })}
      >
        <Icon path={CARET} />
      </button>
    </div>
  );
}

/** Captured tiles have their label drawn in the bottom fifth; that part is cropped and the label set as text. */
function TileLink({ tile, locale, onPick }: { tile: Tile; locale: Locale; onPick: () => void }) {
  return (
    <Link href={localePath(locale, tile.href)} onClick={onPick} className="shrink-0 w-[92px] md:w-[112px] flex flex-col items-center gap-2 touch-manipulation">
      <span className="block w-full aspect-[1/0.76] overflow-hidden rounded-2xl">
        <img src={`${IMG}${tile.image}`} alt="" className="w-full aspect-square object-cover" loading="lazy" decoding="async" />
      </span>
      <span className="text-[0.875rem] md:text-[1.0625rem] text-slate-900 text-center leading-tight line-clamp-1">{tile.label[locale]}</span>
    </Link>
  );
}

function ProductTile({ product, locale, onPick, wide = false }: { product: StorefrontProduct; locale: Locale; onPick: () => void; wide?: boolean }) {
  const variant = product.variants[0];
  const image = (product.media ?? []).slice().sort((a, b) => a.position - b.position)[0];
  return (
    <Link
      href={localePath(locale, `/gift/${product.slug.replaceAll('--', '/')}`)}
      onClick={onPick}
      className={`${wide ? 'min-w-0' : 'shrink-0 w-[120px] md:w-[124px]'} flex flex-col gap-2 touch-manipulation`}
    >
      <span className="block w-full aspect-square overflow-hidden rounded-2xl bg-[#F5F5F0]">
        {image ? <img src={image.sourceUrl} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" /> : null}
      </span>
      <span className={`text-[0.875rem] md:text-[0.9375rem] text-slate-900 leading-snug ${wide ? 'line-clamp-2 min-h-[2.6em]' : 'line-clamp-1'}`}>{product.title}</span>
      {variant ? <span className="text-[0.8125rem] md:text-[0.9375rem] font-semibold text-slate-900">{formatPrice(variant.price.amountMinor, variant.price.currency)}</span> : null}
    </Link>
  );
}

async function fetchJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { 'x-storefront-domain': process.env.NEXT_PUBLIC_STOREFRONT_DOMAIN ?? window.location.hostname },
    signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { data: T }).data;
}

function matchSuggestions(index: SuggestionLink[], query: string): SuggestionLink[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).map((word) => word.replace(/s$/, ''));
  if (words.length === 0) return [];
  return index
    .filter((item) => words.every((word) => item.label.toLowerCase().includes(word)))
    .sort((a, b) => Number(!a.label.toLowerCase().startsWith(words[0]!)) - Number(!b.label.toLowerCase().startsWith(words[0]!)) || a.label.length - b.label.length)
    .slice(0, 7);
}

export function SearchOverlay({ locale = 'en', marketCode, suggestions, compact = false }: { locale?: Locale; marketCode: string; suggestions: SuggestionLink[]; compact?: boolean }) {
  const router = useRouter();
  const text = TEXT[locale];
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [keyword, setKeyword] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [bestsellers, setBestsellers] = useState<StorefrontProduct[] | null>(null);
  const [results, setResults] = useState<{ query: string; products: StorefrontProduct[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const keywords = locale === 'ar' ? ROTATING_AR : ROTATING;
  const trimmed = query.trim();
  const lang = apiLang(locale);
  const langParam = lang ? `&lang=${lang}` : '';

  useEffect(() => {
    const timer = window.setInterval(() => setKeyword((value) => (value + 1) % keywords.length), 2500);
    return () => window.clearInterval(timer);
  }, [keywords.length]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  useEffect(() => {
    if (!open) return;
    try {
      setRecent(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as string[]);
    } catch {
      setRecent([]);
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    window.setTimeout(() => input.current?.focus(), 0);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open || bestsellers) return;
    const controller = new AbortController();
    fetchJson<{ products: StorefrontProduct[] }>(`/storefront/collections/by-path?path=%2Fgifts-bestsellers&limit=12&market=${marketCode}${langParam}`, controller.signal)
      .then((page) => setBestsellers(page.products))
      .catch(() => setBestsellers([]));
    return () => controller.abort();
  }, [open, bestsellers, marketCode, langParam]);

  useEffect(() => {
    if (!trimmed) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchJson<StorefrontProduct[]>(`/storefront/products?q=${encodeURIComponent(trimmed)}&limit=8&market=${marketCode}${langParam}`, controller.signal)
        .then((products) => setResults({ query: trimmed, products }))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, marketCode, langParam]);

  const remember = (value: string) => {
    const next = [value, ...recent.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 6);
    setRecent(next);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };
  const submit = (value: string) => {
    const clean = value.trim().slice(0, 100);
    if (!clean) return;
    remember(clean);
    close();
    router.push(`${localePath(locale, '/search')}?q=${encodeURIComponent(clean)}`);
  };
  const suggested = matchSuggestions(suggestions, trimmed);
  const showResults = Boolean(trimmed);

  const trigger = (
    <div className={`relative flex items-center justify-center ${compact ? 'w-full' : 'min-w-[260px] w-[60%]'}`}>
      <span className="pointer-events-none absolute rounded-full start-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center z-10 bg-lime-600 w-9 h-9 text-white">
        <Icon path={SEARCH_ICON} size={18} />
      </span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full h-12 ps-12 pe-4 rounded-full text-sm text-slate-500 text-start bg-white border border-slate-300 cursor-text touch-manipulation truncate"
      >
        {text.placeholder(keywords[keyword]!)}
      </button>
    </div>
  );

  return (
    <>
      {trigger}
      {open ? (
        <div className="fixed inset-0 flex flex-col" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label={text.search}>
          <div className="bg-white max-h-full md:max-h-[85vh] h-full md:h-auto overflow-y-auto overscroll-contain">
            <div className="max-w-[1440px] mx-auto px-4 md:px-12 pt-3 md:pt-6 pb-8 md:pb-12">
              <div className="flex items-center gap-3 md:gap-10">
                <Link href={localePath(locale, '/')} onClick={close} aria-label="Go to homepage" className="hidden md:block shrink-0 w-[160px]">
                  <img src="/gnm-logo.png" alt="giftsnmoments" width={110} height={53} />
                </Link>
                <form
                  role="search"
                  className="relative flex-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submit(query);
                  }}
                >
                  <button type="submit" aria-label={text.search} className="absolute start-1.5 md:start-2 top-1/2 -translate-y-1/2 w-9 h-9 md:w-12 md:h-12 rounded-full bg-lime-600 text-white flex items-center justify-center cursor-pointer">
                    <Icon path={SEARCH_ICON} size={20} />
                  </button>
                  <input
                    ref={input}
                    type="search"
                    enterKeyHint="search"
                    maxLength={100}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={text.placeholder(keywords[keyword]!)}
                    aria-label={text.search}
                    className="w-full h-12 md:h-16 ps-12 md:ps-[4.25rem] pe-12 rounded-full text-[0.9375rem] md:text-[1.0625rem] text-slate-900 placeholder-slate-500 outline-none border border-[#E9EBC2] focus:border-lime-600 [&::-webkit-search-cancel-button]:appearance-none"
                    style={{ background: 'linear-gradient(90deg, #FBFCEF 0%, #F4F6D2 100%)' }}
                  />
                  {query ? (
                    <button type="button" aria-label={text.clearSearch} onClick={() => { setQuery(''); input.current?.focus(); }} className="absolute end-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center cursor-pointer text-slate-500">
                      <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z" /></svg>
                    </button>
                  ) : null}
                </form>
                <button type="button" onClick={close} className="shrink-0 min-h-11 px-2 md:px-6 text-[0.9375rem] md:text-[1.125rem] text-slate-900 cursor-pointer touch-manipulation">
                  {text.cancel}
                </button>
              </div>

              <div className="md:ps-[200px] mt-6 md:mt-12">
                {!showResults ? (
                  <div className="grid gap-8 md:gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                    <div className="flex flex-col gap-8 md:gap-12 min-w-0">
                      {recent.length ? (
                        <section>
                          <SectionTitle
                            action={
                              <button type="button" className="text-sm text-lime-600 cursor-pointer min-h-11 px-2" onClick={() => { setRecent([]); window.localStorage.removeItem(RECENT_KEY); }}>
                                {text.clear}
                              </button>
                            }
                          >
                            {text.recentSearches}
                          </SectionTitle>
                          <div className="flex flex-wrap gap-3">
                            {recent.map((item) => (
                              <button key={item} type="button" onClick={() => submit(item)} className="inline-flex items-center gap-2 h-11 px-4 rounded-full border border-slate-300 text-[0.9375rem] md:text-[1.0625rem] text-slate-900 cursor-pointer touch-manipulation">
                                <Icon path={SEARCH_ICON} size={16} className="text-slate-500" />
                                {item}
                              </button>
                            ))}
                          </div>
                        </section>
                      ) : null}
                      <section>
                        <SectionTitle>{text.trendingSearches}</SectionTitle>
                        <div className="flex flex-wrap gap-3 md:gap-4">
                          {TRENDING_SEARCHES.map((item) => (
                            <Link key={item.href} href={localePath(locale, item.href)} onClick={() => { remember(item.label[locale]); close(); }} className="inline-flex items-center gap-2 h-11 md:h-14 px-4 md:px-5 rounded-full border border-slate-300 text-[0.9375rem] md:text-[1.0625rem] text-slate-900 touch-manipulation hover:bg-slate-50">
                              <Icon path={TREND_ICON} size={20} className="text-slate-600" />
                              {item.label[locale]}
                            </Link>
                          ))}
                        </div>
                      </section>
                      <section>
                        <SectionTitle
                          action={
                            <Link href={localePath(locale, '/gifts-bestsellers')} onClick={close} className="text-[0.9375rem] md:text-[1.0625rem] text-slate-900 min-h-11 inline-flex items-center px-1">
                              {text.viewAll}
                            </Link>
                          }
                        >
                          {text.bestsellingGifts}
                        </SectionTitle>
                        <Rail label={text.next}>
                          {bestsellers === null
                            ? Array.from({ length: 4 }, (_, index) => (
                                <div key={index} className="shrink-0 w-[124px] flex flex-col gap-2 animate-pulse">
                                  <div className="aspect-square rounded-2xl bg-slate-200" />
                                  <div className="h-4 rounded bg-slate-200" />
                                  <div className="h-4 w-1/2 rounded bg-slate-200" />
                                </div>
                              ))
                            : bestsellers.map((product) => <ProductTile key={product.id} product={product} locale={locale} onPick={close} />)}
                        </Rail>
                      </section>
                    </div>
                    <div className="flex flex-col gap-8 md:gap-10 min-w-0">
                      {[
                        { title: text.trendingOccasion, tiles: OCCASIONS },
                        { title: text.trendingCategories, tiles: CATEGORIES },
                        { title: text.giftForRelation, tiles: RELATIONS },
                      ].map((section) => (
                        <section key={section.title}>
                          <SectionTitle>{section.title}</SectionTitle>
                          <Rail label={text.next}>
                            {section.tiles.map((tile) => <TileLink key={tile.href} tile={tile} locale={locale} onPick={close} />)}
                          </Rail>
                        </section>
                      ))}
                    </div>
                  </div>
                ) : loading || results?.query !== trimmed ? (
                  <div className="grid gap-8 md:gap-16 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] animate-pulse" aria-busy="true">
                    <div className="flex flex-col gap-4">
                      <div className="h-7 w-56 rounded bg-slate-200" />
                      {Array.from({ length: 8 }, (_, index) => (
                        <div key={index} className="flex gap-3">
                          <div className="w-6 h-6 rounded bg-slate-200" />
                          <div className="h-6 flex-1 rounded bg-slate-200" />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-col gap-4">
                      <div className="h-7 w-56 rounded bg-slate-200" />
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                        {Array.from({ length: 8 }, (_, index) => (
                          <div key={index} className="flex flex-col gap-2">
                            <div className="aspect-square rounded-2xl bg-slate-200" />
                            <div className="h-5 rounded bg-slate-200" />
                            <div className="h-5 w-1/2 rounded bg-slate-200" />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-8 md:gap-16 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                    <section className="min-w-0">
                      <SectionTitle>{text.searchSuggestions}</SectionTitle>
                      <ul className="flex flex-col gap-2">
                        {suggested.map((item) => (
                          <li key={item.href}>
                            <Link href={localePath(locale, item.href)} onClick={() => { remember(item.label); close(); }} className="flex items-center gap-4 min-h-[52px] py-1 text-[1rem] md:text-[1.25rem] text-slate-900 touch-manipulation hover:text-lime-800">
                              <span className="w-10 h-10 shrink-0 rounded-xl bg-slate-50 flex items-center justify-center text-slate-500"><Icon path={FLOWER_ICON} size={20} /></span>
                              {item.label}
                            </Link>
                          </li>
                        ))}
                        <li>
                          <button type="button" onClick={() => submit(trimmed)} className="w-full flex items-center gap-4 min-h-[52px] py-1 text-[1rem] md:text-[1.25rem] text-slate-900 text-start cursor-pointer touch-manipulation hover:text-lime-800">
                            <span className="w-10 h-10 shrink-0 rounded-xl bg-slate-50 flex items-center justify-center text-slate-500"><Icon path={SEARCH_ICON} size={20} /></span>
                            {trimmed}
                          </button>
                        </li>
                      </ul>
                    </section>
                    <section className="min-w-0">
                      <SectionTitle>{text.relatedProducts}</SectionTitle>
                      {results.products.length ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-5 gap-y-8">
                          {results.products.map((product) => (
                            <ProductTile key={product.id} product={product} locale={locale} onPick={close} wide />
                          ))}
                        </div>
                      ) : (
                        <p className="text-slate-600">
                          <span className="font-semibold text-slate-900">{text.noResultsLead}</span> {text.noResultsBody(trimmed)}
                        </p>
                      )}
                    </section>
                  </div>
                )}
              </div>
            </div>
          </div>
          <button type="button" aria-label={text.cancel} onClick={close} className="hidden md:block flex-1 bg-black/50 cursor-default" />
        </div>
      ) : null}
    </>
  );
}
