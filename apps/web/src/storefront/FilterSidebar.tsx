'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import type { FacetGroup, FacetId, FacetOption, SortOption } from '@gnm/shared';

/** Labels the server passes in (see lib/i18n.ts), so this client bundle carries no string tables. */
export interface FilterLabels {
  sortBy: string;
  filters: string;
  filter: string;
  sort: string;
  showLess: string;
  more: string;
  close: string;
  showResults: string;
  sortOptions: Record<SortOption, string>;
  facetLabels: Record<FacetId, string>;
}

export interface FilterSidebarProps {
  groups: FacetGroup[];
  sort: SortOption;
  /** Listing path without query, e.g. "/red-velvet-cakes". */
  basePath: string;
  /** Current filter and sort parameters (no page). */
  query: Array<[string, string]>;
  /** Query parameter per facet. */
  params: Record<FacetId, string>;
  currency: string;
  total: number;
  labels: FilterLabels;
}

const SORTS: SortOption[] = ['relevance', 'price_low', 'price_high', 'newest'];
/** The captured sidebar opens these sections and shows two options before "+N more". */
const OPEN_BY_DEFAULT = new Set<FacetId>(['category_hierarchy', 'price', 'OCCASION']);
const VISIBLE_OPTIONS = 2;

const CARET = 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z';
const CHECK = 'M232.49,80.49l-128,128a12,12,0,0,1-17,0l-56-56a12,12,0,1,1,17-17L96,183,215.51,63.51a12,12,0,0,1,17,17Z';

function useListingNavigation(basePath: string, query: Array<[string, string]>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (update: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(query);
    update(params);
    params.delete('page');
    const search = params.toString();
    startTransition(() => router.push(search ? `${basePath}?${search}` : basePath, { scroll: false }));
  };
  return { pending, go };
}

function Caret({ open }: { open: boolean }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256" className={`transition-transform duration-300 ease-in-out ${open ? 'rotate-180' : ''}`} aria-hidden="true">
      <path d={CARET} />
    </svg>
  );
}

function Check({ checked, round = false }: { checked: boolean; round?: boolean }) {
  return (
    <span className="relative inline-flex items-center justify-center cursor-pointer shrink-0">
      <span
        aria-hidden="true"
        className={`m-0 ${round ? 'rounded-full' : 'rounded-sm'} cursor-pointer appearance-none outline-none transition-all ${checked ? 'bg-lime-700' : 'bg-transparent border border-slate-300'}`}
        style={{ width: 20, height: 20, display: 'inline-block' }}
      />
      {checked ? (
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="white" viewBox="0 0 256 256" className="absolute pointer-events-none" aria-hidden="true">
          <path d={CHECK} />
        </svg>
      ) : null}
    </span>
  );
}

function Collapse({ open, children, clip = true }: { open: boolean; children: ReactNode; clip?: boolean | undefined }) {
  return (
    <div className={`grid transition-all duration-300 ease-in-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
      <div className={clip || !open ? 'overflow-hidden' : ''}>{children}</div>
    </div>
  );
}

function OptionRow({ option, onToggle, top = false }: { option: FacetOption; onToggle: () => void; top?: boolean }) {
  const text = top
    ? 'flex justify-between text-[0.75rem] lg:text-[0.875rem] xl:text-[0.875rem] 2xl:text-[0.875rem] text-slate-600 leading-6 md:leading-6 lg:leading-5 xl:leading-5.5 2xl:leading-6 tracking-[0px] cursor-pointer'
    : 'flex justify-between text-[0.75rem] lg:text-[0.875rem] xl:text-[0.875rem] 2xl:text-[0.875rem] text-slate-600 leading-6 md:leading-6 lg:leading-[20px] xl:leading-[22px] 2xl:leading-[24px] tracking-[0px] font-normal text-start ps-3 cursor-pointer';
  return (
    <label className={text}>
      <span>
        {option.label}
        <span className="text-slate-400 ms-1">({option.count})</span>
      </span>
      <input type="checkbox" className="sr-only" checked={option.selected} onChange={onToggle} />
      <Check checked={option.selected} />
    </label>
  );
}

/** First options plus any selected ones, then "+N more" / "Show less". */
function OptionList({ options, labels, render, indent = true }: { options: FacetOption[]; labels: FilterLabels; render: (option: FacetOption) => ReactNode; indent?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? options : options.filter((option, index) => index < VISIBLE_OPTIONS || option.selected);
  const hidden = options.length - shown.length;
  return (
    <>
      {shown.map(render)}
      {hidden > 0 || expanded ? (
        <button
          type="button"
          className={`cursor-pointer text-sm w-full text-start text-lime-600 transition-colors ${indent ? 'ps-3' : ''}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? labels.showLess : labels.more.replace('{count}', String(hidden))}
        </button>
      ) : null}
    </>
  );
}

function PriceRange({ group, currency, onCommit }: { group: FacetGroup; currency: string; onCommit: (min: number, max: number) => void }) {
  const range = group.range!;
  const [low, setLow] = useState(range.selectedMin);
  const [high, setHigh] = useState(range.selectedMax);
  useEffect(() => {
    setLow(range.selectedMin);
    setHigh(range.selectedMax);
  }, [range.selectedMin, range.selectedMax]);
  const span = Math.max(1, range.max - range.min);
  const percent = (value: number) => ((value - range.min) / span) * 100;
  const peak = Math.max(1, ...(group.histogram ?? []).map((bucket) => bucket.count));
  const commit = () => {
    if (low !== range.selectedMin || high !== range.selectedMax) onCommit(low, high);
  };
  const thumb = 'pointer-events-none absolute inset-0 w-full h-6 -top-2.5 m-0 appearance-none bg-transparent opacity-0 [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:cursor-grab [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:cursor-grab';
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-4 w-[204px] relative">
        <div className="flex flex-col px-3">
          <div className="flex items-end gap-px h-15 w-full" dir="ltr">
            {(group.histogram ?? []).map((bucket) => {
              const inside = bucket.max >= low && bucket.min <= high;
              return (
                <div key={bucket.min} className="flex-1 relative" style={{ height: `${(bucket.count / peak) * 100}%`, minHeight: 0 }} title={`${currency} ${bucket.min} - ${bucket.max}: ${bucket.count}`}>
                  <div className={`w-full h-full transition-colors duration-150 cursor-help ${inside ? 'bg-lime-600' : 'bg-[#5EA5001F]'}`} />
                </div>
              );
            })}
          </div>
          <div className="relative w-full pt-0 pb-2" dir="ltr">
            <div className="relative h-1 bg-[#5EA5001F] rounded-full">
              <div className="absolute h-1 bg-lime-600 rounded-full" style={{ left: `${percent(low)}%`, width: `${percent(high) - percent(low)}%` }} />
            </div>
            <div className="absolute top-1/2 -translate-y-1/2 w-6 h-6 border rounded-full border-slate-200 bg-white shadow-xs pointer-events-none" style={{ left: `calc(${percent(low)}% - 12px)`, zIndex: 10 }} />
            <div className="absolute top-1/2 -translate-y-1/2 w-6 h-6 border rounded-full border-slate-200 bg-white shadow-xs pointer-events-none" style={{ left: `calc(${percent(high)}% - 12px)`, zIndex: 10 }} />
            <input
              type="range"
              aria-label={`Minimum price, ${currency}`}
              min={range.min}
              max={range.max}
              value={low}
              onChange={(event) => setLow(Math.min(Number(event.target.value), high))}
              onPointerUp={commit}
              onKeyUp={commit}
              onTouchEnd={commit}
              className={thumb}
              style={{ zIndex: low > range.max - span / 10 ? 22 : 20 }}
            />
            <input
              type="range"
              aria-label={`Maximum price, ${currency}`}
              min={range.min}
              max={range.max}
              value={high}
              onChange={(event) => setHigh(Math.max(Number(event.target.value), low))}
              onPointerUp={commit}
              onKeyUp={commit}
              onTouchEnd={commit}
              className={thumb}
              style={{ zIndex: 21 }}
            />
          </div>
        </div>
        <div className="flex items-center justify-between" dir="ltr">
          <div className="relative font-medium text-sm leading-5 tracking-[-0.1px] text-slate-400 px-1">{currency} {low}</div>
          <div className="relative font-medium text-sm leading-5 tracking-[-0.1px] text-slate-400 px-1">{currency} {high}</div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, defaultOpen, children, clip }: { title: string; defaultOpen: boolean; children: ReactNode; clip?: boolean | undefined }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-3 pe-6">
      <button type="button" className="w-full flex justify-between items-center cursor-pointer" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span className="text-[0.875rem] lg:text-[1rem] xl:text-[1rem] 2xl:text-[1rem] text-slate-900 font-medium leading-6 md:leading-6 lg:leading-[22px] xl:leading-[22px] 2xl:leading-[24px] tracking-normal text-start">{title}</span>
        <Caret open={open} />
      </button>
      <Collapse open={open} clip={clip}>
        <div className="flex flex-col gap-3">{children}</div>
      </Collapse>
    </div>
  );
}

function FilterPanel({ groups, sort, basePath, query, params, currency, labels, onNavigate }: FilterSidebarProps & { onNavigate?: () => void }) {
  const { pending, go } = useListingNavigation(basePath, query);
  const [sortOpen, setSortOpen] = useState(false);
  const navigate = (update: (search: URLSearchParams) => void) => {
    go(update);
    onNavigate?.();
  };
  const toggle = (facet: FacetId, value: string) =>
    navigate((search) => {
      const key = params[facet];
      const current = search.getAll(key);
      search.delete(key);
      const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
      for (const item of next) search.append(key, item);
    });

  return (
    <div className={`flex flex-col gap-4 transition-opacity ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
      <div className="relative space-y-3 text-start pe-6">
        <button type="button" className="w-full flex justify-between items-center cursor-pointer" aria-expanded={sortOpen} onClick={() => setSortOpen((value) => !value)}>
          <p className="text-[0.875rem] lg:text-[1rem] xl:text-[1rem] 2xl:text-[1rem] font-medium leading-[22px] md:leading-[22px] lg:leading-[24px] xl:leading-[24px] 2xl:leading-[26px] tracking-tight text-slate-900">{labels.sortBy}</p>
          <Caret open={sortOpen} />
        </button>
        <Collapse open={sortOpen}>
          <div className="flex flex-col gap-3" role="radiogroup" aria-label={labels.sortBy}>
            {SORTS.map((option) => (
              <label key={option} className="flex justify-between items-center cursor-pointer">
                <span className="text-[0.875rem] md:text-[0.875rem] lg:text-[0.9375rem] xl:text-[1rem] 2xl:text-[1.0625rem] leading-6 md:leading-6 lg:leading-[20px] xl:leading-[22px] 2xl:leading-[24px] tracking-[0px] font-normal text-slate-600">{labels.sortOptions[option]}</span>
                <input
                  type="radio"
                  name="sort"
                  className="sr-only"
                  checked={sort === option}
                  onChange={() =>
                    navigate((search) => {
                      if (option === 'relevance') search.delete('sort');
                      else search.set('sort', option);
                    })
                  }
                />
                <Check checked={sort === option} round />
              </label>
            ))}
          </div>
        </Collapse>
        {!sortOpen ? (
          <div className="flex justify-between text-[0.875rem] text-slate-600 leading-[22px] tracking-[0px] font-normal text-start transition-all duration-75 opacity-100">{labels.sortOptions[sort]}</div>
        ) : null}
      </div>
      <div className="h-px bg-slate-200 rounded-2xl" />
      <div className="flex flex-col gap-4 text-start">
        <div className="flex justify-between items-center pe-6">
          <p className="w-full py-2 text-[0.875rem] lg:text-[1rem] xl:text-[1rem] 2xl:text-[1rem] font-medium leading-[22px] md:leading-[22px] lg:leading-[24px] xl:leading-[24px] 2xl:leading-[26px] tracking-tight">{labels.filters}</p>
        </div>
        <div className="h-px bg-slate-200 rounded-2xl" />
        {groups.map((group) => {
          const title = labels.facetLabels[group.id];
          if (group.type === 'range' && group.range) {
            return (
              <Section key={group.id} title={title} defaultOpen={OPEN_BY_DEFAULT.has(group.id)} clip={false}>
                <PriceRange
                  group={group}
                  currency={currency}
                  onCommit={(min, max) =>
                    navigate((search) => {
                      if (min <= group.range!.min && max >= group.range!.max) search.delete(params.price);
                      else search.set(params.price, `${min}-${max}`);
                    })
                  }
                />
              </Section>
            );
          }
          if (group.type === 'hierarchical') {
            return (
              <Section key={group.id} title={title} defaultOpen={OPEN_BY_DEFAULT.has(group.id)}>
                <OptionList
                  options={group.options}
                  labels={labels}
                  indent={false}
                  render={(parent) => (
                    <div key={parent.value} className="flex flex-col gap-2">
                      <OptionRow option={parent} top onToggle={() => toggle(group.id, parent.value)} />
                      {parent.children?.length ? (
                        <div className="flex flex-col gap-2">
                          <OptionList
                            options={parent.children}
                            labels={labels}
                            render={(child) => <OptionRow key={child.value} option={child} onToggle={() => toggle(group.id, child.value)} />}
                          />
                        </div>
                      ) : null}
                    </div>
                  )}
                />
              </Section>
            );
          }
          return (
            <Section key={group.id} title={title} defaultOpen={OPEN_BY_DEFAULT.has(group.id) || group.options.some((option) => option.selected)}>
              <OptionList
                options={group.options}
                labels={labels}
                render={(option) => <OptionRow key={option.value} option={option} onToggle={() => toggle(group.id, option.value)} />}
              />
            </Section>
          );
        })}
      </div>
    </div>
  );
}

/** Desktop: the captured sticky sidebar. Mobile: Sort/Filter bar opening the same panel. */
export function FilterSidebar(props: FilterSidebarProps) {
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (!sheet) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setSheet(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [sheet]);
  return (
    <>
      <div className="hidden lg:block lg:shrink-0">
        <div className="sticky self-start overflow-y-auto scrollbar-hide" style={{ top: 130, maxHeight: 'calc(100vh - 141px)' }}>
          <div className="w-[228px] pb-9 pt-3 flex flex-col gap-4 min-h-175 border-e border-slate-200">
            <FilterPanel {...props} />
          </div>
        </div>
      </div>
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 flex border-t border-slate-200 bg-white">
        <button type="button" className="flex-1 py-3 text-[0.875rem] font-medium text-slate-900 cursor-pointer" onClick={() => setSheet(true)}>
          {props.labels.sort} / {props.labels.filter}
        </button>
      </div>
      {sheet ? (
        <div className="lg:hidden fixed inset-0 flex flex-col bg-white" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label={props.labels.filters}>
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <p className="font-medium text-slate-900">{props.labels.filters}</p>
            <button type="button" className="cursor-pointer text-sm text-slate-600" onClick={() => setSheet(false)}>
              {props.labels.close}
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6">
            <FilterPanel {...props} />
          </div>
          <div className="border-t border-slate-200 p-3">
            <button type="button" className="w-full rounded-full bg-lime-700 py-3 font-medium text-white cursor-pointer" onClick={() => setSheet(false)}>
              {props.labels.showResults}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
