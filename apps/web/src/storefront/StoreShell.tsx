import type { ReactNode } from 'react';
import { LOCALES, type Locale } from '../lib/i18n';
import { currentMarket } from '../lib/market-server';
import { StoreFooter } from './StoreFooter';
import { StoreHeader } from './StoreHeader';

/** Header, page and footer. */
export async function StoreShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const market = await currentMarket();
  const { dir, lang } = LOCALES[locale];
  const font = 'dm_sans_a14ff433-module__OkhNkq__variable';
  return (
    <div className={`${font} antialiased font-sans bg-white text-slate-900`} dir={dir} lang={lang}>
      <StoreHeader market={market} locale={locale} />
      <main id="main-content">{children}</main>
      <StoreFooter locale={locale} />
    </div>
  );
}
