import 'server-only';
import { getCollection, type StorefrontProduct } from './catalog';
import { headerNav } from './header-nav';
import { localePath, type Locale } from './i18n';
import type { Market } from './market';

/** Homepage rails and tiles read their products from the imported collections. */
export interface HomeCollection {
  path: string;
  products: StorefrontProduct[];
}

export const stripLocale = (href: string) => href.replace(/^\/ar(?=\/|$)/, '').split(/[?#]/)[0] || '/';

const hasImage = (product: StorefrontProduct) => Boolean(product.media?.some((item) => item.sourceUrl));

/** Collections the captured homepage points at that were never imported, mapped to the closest imported one. */
const FALLBACK_PATHS: Record<string, string> = {
  '/signature-collection': '/exclusive-signature-cakes-collection',
  '/desert-winter-collection': '/gifts/christmas',
  '/gifts/national-day': '/flowers/national-day',
  '/grand-luxe-arrangements': '/premium-flowers',
  '/cakes/for-kids': '/cakes/birthday/for-kids',
  '/wafi-gourmet': '/edible-branded-gifts',
};

/** Rail tabs the capture pointed at one shared collection; each gets its own so tabs differ. */
const TAB_PATHS: Record<string, string> = {
  'Best Seller': '/gifts-bestsellers',
  'Gift Sets': '/combos',
  'Personalised Box': '/personalised-combos',
  'Balloon Box': '/flowers-n-balloons',
  'Super Combos': '/branded-combos',
  'Triple Delight Combos': '/chocolate-combos',
  Perfumes: '/perfumes',
  Jewellery: '/jewellery',
  Electronics: '/electronics-accessories',
  Edibles: '/edible-branded-gifts',
  Watches: '/watches',
};

export function resolveCollectionPath(href: string | null, label = ''): string | null {
  const path = href ? stripLocale(href) : null;
  const tabPath = TAB_PATHS[label];
  if (tabPath && (!path || path === '/combos' || path === '/christmas-trees')) return tabPath;
  if (!path) return null;
  return FALLBACK_PATHS[path] ?? path;
}

export function createCollectionLoader(market: Market, locale: Locale) {
  const cache = new Map<string, Promise<HomeCollection | null>>();
  return (path: string) => {
    let entry = cache.get(path);
    if (!entry) {
      entry = getCollection(market, path, 1, 40, locale)
        .then((page) => ({ path, products: page.products }))
        .catch(() => null);
      cache.set(path, entry);
    }
    return entry;
  };
}

/** Products for a rail tab: imageless ones last, and a slice per duplicate use of the same collection. */
export function railProducts(collection: HomeCollection | null, offset: number, count = 10): StorefrontProduct[] {
  if (!collection) return [];
  const ordered = [...collection.products.filter(hasImage), ...collection.products.filter((p) => !hasImage(p))];
  const start = offset > 0 && ordered.length > count + offset ? offset : 0;
  return ordered.slice(start, start + count);
}

const titleCase = (slug: string) => slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function tileLabels(locale: Locale): Map<string, string> {
  const labels = new Map<string, string>();
  for (const menu of headerNav(locale)) {
    const add = (href: string, label: string) => {
      const key = stripLocale(href);
      if (label && !labels.has(key) && !/^(all|view all|shop all)\b/i.test(label)) labels.set(key, label);
    };
    add(menu.href, menu.label.replace(/[^\p{L}\p{N}&' ]/gu, '').trim());
    for (const group of menu.groups) for (const link of group.links) add(link.href, link.label);
  }
  return labels;
}

const TILE = /<a id="collection-\d+"[^>]*?href="([^"]*)"[^>]*>[\s\S]*?<\/a>/g;
const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Tile hrefs found in captured homepage HTML. */
export function tilePaths(html: string): string[] {
  return [...html.matchAll(TILE)].map((match) => resolveCollectionPath(match[1] ?? null) ?? '').filter(Boolean);
}

/** Fill the captured collection tiles (blank labels, dead image hosts) from the imported collections. */
export function fillTiles(html: string, locale: Locale, collections: Map<string, HomeCollection | null>): string {
  const labels = tileLabels(locale);
  return html.replace(TILE, (tile, href: string) => {
    const path = resolveCollectionPath(href);
    const products = path ? collections.get(path)?.products ?? [] : [];
    const image = products.find(hasImage)?.media?.slice().sort((a, b) => a.position - b.position)[0];
    if (!path || !image) return ''; // no collection or no photo: drop the tile rather than show an empty box
    const label = escapeAttr(labels.get(stripLocale(href)) ?? labels.get(path) ?? titleCase(path.split('/').pop() ?? ''));
    return tile
      .replace(/href="[^"]*"/, `href="${localePath(locale, path)}"`)
      .replace(/aria-label=" "/, `aria-label="${label}"`)
      .replace(/<img [^>]*>/, `<img src="${escapeAttr(image.sourceUrl)}" alt="${label}" class="object-cover rounded-2xl" style="position:absolute;inset:0;height:100%;width:100%" loading="lazy" decoding="async"/>`)
      .replace(/(<span class="[^"]*?)absolute bottom-0 left-1\/2 -translate-x-1\/2([^"]*">) <\/span>/, `$1absolute bottom-0 inset-x-0 bg-white/85 rounded-b-2xl text-slate-900$2${label}</span>`);
  });
}
