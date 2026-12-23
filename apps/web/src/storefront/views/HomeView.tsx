import { localePath, t, type Locale } from '../../lib/i18n';
import { createCollectionLoader, fillTiles, railProducts, resolveCollectionPath, tilePaths, type HomeCollection } from '../../lib/home-collections';
import { currentMarket } from '../../lib/market-server';
import { homeSections as englishSections } from '../generated/home';
import { CapturedHtml } from '../html';
import { ProductCard } from '../ProductCard';
import { ProductRail } from '../ProductRail';

export async function HomeView({ locale }: { locale: Locale }) {
  const market = await currentMarket();
  const sections = englishSections;
  const load = createCollectionLoader(market, locale);
  // Each rail tab and each collection tile reads from its own imported collection.
  const tabPath = (section: Extract<(typeof sections)[number], { kind: 'rail' }>, tab: (typeof section.tabs)[number]) =>
    resolveCollectionPath(tab.viewAll, tab.label.replace(/^\s+|\s+$/g, ''));
  const wanted = new Set<string>();
  for (const section of sections) {
    if (section.kind === 'html') [section.html, section.mobileHtml ?? ''].forEach((html) => tilePaths(html).forEach((p) => wanted.add(p)));
    else for (const tab of section.tabs) { const p = tabPath(section, tab); if (p) wanted.add(p); }
  }
  const loaded = new Map<string, HomeCollection | null>(await Promise.all([...wanted].map(async (p) => [p, await load(p)] as const)));
  const rails = sections.map((section) => {
    if (section.kind !== 'rail') return null;
    const used = new Map<string, number>();
    return section.tabs.map((tab) => {
      const path = tabPath(section, tab);
      const seen = path ? (used.set(path, (used.get(path) ?? 0) + 1), used.get(path)! - 1) : 0;
      const products = railProducts(path ? loaded.get(path) ?? null : null, seen * 10);
      return {
        label: tab.label,
        icon: tab.icon,
        viewAll: path ? localePath(locale, path) : tab.viewAll,
        cards: products.map((product) => <ProductCard key={product.id} product={product} locale={locale} />),
      };
    });
  });
  const fill = (html: string) => fillTiles(html, locale, loaded);
  return (
    <div className="w-full bg-white max-w-480 mx-auto">
      {sections.map((section, index) =>
        section.kind === 'html' ? (
          section.mobileHtml ? (
            <div key={index}>
              <div className="hidden lg:block"><CapturedHtml html={fill(section.html)} /></div>
              <div className="lg:hidden"><CapturedHtml html={fill(section.mobileHtml)} /></div>
            </div>
          ) : (
            <CapturedHtml key={index} html={fill(section.html)} />
          )
        ) : (
          <ProductRail
            key={index}
            title={section.title}
            background={section.background}
            tabs={rails[index] ?? []}
            viewAllLabel={t(locale).viewAll}
          />
        ),
      )}
    </div>
  );
}
