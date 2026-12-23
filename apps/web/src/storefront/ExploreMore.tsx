'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { NavMenu } from '../lib/header-nav';

/** fnp's "Explore More": a tab per header menu, its mega-menu columns as link lists. Internal links for shoppers and search engines. */
export function ExploreMore({ menus, heading }: { menus: NavMenu[]; heading: string }) {
  const tabs = menus.filter((menu) => menu.groups.some((group) => group.links.length));
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(true);
  const menu = tabs[active];
  if (!menu) return null;
  return (
    <section className="px-4 lg:px-12 pb-12" aria-labelledby="explore-title">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="explore-panel" className="flex items-center gap-3 cursor-pointer">
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`transition-transform ${open ? '' : 'rotate-180'}`}><path d="m18 15-6-6-6 6" /></svg>
        </span>
        <h2 id="explore-title" className="font-semibold text-slate-900 text-[1.25rem] lg:text-[1.5rem]">{heading}</h2>
      </button>
      {open ? (
        <div id="explore-panel" className="mt-5">
          <div className="flex gap-6 overflow-x-auto scrollbar-hide border-b border-slate-200" role="tablist" aria-label={heading}>
            {tabs.map((item, index) => (
              <button
                key={item.label}
                type="button"
                role="tab"
                aria-selected={index === active}
                onClick={() => setActive(index)}
                className={`shrink-0 pb-3 text-[0.9375rem] font-medium whitespace-nowrap cursor-pointer border-b-2 -mb-px ${index === active ? 'border-lime-600 text-lime-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-8" role="tabpanel">
            {menu.groups.filter((group) => group.links.length).slice(0, 5).map((group) => (
              <div key={group.title}>
                <h3 className="mb-3 text-[0.9375rem] font-semibold text-slate-900">{group.title}</h3>
                <ul className="flex flex-col gap-2">
                  {group.links.slice(0, 5).map((link) => (
                    <li key={`${link.href}-${link.label}`}><Link href={link.href} className="text-sm text-slate-600 hover:text-lime-700">{link.label}</Link></li>
                  ))}
                  {group.links.length > 5 || menu.href ? (
                    <li><Link href={menu.href} className="text-sm font-medium text-lime-700 hover:underline">View More…</Link></li>
                  ) : null}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
