import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const storeRoot = resolve(scriptDir, '..');
const cloneRoot = resolve(storeRoot, '..');
const siteRoot = join(cloneRoot, 'site');
const giftRoot = join(siteRoot, 'gift');
const outputPath = join(storeRoot, 'data', 'catalog-import.json');
const reportPath = join(storeRoot, 'data', 'catalog-import-report.json');
const collectionsPath = join(storeRoot, 'data', 'collections-import.json');
// Content sections become CMS pages later; Arabic pages become translations.
const NON_LISTING_SECTIONS = new Set(['gift', 'blog', 'article', 'quotes', 'ar', '_next', 'images']);

function decode(value) {
  if (!value) return '';
  try {
    return JSON.parse(`"${value.replaceAll('"', '\\"')}"`);
  } catch {
    return value.replaceAll('\\u0026', '&').replaceAll('\\n', ' ').replaceAll('\\"', '"');
  }
}

function toMinorUnits(value, currency) {
  const exponent = ['JPY', 'KRW'].includes(currency) ? 0 : 2;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 10 ** exponent);
}

function localAssetPath(remoteUrl) {
  try {
    const url = new URL(remoteUrl);
    const candidate = join(siteRoot, `_${url.hostname}`, decodeURIComponent(url.pathname));
    return existsSync(candidate) ? relative(cloneRoot, candidate) : null;
  } catch {
    return null;
  }
}

function normalizeVendor(value) {
  const vendor = value?.trim();
  return vendor && !/^FNP(?:\.ae|\s+(?:UAE|AE))?$/i.test(vendor) ? vendor : 'giftsnmoments';
}

function slugFromUrl(urlValue, fallback) {
  try {
    const pathname = new URL(urlValue, 'https://www.fnp.ae').pathname;
    const match = pathname.match(/\/gift\/([^/]+)$/);
    return match?.[1] ?? fallback;
  } catch {
    return fallback;
  }
}

function jsonLdObjects(html) {
  const objects = [];
  const expression = /<script\s+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(expression)) {
    try {
      const value = JSON.parse(match[1]);
      if (Array.isArray(value)) objects.push(...value);
      else objects.push(value);
    } catch {
      // Malformed source data is recorded through the missing-primary report.
    }
  }
  return objects;
}

/** Returns the product's gallery (largest size per position) from the page payload's "images" array. */
function galleryImages(html, primaryUrl) {
  if (!primaryUrl) return [];
  const normalized = html.replaceAll('\\"', '"').replaceAll('\\u0026', '&');
  let from = 0;
  while (true) {
    const start = normalized.indexOf('"images":[', from);
    if (start < 0) return [];
    const open = start + '"images":'.length;
    let depth = 0;
    let end = -1;
    for (let index = open; index < normalized.length && index < open + 200_000; index += 1) {
      const char = normalized[index];
      if (char === '[') depth += 1;
      else if (char === ']') {
        depth -= 1;
        if (depth === 0) { end = index + 1; break; }
      }
    }
    from = open;
    if (end < 0) continue;
    const raw = normalized.slice(open, end);
    if (!raw.includes(primaryUrl)) continue;
    try {
      const entries = JSON.parse(raw);
      const preference = ['extra_large', 'large', 'medium', 'small'];
      return entries
        .map((entry) => {
          const variants = Array.isArray(entry?.variants) ? entry.variants : [];
          const best = preference.map((type) => variants.find((variant) => variant?.type === type)).find(Boolean);
          return { position: Number(entry?.position ?? 0), url: best?.url ?? variants[0]?.url };
        })
        .filter((entry) => typeof entry.url === 'string' && entry.url.startsWith('https://'))
        .sort((left, right) => left.position - right.position)
        .map((entry) => entry.url)
        .filter((url, index, all) => all.indexOf(url) === index);
    } catch {
      continue;
    }
  }
}

function directProduct(html, sourcePath, fallbackSlug) {
  const objects = jsonLdObjects(html);
  const product = objects.find((value) => value?.['@type'] === 'Product');
  if (!product) return null;
  const breadcrumb = objects.find((value) => value?.['@type'] === 'BreadcrumbList');
  const category = breadcrumb?.itemListElement?.find((item) => item?.position === 2)?.name ?? '';
  const offer = Array.isArray(product.offers) ? product.offers[0] : product.offers;
  const currency = offer?.priceCurrency ?? 'AED';
  const amountMinor = toMinorUnits(String(offer?.price ?? ''), currency);
  const schemaImages = Array.isArray(product.image) ? product.image : product.image ? [product.image] : [];
  const gallery = galleryImages(html, schemaImages[0]);
  const images = gallery.length ? gallery : schemaImages;
  const slug = slugFromUrl(product.url ?? product['@id'] ?? '', fallbackSlug);
  if (!product.name || amountMinor === null) return null;

  return {
    externalId: product.sku || slug,
    sku: product.sku || slug.toUpperCase(),
    slug,
    title: product.name,
    description: product.description ?? '',
    productType: category,
    vendor: normalizeVendor(product.brand?.name),
    status: 'ACTIVE',
    price: { amountMinor, currency },
    personalizable: /personaliz|customiz|upload photo/i.test(`${product.name} ${product.description ?? ''}`),
    media: images.map((sourceUrl, position) => ({
      sourceUrl,
      localPath: localAssetPath(sourceUrl),
      alt: product.name,
      position,
    })),
    source: { kind: 'DIRECT_PRODUCT_PAGE', sourcePath },
  };
}

function embeddedProducts(html, sourcePath) {
  const normalized = html.replaceAll('\\"', '"').replaceAll('\\u0026', '&');
  const expression = /"productId":"([^"\\]+)","name":"((?:\\.|[^"\\])*)","price":"([^"\\]+)","currency":"([^"\\]+)","imageUrl":(?:"((?:\\.|[^"\\])*)"|null).*?"linkUrl":"\/gift\/([^"\\?]+)".*?"personalizable":(true|false)/g;
  const products = [];
  for (const match of normalized.matchAll(expression)) {
    const [, externalId, rawName, price, currency, rawImage, slug, personalizable] = match;
    const amountMinor = toMinorUnits(price, currency);
    if (!externalId || !rawName || !slug || amountMinor === null) continue;
    const title = decode(rawName);
    const imageUrl = decode(rawImage);
    products.push({
      externalId,
      sku: externalId,
      slug,
      title,
      description: '',
      productType: '',
      vendor: 'giftsnmoments',
      status: 'ACTIVE',
      price: { amountMinor, currency },
      personalizable: personalizable === 'true',
      media: imageUrl
        ? [{ sourceUrl: imageUrl, localPath: localAssetPath(imageUrl), alt: title, position: 0 }]
        : [],
      source: { kind: 'EMBEDDED_PRODUCT_CARD', sourcePath },
    });
  }
  return products;
}

/** Product cards on category listing pages: { productId, productName, url, imageUrl, imageUrls, price, currency, item_category }. */
function listingProducts(html, sourcePath) {
  const normalized = html.replaceAll('\\"', '"').replaceAll('\\u0026', '&');
  const expression = /\{"productId":"([^"]+)","productName":"((?:\\.|[^"\\])*)","url":"\/gift\/([^"?]+)"(?:,"imageUrl":(?:"([^"]*)"|null))?(?:,"imageUrls":\[([^\]]*)\])?,"price":([\d.]+),"currency":"([A-Z]{3})"(?:,[^{}]*?"item_category":\{"l1":"([^"]*)"(?:,"l2":"([^"]*)")?\})?/g;
  const products = [];
  for (const match of normalized.matchAll(expression)) {
    const [, externalId, rawName, slug, imageUrl, rawImages, price, currency, l1, l2] = match;
    const amountMinor = toMinorUnits(price, currency);
    if (!externalId || !rawName || !slug || amountMinor === null) continue;
    const title = decode(rawName);
    const images = [...new Set([imageUrl, ...[...(rawImages ?? '').matchAll(/"([^"]+)"/g)].map((item) => item[1])])]
      .filter((url) => typeof url === 'string' && url.startsWith('https://'));
    products.push({
      externalId,
      sku: externalId,
      slug,
      title,
      description: '',
      productType: humanize(l1 ?? ''),
      category: { l1: l1 ?? '', l2: l2 ?? '' },
      vendor: 'giftsnmoments',
      status: 'ACTIVE',
      price: { amountMinor, currency },
      personalizable: /personali[sz]/i.test(title),
      media: images.map((url, position) => ({ sourceUrl: url, localPath: localAssetPath(url), alt: title, position })),
      source: { kind: 'EMBEDDED_PRODUCT_CARD', sourcePath },
    });
  }
  return products;
}

function humanize(value) {
  return value.split('-').filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
}

async function productPages() {
  const entries = await readdir(giftRoot, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ slug: entry.name, path: join(giftRoot, entry.name, 'index.html') }))
    .filter(({ path }) => existsSync(path))
    .sort((left, right) => left.slug.localeCompare(right.slug));
}

function qualityScore(product) {
  return (
    (product.source.kind === 'DIRECT_PRODUCT_PAGE' ? 100 : 0) +
    (product.description ? 10 : 0) +
    product.media.length * 2 +
    (product.productType ? 5 : 0)
  );
}

async function listingPages(directory = siteRoot, depth = 0) {
  const pages = [];
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
    if (depth === 0 && NON_LISTING_SECTIONS.has(entry.name)) continue;
    const path = join(directory, entry.name);
    if (existsSync(join(path, 'index.html'))) pages.push(join(path, 'index.html'));
    if (depth < 4) pages.push(...(await listingPages(path, depth + 1)));
  }
  return pages;
}

function unescapeHtml(value) {
  return value
    .replaceAll('&amp;', '&').replaceAll('&#x27;', "'").replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
}

function cleanTitle(title) {
  return unescapeHtml(decode(title))
    .split(/\s*[|]\s*/)[0]
    .replace(/\s*[-–]\s*(fnp\.ae|fnp)\s*$/i, '')
    .replace(/\bfnp\.ae\b|\bFNP\b/gi, 'giftsnmoments')
    .trim();
}

async function discoverCollections() {
  const collections = [];
  for (const path of await listingPages()) {
    const html = await readFile(path, 'utf8');
    const cards = [...listingProducts(html, relative(cloneRoot, path)), ...embeddedProducts(html, relative(cloneRoot, path))];
    if (cards.length === 0) continue;
    const slug = relative(siteRoot, dirname(path)).split('/').join('--');
    const title = cleanTitle(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? slug);
    const description = unescapeHtml(decode(/<meta\s+name="description"\s+content="([^"]*)"/i.exec(html)?.[1] ?? ''))
      .replace(/\bfnp\.ae\b|\bFNP\b/gi, 'giftsnmoments');
    const productIds = [...new Set(cards.map((card) => card.externalId || card.slug))];
    collections.push({ slug, path: `/${relative(siteRoot, dirname(path))}`, title, description, productIds, cards });
  }
  return collections.sort((left, right) => left.slug.localeCompare(right.slug));
}

export async function discoverCatalog() {
  const pages = await productPages();
  const byIdentity = new Map();
  const directSlugs = new Set();
  const missingPrimary = [];
  let embeddedOccurrences = 0;

  for (const page of pages) {
    const html = await readFile(page.path, 'utf8');
    const sourcePath = relative(cloneRoot, page.path);
    const primary = directProduct(html, sourcePath, page.slug);
    if (primary) {
      directSlugs.add(primary.slug);
      const identity = primary.externalId || primary.slug;
      byIdentity.set(identity, primary);
    } else {
      missingPrimary.push(sourcePath);
    }

    for (const candidate of embeddedProducts(html, sourcePath)) {
      embeddedOccurrences += 1;
      const identity = candidate.externalId || candidate.slug;
      const previous = byIdentity.get(identity);
      if (!previous || qualityScore(candidate) > qualityScore(previous)) byIdentity.set(identity, candidate);
    }
  }

  const collections = await discoverCollections();
  for (const collection of collections) {
    for (const candidate of collection.cards) {
      embeddedOccurrences += 1;
      const identity = candidate.externalId || candidate.slug;
      const previous = byIdentity.get(identity);
      if (!previous || qualityScore(candidate) > qualityScore(previous)) byIdentity.set(identity, candidate);
    }
  }
  const membership = new Map();
  for (const collection of collections) {
    for (const id of collection.productIds) {
      if (!membership.has(id)) membership.set(id, []);
      membership.get(id).push(collection.slug);
    }
  }

  const products = [...byIdentity.values()]
    .map((product) => ({
      ...product,
      collections: membership.get(product.externalId || product.slug) ?? [],
      variants: [
        {
          sku: product.sku,
          title: 'Default',
          price: product.price,
          optionValues: {},
        },
      ],
      personalizationFields: product.personalizable
        ? [
            {
              key: 'personalization',
              label: 'Personalisation details',
              type: 'TEXTAREA',
              required: true,
              options: [],
            },
          ]
        : [],
    }))
    .sort((left, right) => left.slug.localeCompare(right.slug));

  const report = {
    generatedAt: new Date().toISOString(),
    directPageCount: pages.length,
    directProductsParsed: directSlugs.size,
    directPagesMissingProductSchema: missingPrimary.length,
    embeddedProductOccurrences: embeddedOccurrences,
    uniqueProducts: products.length,
    productsWithLocalPrimaryMedia: products.filter((product) => product.media[0]?.localPath).length,
    personalizableProducts: products.filter((product) => product.personalizable).length,
    productsWithGallery: products.filter((product) => product.media.length > 1).length,
    totalImages: products.reduce((sum, product) => sum + product.media.length, 0),
    collections: collections.length,
    productsInNoCollection: products.filter((product) => product.collections.length === 0).length,
    missingPrimary,
  };

  return {
    products,
    collections: collections.map(({ cards: _cards, ...collection }) => collection),
    report,
  };
}

async function main() {
  const result = await discoverCatalog();
  if (process.argv.includes('--write')) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(result.products, null, 2)}\n`);
    await writeFile(reportPath, `${JSON.stringify(result.report, null, 2)}\n`);
    await writeFile(collectionsPath, `${JSON.stringify(result.collections, null, 2)}\n`);
  }
  process.stdout.write(`${JSON.stringify(result.report, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
