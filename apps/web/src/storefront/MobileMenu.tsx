'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { localePath, type Locale } from '../lib/i18n';

export interface MobileMenuItem {
  label: string;
  href: string;
  groups: Array<{ title: string; links: Array<{ label: string; href: string }> }>;
}

const CARET = 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z';

/** The header menus for phones and small tablets: a drawer with the same menus and columns as the desktop mega menu. */
export function MobileMenu({ menus, locale }: { menus: MobileMenuItem[]; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const pathname = usePathname();
  const label = locale === 'ar' ? { menu: 'القائمة', close: 'إغلاق' } : { menu: 'Menu', close: 'Close' };

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={label.menu}
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="shrink-0 w-11 h-11 -ms-2 flex items-center justify-center rounded-full text-slate-900 active:bg-slate-100 cursor-pointer touch-manipulation"
      >
        <svg width="24" height="24" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z" />
        </svg>
      </button>
      {open ? (
        <div className="fixed inset-0 flex" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label={label.menu}>
          <nav className="w-[86%] max-w-[380px] h-full bg-white overflow-y-auto overscroll-contain shadow-xl">
            <div className="sticky top-0 bg-white flex items-center justify-between px-4 py-2 border-b border-slate-100">
              <img src="/gnm-logo.png" alt="giftsnmoments" width={64} height={31} />
              <button type="button" onClick={() => setOpen(false)} aria-label={label.close} className="w-11 h-11 flex items-center justify-center rounded-full active:bg-slate-100 cursor-pointer">
                <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
                  <path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z" />
                </svg>
              </button>
            </div>
            <ul className="py-2">
              {menus.map((menu, index) => {
                const isOpen = expanded === index;
                return (
                  <li key={`${menu.href}-${index}`} className="border-b border-slate-100">
                    <div className="flex items-center">
                      <Link href={localePath(locale, menu.href)} className="flex-1 min-h-[52px] flex items-center px-4 text-[1rem] font-medium text-slate-900 touch-manipulation">
                        {menu.label}
                      </Link>
                      {menu.groups.length ? (
                        <button
                          type="button"
                          aria-label={menu.label}
                          aria-expanded={isOpen}
                          onClick={() => setExpanded(isOpen ? null : index)}
                          className="w-[52px] h-[52px] flex items-center justify-center text-slate-600 cursor-pointer touch-manipulation"
                        >
                          <svg width="20" height="20" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
                            <path d={CARET} />
                          </svg>
                        </button>
                      ) : null}
                    </div>
                    {isOpen ? (
                      <div className="pb-3 px-4 flex flex-col gap-4 bg-slate-50/60">
                        {menu.groups.map((group) => (
                          <div key={group.title}>
                            <p className="text-[0.75rem] font-semibold tracking-[1px] uppercase pt-3 pb-1 text-slate-600">{group.title}</p>
                            <ul>
                              {group.links.map((link) => (
                                <li key={`${group.title}-${link.href}-${link.label}`}>
                                  <Link href={localePath(locale, link.href)} className="flex items-center min-h-11 text-[0.9375rem] text-slate-600 active:text-lime-800 touch-manipulation">
                                    {link.label}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>
          <button type="button" aria-label={label.close} onClick={() => setOpen(false)} className="flex-1 bg-black/50 cursor-default" />
        </div>
      ) : null}
    </>
  );
}
