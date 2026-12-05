/**
 * Listing-page filters ("facets") as the captured storefront shows them: Category, Price, Delivery,
 * Flavour, Occasion, Recipient, Brand, Flower Color, Flower Type and Packaging Type.
 *
 * Each product stores its filter values as `FACET:value` strings (`filterValues`). Captured products
 * get them from `deriveFilterValues`, using the option vocabulary read from the captured pages
 * (data/facets-import.json). `buildFacets` turns a collection's products into the sidebar groups
 * with counts, and tells which products pass the shopper's selection.
 */

export const FACET_IDS = [
  'category_hierarchy',
  'price',
  'DELIVERY',
  'FLAVOUR',
  'OCCASION',
  'RECIPIENT',
  'BRAND',
  'FLOWER_COLOR',
  'FLOWER_TYPE',
  'PACKAGING_TYPE',
] as const;
export type FacetId = (typeof FACET_IDS)[number];
export type ValueFacetId = Exclude<FacetId, 'price'>;

/** Sections a listing shows when its captured page did not say. */
export const DEFAULT_FACETS: FacetId[] = ['category_hierarchy', 'price', 'FLAVOUR', 'OCCASION', 'RECIPIENT', 'PACKAGING_TYPE'];

/** Query-string key for each facet (`?occasion=Birthday&occasion=Anniversary`). */
export const FACET_PARAMS: Record<FacetId, string> = {
  category_hierarchy: 'category',
  price: 'price',
  DELIVERY: 'delivery',
  FLAVOUR: 'flavour',
  OCCASION: 'occasion',
  RECIPIENT: 'recipient',
  BRAND: 'brand',
  FLOWER_COLOR: 'flower_color',
  FLOWER_TYPE: 'flower_type',
  PACKAGING_TYPE: 'packaging_type',
};

export const SORT_OPTIONS = ['relevance', 'price_low', 'price_high', 'newest'] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

export function isFacetId(value: string): value is FacetId {
  return (FACET_IDS as readonly string[]).includes(value);
}

/** Separates a category from its sub-category in a stored value: "Cakes/Red Velvet Cake". */
export const CATEGORY_SEPARATOR = '/';

export interface FacetVocabulary {
  /** English options per facet, most used first. */
  vocabulary: Partial<Record<string, string[]>>;
  /** Category slug -> display name and sub-category display names. */
  categories: Record<string, { name: string; sub: Record<string, string> }>;
}

export interface FilterSource {
  title: string;
  productType?: string;
  /** Collection slugs the product appears in, e.g. "cakes--birthday", "gifts--for-her". */
  tags?: string[];
  category?: { l1?: string; l2?: string } | null;
}

export function facetSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/&/g, ' n ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const NOT_OCCASIONS = new Set(['gifts', 'gift', 'cakes', 'flowers', 'combos']);
const STRIP_SUFFIX = /-(cakes?|gifts?|flowers?|combos?|hampers?|chocolates?|plants?)$/;
const FLOWER_WORDS = /\b(flowers?|roses?|bouquets?|lil(?:y|ies)|orchids?|tulips?|carnations?|gerberas?|sunflowers?|hydrangeas?|daisies|chrysanthemums?|anthuriums?|peonies)\b/i;
const CAKE_WORDS = /\bcakes?\b/i;
/** Joins a main item to what comes with it: "Red Velvet Cake With Roses", "Roses N Chocolates". */
const ADD_ON = /\s(?:with|n|and|&|\+)\s/i;

/** Packaging values recognised from what a combo adds to the main item. */
const ADD_ON_PACKAGING: Array<[RegExp, string]> = [
  [/\bforever roses?\b/i, 'With Forever Rose'],
  [/\bmono cakes?\b/i, 'With Mono Cake'],
  [/\bcup ?cakes?\b/i, 'With Cup Cakes'],
  [/\bcakes?\b/i, 'With Cake'],
  [/\bballoons?\b/i, 'With Balloons'],
  [/\bteddy|\bteddies\b/i, 'With Teddy'],
  [/\bchocolates?\b|\bferrero\b/i, 'With Chocolates'],
  [/\bplants?\b/i, 'With Plant'],
  [/\bhampers?\b/i, 'With Hamper'],
  [/\bcushions?\b/i, 'With Cushion'],
  [/\bframes?\b/i, 'With Frame'],
  [/\bcards?\b/i, 'With Card'],
  [/\bsweets?\b/i, 'With Sweets'],
  [/\bcaricature\b/i, 'With Caricature'],
  [/\btea\b/i, 'With Tea'],
  [FLOWER_WORDS, 'WITH FLOWERS'],
];

/** Filter values for one product, as `FACET:value` strings. Only options from the vocabulary are used. */
export function deriveFilterValues(product: FilterSource, vocabulary: FacetVocabulary): string[] {
  const values = new Set<string>();
  const add = (facet: ValueFacetId, value: string) => values.add(`${facet}:${value}`);
  const title = product.title;
  const titleSlug = `-${facetSlug(title)}-`;
  const tokens = new Set<string>();
  for (const tag of product.tags ?? []) {
    for (const segment of tag.split('--')) {
      tokens.add(segment);
      const bare = segment.replace(/^for-/, '');
      tokens.add(bare);
      tokens.add(bare.replace(STRIP_SUFFIX, ''));
    }
  }
  const options = (facet: string) => vocabulary.vocabulary[facet] ?? [];

  // Category: captured category, else the product type when it names a category.
  const l1 = product.category?.l1 || findCategory(vocabulary, product.productType);
  const category = l1 ? vocabulary.categories[l1] : undefined;
  if (category) {
    add('category_hierarchy', category.name);
    const sub = product.category?.l2 ? category.sub[product.category.l2] : undefined;
    if (sub) add('category_hierarchy', `${category.name}${CATEGORY_SEPARATOR}${sub}`);
  }

  // Every listed product shows "Earliest Delivery: Today", so it can arrive today or tomorrow.
  for (const option of options('DELIVERY')) add('DELIVERY', option);

  for (const option of options('OCCASION')) {
    const slug = facetSlug(option);
    // A few captured options are category words ("gifts"), not occasions.
    if (vocabulary.categories[slug] || NOT_OCCASIONS.has(slug)) continue;
    if (slug && (tokens.has(slug) || titleSlug.includes(`-${slug}-`))) add('OCCASION', option);
  }

  for (const option of options('RECIPIENT')) {
    const slug = facetSlug(option).replace(/^for-/, '');
    if (slug && (tokens.has(slug) || tokens.has(`for-${slug}`) || titleSlug.includes(`-for-${slug}-`))) add('RECIPIENT', option);
  }

  const [main = title, addOn] = splitAddOn(title);
  const isCake = l1 === 'cakes' || CAKE_WORDS.test(main);
  const isFlower = l1 === 'flowers' || FLOWER_WORDS.test(main);

  if (isCake) {
    // Flavour from the title ("Red Velvet Cake"), else the flavour collections the cake is listed
    // in (cakes sold in several flavours), else the captured sub-category, which is a catch-all.
    const flavours = options('FLAVOUR').filter((option) => facetSlug(option) && !facetSlug(option).startsWith('with-'));
    const mainSlug = `-${facetSlug(main)}-`;
    const named = flavours.filter((option) => mainSlug.includes(`-${facetSlug(option)}-`));
    const sub = product.category?.l2 ?? '';
    const listed = flavours.filter((option) => tokens.has(facetSlug(option)));
    const found = named.length > 0 ? named : listed.length > 0 ? listed : flavours.filter((option) => sub.startsWith(facetSlug(option)));
    for (const option of found) add('FLAVOUR', option);
  }

  const packaging = new Set(options('PACKAGING_TYPE'));
  const pack = (value: string) => {
    if (packaging.has(value)) add('PACKAGING_TYPE', value);
  };
  if (addOn) {
    for (const [pattern, value] of ADD_ON_PACKAGING) {
      if (pattern.test(addOn)) {
        pack(value);
        break;
      }
    }
  } else if (/\bcup ?cakes?\b/i.test(main)) pack('Cup Cakes');
  else if (isCake) pack('Cake');
  else if (/\bbouquets?\b/i.test(main)) pack('Bouquet');
  else if (/\bplanters?\b/i.test(main)) pack('Planter');
  else if (isFlower && /\b(arrangements?|box|basket|vase)\b/i.test(main)) pack('Arrangement');

  if (isFlower) {
    for (const option of options('FLOWER_COLOR')) {
      const slug = facetSlug(option);
      if (slug && titleSlug.includes(`-${slug}-`)) add('FLOWER_COLOR', option);
    }
    for (const option of options('FLOWER_TYPE')) {
      const slug = facetSlug(option);
      // Captured "OPTION 1"/"DESIGN 2"/"Combo"/"FLOWER" values are variant labels, not flower types.
      if (!slug || /^(option|design|combo|flower)(-|$)/.test(slug)) continue;
      if (titleSlug.includes(`-${slug}-`)) add('FLOWER_TYPE', option);
    }
  }

  for (const option of options('BRAND')) {
    const slug = facetSlug(option);
    if (slug && titleSlug.includes(`-${slug}-`)) add('BRAND', option);
  }

  return [...values];
}

function splitAddOn(title: string): [string, string | undefined] {
  const match = ADD_ON.exec(title);
  if (!match) return [title, undefined];
  return [title.slice(0, match.index), title.slice(match.index + match[0].length)];
}

function findCategory(vocabulary: FacetVocabulary, productType: string | undefined): string | undefined {
  if (!productType) return undefined;
  const slug = facetSlug(productType);
  if (vocabulary.categories[slug]) return slug;
  const name = productType.trim().toLowerCase();
  return Object.entries(vocabulary.categories).find(([, category]) => category.name.toLowerCase() === name)?.[0];
}

// ---------------------------------------------------------------------------------------------
// Sidebar facets

export interface FacetSelection {
  values: Partial<Record<ValueFacetId, string[]>>;
  /** Price bounds in major units of the shown currency (AED 49 -> 49). */
  price?: { min?: number; max?: number };
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
  selected: boolean;
  children?: FacetOption[];
}

export interface FacetGroup {
  id: FacetId;
  type: 'multi' | 'hierarchical' | 'range';
  options: FacetOption[];
  /** Price only: bucket counts plus the full and selected range, in major units. */
  histogram?: Array<{ min: number; max: number; count: number }>;
  range?: { min: number; max: number; selectedMin: number; selectedMax: number };
}

export interface FacetItem {
  filterValues: string[];
  /** Price in minor units of the shown currency. */
  priceMinor: number;
}

export function priceMajor(minor: number): number {
  return minor / 100;
}

function matchesFacet(item: FacetItem, facet: ValueFacetId, selected: string[] | undefined): boolean {
  if (!selected || selected.length === 0) return true;
  return selected.some((value) => item.filterValues.includes(`${facet}:${value}`));
}

function matchesPrice(item: FacetItem, price: FacetSelection['price']): boolean {
  if (!price) return true;
  const value = priceMajor(item.priceMinor);
  if (price.min !== undefined && value < price.min) return false;
  if (price.max !== undefined && value > price.max) return false;
  return true;
}

function matchesAll(item: FacetItem, selection: FacetSelection, except?: FacetId): boolean {
  for (const [facet, selected] of Object.entries(selection.values) as Array<[ValueFacetId, string[] | undefined]>) {
    if (facet !== except && !matchesFacet(item, facet, selected)) return false;
  }
  return except === 'price' || matchesPrice(item, selection.price);
}

const byCount = (left: FacetOption, right: FacetOption) => right.count - left.count || left.label.localeCompare(right.label);

/**
 * Sidebar groups for the given sections and which items pass the selection. Each group's counts
 * apply every other group's selection, so choosing "Birthday" still shows how many "Anniversary"
 * products there are.
 */
export function buildFacets(
  items: FacetItem[],
  facets: FacetId[],
  selection: FacetSelection,
): { groups: FacetGroup[]; matches: boolean[] } {
  const groups: FacetGroup[] = [];
  for (const id of facets) {
    const pool = items.filter((item) => matchesAll(item, selection, id));
    if (id === 'price') {
      const group = priceGroup(items, pool, selection.price);
      if (group) groups.push(group);
      continue;
    }
    const selected = new Set(selection.values[id] ?? []);
    const counts = new Map<string, number>();
    for (const item of pool) {
      for (const entry of item.filterValues) {
        if (entry.startsWith(`${id}:`)) {
          const value = entry.slice(id.length + 1);
          counts.set(value, (counts.get(value) ?? 0) + 1);
        }
      }
    }
    for (const value of selected) if (!counts.has(value)) counts.set(value, 0);
    let options: FacetOption[];
    if (id === 'category_hierarchy') {
      const parents = new Map<string, FacetOption>();
      for (const [value, count] of counts) {
        if (value.includes(CATEGORY_SEPARATOR)) continue;
        parents.set(value, { value, label: value, count, selected: selected.has(value), children: [] });
      }
      for (const [value, count] of counts) {
        const at = value.indexOf(CATEGORY_SEPARATOR);
        if (at < 0) continue;
        const parentValue = value.slice(0, at);
        const parent = parents.get(parentValue) ?? { value: parentValue, label: parentValue, count: 0, selected: selected.has(parentValue), children: [] };
        parents.set(parentValue, parent);
        parent.children!.push({ value, label: value.slice(at + 1), count, selected: selected.has(value) });
      }
      options = [...parents.values()].sort(byCount);
      for (const option of options) option.children!.sort(byCount);
    } else {
      options = [...counts].map(([value, count]) => ({ value, label: value, count, selected: selected.has(value) })).sort(byCount);
    }
    if (options.length > 0) groups.push({ id, type: id === 'category_hierarchy' ? 'hierarchical' : 'multi', options });
  }
  return { groups, matches: items.map((item) => matchesAll(item, selection)) };
}

const HISTOGRAM_BUCKETS = 7;

function priceGroup(all: FacetItem[], pool: FacetItem[], selected: FacetSelection['price']): FacetGroup | null {
  if (all.length === 0) return null;
  const prices = all.map((item) => priceMajor(item.priceMinor));
  const min = Math.floor(Math.min(...prices));
  const max = Math.ceil(Math.max(...prices));
  const width = Math.max(1, Math.ceil((max - min) / HISTOGRAM_BUCKETS));
  const buckets = max > min ? Math.min(HISTOGRAM_BUCKETS, Math.ceil((max - min) / width)) : 1;
  const histogram = Array.from({ length: buckets }, (_, index) => ({
    min: min + index * width,
    max: index === buckets - 1 ? max : min + (index + 1) * width,
    count: 0,
  }));
  for (const item of pool) {
    const value = priceMajor(item.priceMinor);
    const index = Math.min(buckets - 1, Math.max(0, Math.floor((value - min) / width)));
    histogram[index]!.count += 1;
  }
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  return {
    id: 'price',
    type: 'range',
    options: [],
    histogram,
    range: {
      min,
      max,
      selectedMin: clamp(selected?.min ?? min),
      selectedMax: clamp(selected?.max ?? max),
    },
  };
}

/** Reads a selection from query parameters (`occasion=Birthday&price=49-300`). */
export function parseFacetQuery(query: Record<string, string | string[] | undefined>): FacetSelection {
  const selection: FacetSelection = { values: {} };
  for (const id of FACET_IDS) {
    const raw = query[FACET_PARAMS[id]];
    const list = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw])
      .map((value) => value.trim().slice(0, 120))
      .filter(Boolean)
      .slice(0, 50);
    if (list.length === 0) continue;
    if (id === 'price') {
      const match = /^(\d+(?:\.\d+)?)?-(\d+(?:\.\d+)?)?$/.exec(list[0]!);
      if (match) {
        const min = match[1] === undefined ? undefined : Number(match[1]);
        const max = match[2] === undefined ? undefined : Number(match[2]);
        selection.price = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
      }
      continue;
    }
    selection.values[id] = [...new Set(list)];
  }
  return selection;
}

export function parseSort(value: string | string[] | undefined): SortOption {
  const raw = Array.isArray(value) ? value[0] : value;
  return (SORT_OPTIONS as readonly string[]).includes(raw ?? '') ? (raw as SortOption) : 'relevance';
}
