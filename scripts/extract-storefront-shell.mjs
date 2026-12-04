/**
 * Converts the captured storefront's static chrome (header, footer, homepage) into TypeScript
 * modules under apps/web/src/storefront/generated. Run after changing the capture:
 *   node scripts/extract-storefront-shell.mjs
 *
 * - scripts, templates and React comments are removed;
 * - links point at our routes (gift/x.html -> /gift/x), images at the asset CDN;
 * - branding is replaced (FNP -> giftsnmoments, logo -> /gnm-logo.png);
 * - homepage product rails become descriptors that the app fills from the database,
 *   so prices always come from the pricing engine instead of the capture.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const storeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cloneRoot = resolve(storeRoot, '..');
const outDir = join(storeRoot, 'apps/web/src/storefront/generated');

export function bodyOf(html) {
  return html
    .slice(html.indexOf('<body'))
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<template[\s\S]*?<\/template>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/** Returns the balanced element that starts at `start` (an opening tag). */
export function elementAt(html, start) {
  const expression = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;
  expression.lastIndex = start;
  const voids = new Set(['img', 'br', 'input', 'meta', 'link', 'source', 'hr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'stop', 'use', 'col', 'wbr']);
  let depth = 0;
  for (let match = expression.exec(html); match; match = expression.exec(html)) {
    const [, close, tag, selfClosing] = match;
    if (selfClosing || voids.has(tag.toLowerCase())) continue;
    depth += close ? -1 : 1;
    if (depth === 0) return html.slice(start, expression.lastIndex);
  }
  throw new Error(`Unbalanced element at ${start}`);
}

/** Direct element children of the element starting at `start`. */
function childrenOf(html, start) {
  const element = elementAt(html, start);
  const children = [];
  const openEnd = element.indexOf('>') + 1;
  let cursor = openEnd;
  while (cursor < element.length) {
    const next = element.indexOf('<', cursor);
    if (next < 0 || element.startsWith('</', next)) break;
    const child = elementAt(element, next);
    children.push(child);
    cursor = next + child.length;
  }
  return children;
}

export function localPath(href) {
  const clean = href.replace(/^(?:\.\.\/|\.\/)+/, '').replace(/^https?:\/\/www\.fnp\.ae\//, '');
  if (clean === '' || clean === 'index.html') return '/';
  const withoutHtml = clean.replace(/(?:\/index)?\.html$/, '');
  return `/${withoutHtml.replace(/^\/+/, '')}`;
}

export function rewrite(html) {
  return html
    .replace(/\s(?:target|data-nimg|draggable)="[^"]*"/g, '')
    .replace(/href="([^"#?]*)(#[^"]*)?"/g, (whole, href, hash = '') => {
      if (/^(?:https?:|mailto:|tel:|javascript:)/.test(href) && !href.startsWith('https://www.fnp.ae')) return whole;
      if (href.startsWith('javascript:')) return 'href="#"';
      return `href="${localPath(href)}${hash}"`;
    })
    .replace(/(?:\.\.\/|\.\/)*_static-assets-prod\.fnp\.(ae|qa)\//g, 'https://static-assets-prod.fnp.$1/')
    .replace(/(src|srcSet|srcset)="(?:\.\.\/|\.\/)*(?:logo\.avif|pwa_logo\.png)"/g, '$1="/gnm-logo.png"')
    .replace(/(?:\.\.\/|\.\/)*_storage\.googleapis\.com\//g, 'https://storage.googleapis.com/')
    .replace(/FNP\s+Logo/gi, 'giftsnmoments')
    .replace(/Ferns\s+(?:n|N|&amp;|&)\s+Petals/gi, 'giftsnmoments')
    // Text only: a host such as static-assets-prod.fnp.ae or https://fnp.ae must keep working.
    .replace(/(?<![\w./@-])FNP\.ae\b/gi, 'giftsnmoments')
    .replace(/\bFNP\b/g, 'giftsnmoments')
    // Any remaining brand logo image (e.g. the footer's) becomes ours.
    .replace(/(<img alt="giftsnmoments"[^>]*?\ssrc=")[^"]+"/g, '$1/gnm-logo.png"')
    .replace(/class="([^"]*)"/g, (_whole, value) => `class="${value.replace(/\s+/g, ' ').trim()}"`)
    .replace(/\n\s*/g, ' ');
}

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();

const productPaths = (html) => [
  ...new Set([...html.matchAll(/href="\/gift\/([^"#?]+)"/g)].map((match) => decodeURIComponent(match[1]))),
];

/** A product rail: each tab keeps the products the capture featured, in order, plus its View All page. */
function railDescriptor(section) {
  const title = text(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(section)?.[1] ?? '');
  const background = /background-color:(#[0-9A-Fa-f]{3,8})/.exec(section)?.[1] ?? null;
  const viewAllByIndex = new Map(
    [...section.matchAll(/data-category-index="(\d+)"><a aria-label="View All" href="([^"]+)"/g)].map((match) => [match[1], match[2]]),
  );
  const firstPanel = section.search(/data-category-index="\d+" data-category-title=/);
  const tabBar = firstPanel > 0 ? section.slice(0, firstPanel) : '';
  const icons = [...tabBar.matchAll(/<button[^>]*>(?:(?!<\/button>)[\s\S])*?<img[^>]*src="([^"]+)"(?:(?!<\/button>)[\s\S])*?<\/button>/g)].map((match) => match[1]);
  const tabs = [];
  for (const match of section.matchAll(/<div class="[^"]*" data-category-index="(\d+)" data-category-title="([^"]*)">/g)) {
    const panel = elementAt(section, match.index);
    tabs.push({
      label: text(match[2]),
      icon: icons[tabs.length] ?? null,
      viewAll: viewAllByIndex.get(match[1]) ?? null,
      products: productPaths(panel),
    });
  }
  if (tabs.length === 0) {
    tabs.push({
      label: title,
      icon: null,
      viewAll: /aria-label="View All" href="([^"]+)"/.exec(section)?.[1] ?? null,
      products: productPaths(section),
    });
  }
  return { kind: 'rail', title, background, tabs };
}

/** Top-level sections of the homepage feed (descends into wrappers until there are several). */
function feedSections(page) {
  let level = page.lastIndexOf('<div', page.indexOf('infinite-scroll-component__outerdiv'));
  let sections = childrenOf(page, level);
  for (let guard = 0; sections.length < 4 && guard < 6; guard += 1) {
    const largest = sections.reduce((best, section) => (section.length > best.length ? section : best));
    level = page.indexOf(largest, level);
    sections = childrenOf(page, level);
  }
  return sections;
}

async function main() {
  const [desktopHome, desktopCategory, mobileHome] = await Promise.all([
    readFile(join(cloneRoot, 'site/index.html'), 'utf8').then(bodyOf),
    readFile(join(cloneRoot, 'site/roses/index.html'), 'utf8').then(bodyOf),
    readFile(join(cloneRoot, 'mobile-site/index.html'), 'utf8').then(bodyOf),
  ]);

  const headerStart = desktopCategory.indexOf('<div class="sticky top-0 z-100 bg-white">');
  const header = rewrite(elementAt(desktopCategory, headerStart));
  const footerStart = desktopCategory.indexOf('<div class="flex flex-col bg-white"><div class="overflow-hidden rounded-t-[24px]');
  const footer = rewrite(elementAt(desktopCategory, footerStart));

  const sections = feedSections(desktopHome);
  // The mobile capture uses different markup for banners and tile grids; rails are responsive already.
  const mobileHtml = feedSections(mobileHome).filter((section) => !/AED\s*\d/.test(section)).map(rewrite);
  const headingOf = (html) => text(/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(html)?.[1] ?? '');
  const home = sections.map((section, index) => {
    if (/AED\s*\d/.test(section)) return railDescriptor(rewrite(section));
    const html = rewrite(section);
    const heading = headingOf(html);
    const mobile = heading
      ? mobileHtml.find((candidate) => headingOf(candidate) === heading)
      : index === 0 ? mobileHtml.find((candidate) => !headingOf(candidate)) : undefined;
    return mobile ? { kind: 'html', html, mobileHtml: mobile } : { kind: 'html', html };
  });

  await mkdir(outDir, { recursive: true });
  const banner = '/* Generated by scripts/extract-storefront-shell.mjs from the captured storefront. Do not edit. */\n';
  await writeFile(join(outDir, 'header.ts'), `${banner}export const desktopHeaderHtml = ${JSON.stringify(header)};\n`);
  await writeFile(join(outDir, 'footer.ts'), `${banner}export const footerHtml = ${JSON.stringify(footer)};\n`);
  await writeFile(
    join(outDir, 'home.ts'),
    `${banner}export type HomeSection =\n  | { kind: 'html'; html: string; mobileHtml?: string }\n  | {\n      kind: 'rail';\n      title: string;\n      background: string | null;\n      tabs: Array<{ label: string; icon: string | null; viewAll: string | null; products: string[] }>;\n    };\n\nexport const homeSections: HomeSection[] = ${JSON.stringify(home, null, 1)};\n`,
  );
  process.stdout.write(
    `${JSON.stringify({ header: header.length, footer: footer.length, sections: home.map((section) => section.kind === 'rail' ? `rail:${section.title}:${section.tabs.length}` : `html:${section.html.length}${section.mobileHtml ? `+m${section.mobileHtml.length}` : ''}`) }, null, 2)}\n`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
