'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { switchLocalePath, type Locale } from '../lib/i18n';

/** Links to the same page in the other language (/x <-> /ar/x). */
export function LanguageSwitch({ locale, className, children }: { locale: Locale; className: string; children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const target = switchLocalePath(pathname);
  return (
    <Link
      className={className}
      href={target}
      hrefLang={locale === 'ar' ? 'en' : 'ar'}
      lang={locale === 'ar' ? 'en' : 'ar'}
    >
      {children}
    </Link>
  );
}
