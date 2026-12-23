#!/usr/bin/env node
/**
 * Reads the listing-page filters (facets) the captured storefront shipped in each page payload and
 * writes data/facets-import.json:
 *   - vocabulary: every English option per facet, most used first
 *   - categories: category (l1) and sub-category (l2) display names
 *   - collections: the filter sections each captured listing page showed, in order
 * Usage: node scripts/discover-captured-facets.mjs [--write]
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const site = resolve(process.env.GNM_CLONE_SITE ?? resolve(root, '../Unified Inbox/archive/fnp-ae-clone/site'));
const output = resolve(root, 'data/facets-import.json');
const MARKER = 'initialFacets\\":';
const ARABIC = /[؀-ۿ]/;

async function* pages(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* pages(path);
    else if (entry.name === 'index.html') yield path;
  }
}

/** The JSON array after `initialFacets` in the escaped RSC payload. */
function readFacets(html) {
  const start = html.indexOf(MARKER);
  if (start < 0) return null;
  let index = start + MARKER.length;
  let depth = 0;
  for (; index < html.length; index += 1) {
    const char = html[index];
    if (char === '[') depth += 1;
    else if (char === ']' && --depth === 0) break;
  }
  const raw = html.slice(start + MARKER.length, index + 1).replaceAll('\\"', '"').replaceAll('\\\\', '\\');
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const vocabulary = new Map();
const categories = new Map();
const collections = {};
let scanned = 0;

for await (const file of pages(site)) {
  const path = `/${relative(site, file).replace(/\/?index\.html$/, '')}`;
  if (path === '/' || path.startsWith('/gift/') || path.startsWith('/ar/')) continue;
  const facets = readFacets(await readFile(file, 'utf8'));
  scanned += 1;
  if (!Array.isArray(facets) || facets.length === 0) continue;
  collections[path] = facets.map((facet) => facet.facetId).filter((id) => id !== 'categoryL2');
  for (const facet of facets) {
    if (facet.facetId === 'category_hierarchy') {
      for (const option of facet.facetOptions ?? []) {
        if (ARABIC.test(option.displayName)) continue;
        const entry = categories.get(option.value) ?? { name: option.displayName, sub: {} };
        for (const sub of option.subOptions ?? []) {
          if (!ARABIC.test(sub.displayName)) entry.sub[sub.value] = sub.displayName;
        }
        categories.set(option.value, entry);
      }
      continue;
    }
    if (facet.facetType !== 'multi-select') continue;
    const options = vocabulary.get(facet.facetId) ?? new Map();
    for (const option of facet.facetOptions ?? []) {
      const name = String(option.displayName ?? '').trim();
      if (!name || ARABIC.test(name)) continue;
      options.set(name, (options.get(name) ?? 0) + (option.count ?? 0));
    }
    vocabulary.set(facet.facetId, options);
  }
}

const result = {
  vocabulary: Object.fromEntries(
    [...vocabulary].map(([facet, options]) => [facet, [...options].sort((a, b) => b[1] - a[1]).map(([name]) => name)]),
  ),
  categories: Object.fromEntries(categories),
  collections,
};

if (process.argv.includes('--write')) await writeFile(output, `${JSON.stringify(result, null, 1)}\n`);
process.stdout.write(
  `${JSON.stringify({ scanned, listingPages: Object.keys(collections).length, facets: Object.fromEntries(Object.entries(result.vocabulary).map(([k, v]) => [k, v.length])), categories: categories.size, written: process.argv.includes('--write') ? relative(root, output) : null })}\n`,
);
