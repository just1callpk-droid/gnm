'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';

export interface RailTab {
  label: string;
  icon: string | null;
  viewAll: string | null;
  cards: ReactNode[];
}

/** Homepage product rail with the captured tab bar; cards are rendered on the server. */
export function ProductRail({ title, background, tabs, viewAllLabel = 'View All' }: { title: string; background: string | null; tabs: RailTab[]; viewAllLabel?: string }) {
  const visibleTabs = tabs.filter((tab) => tab.cards.length > 0);
  const [active, setActive] = useState(0);
  const tab = visibleTabs[active] ?? visibleTabs[0];
  if (!tab) return null;
  return (
    <div className="flex flex-col gap-6 pb-[24px] md:pb-[48px]" style={{ marginTop: 24, backgroundColor: background ?? undefined }}>
      <div className="relative pt-[24px] md:pt-[48px]">
        <div className="w-full flex flex-col gap-1 md:gap-3 px-6 lg:px-12">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-semibold text-slate-900 text-[1.375rem] md:text-[1.75rem] lg:text-[1.875rem] xl:text-[2rem] leading-[28px] md:leading-[32px] lg:leading-[34px] xl:leading-[36px] tracking-[-0.1px]" style={{ color: '#333333' }}>
              {title}
            </h2>
            {tab.viewAll ? (
              <Link href={tab.viewAll} className="flex items-center gap-2 min-h-11 px-1 -mx-1 text-[16px] leading-6 font-medium text-slate-900 whitespace-nowrap touch-manipulation">
                {viewAllLabel} <span aria-hidden="true" className="rtl:rotate-180">›</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>
      {visibleTabs.length > 1 ? (
        <div className="px-4 md:px-12">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide" role="tablist" aria-label={title}>
            {visibleTabs.map((item, index) => (
              <button
                key={`${item.label}-${index}`}
                type="button"
                role="tab"
                aria-selected={index === active}
                onClick={() => setActive(index)}
                className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 cursor-pointer whitespace-nowrap text-[0.875rem] lg:text-[1rem] font-medium transition-colors ${index === active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'}`}
              >
                {item.icon ? <img src={item.icon} alt="" width={24} height={24} className="h-6 w-6 object-contain" /> : null}
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="relative">
        <div className="flex overflow-x-auto scroll-smooth overscroll-x-contain scrollbar-hide px-4 md:px-12" style={{ gap: 16 }} role="tabpanel">
          {tab.cards.map((card, index) => (
            <div key={index} className="min-w-0 shrink-0 overflow-hidden w-[44%] md:w-[30%] lg:w-[21%]">
              {card}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
