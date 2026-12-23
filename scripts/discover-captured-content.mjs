/**
 * Extracts content pages from the capture into data/content-import.json for
 * apps/api/scripts/load-captured-content.ts:
 *   - static pages (about us, contact, FAQs, terms, privacy) and the article/quote pages,
 *     kept as the captured markup (styled by the captured CSS);
 *   - WordPress blog posts, reduced to title, date and post body.
 * Slugs use the product convention: /blog/x -> blog--x.
 *   node scripts/discover-captured-content.mjs
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bodyOf, elementAt, rewrite } from './extract-storefront-shell.mjs';

const storeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = resolve(process.env.GNM_CLONE_SITE ?? resolve(storeRoot, '../Unified Inbox/archive/fnp-ae-clone/site'));

const STATIC_PAGES = ['about-us', 'contact-us', 'faqs', 'privacy-policy', 'terms-conditions'];

const decode = (value) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;|&#8217;|&rsquo;/g, "'")
    .replace(/&#8216;|&lsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)));
const text = (html) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const escapeHtml = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const brand = (value) =>
  value.replace(/Ferns\s+(?:n|N|&amp;|&)\s+Petals/gi, 'giftsnmoments').replace(/(?<![\w./@-])FNP\.ae\b/gi, 'giftsnmoments').replace(/\bFNP\b/g, 'giftsnmoments');

function excerpt(html) {
  const plain = brand(text(html)).replace(/^(?:Image Source:\s*\S+\s*)?(?:Key Takeaways\s*)?/i, '');
  return plain.length > 180 ? `${plain.slice(0, 177).replace(/\s+\S*$/, '')}…` : plain;
}

/** The captured Next.js page body (between the header and the footer). */
function capturedMain(html) {
  const body = bodyOf(html);
  const start = body.search(/<(?:div|main)[^>]*class="min-h-screen bg-white ?"/);
  if (start < 0) return null;
  return rewrite(elementAt(body, start));
}

/** FAQ answers only exist in the page's data payload; rebuild them as <details>. */
function faqHtml(html) {
  const items = [];
  for (const match of html.matchAll(/\\"question\\":\\"((?:[^"\\]|\\\\.)*?)\\",\\"answer\\":\\"((?:[^"\\]|\\\\.)*?)\\"/g)) {
    const unescape = (value) => JSON.parse(`"${value.replace(/\\\\/g, '\\')}"`);
    const question = unescape(match[1]);
    if (items.some((item) => item.question === question)) continue;
    items.push({ question, answer: unescape(match[2]) });
  }
  if (items.length === 0) return null;
  const list = items
    .map(
      ({ question, answer }) =>
        `<details class="border-b border-slate-200 last:border-b-0"><summary class="flex w-full cursor-pointer items-start justify-between gap-4 py-4 font-dmSans text-base font-semibold text-slate-900">${escapeHtml(brand(question))}</summary><div class="pb-4 font-dmSans text-sm leading-6 text-slate-700 md:text-base">${escapeHtml(brand(answer)).split(/\n{2,}/).map((part) => `<p class="mb-3">${part.replace(/\n/g, '<br>')}</p>`).join('')}</div></details>`,
    )
    .join('');
  return `<div class="min-h-screen bg-white"><div class="mx-auto max-w-7xl px-4 py-4 md:px-8 md:py-12 lg:px-12 lg:py-16"><div class="mb-8 text-center md:mb-12"><h1 class="font-dmSans mb-4 text-3xl font-semibold leading-tight tracking-tight text-slate-900 md:text-4xl lg:text-5xl">FAQ</h1><p class="font-dmSans text-base font-normal leading-6 text-slate-600 md:text-lg">Frequently Asked Questions</p></div><div class="rounded-2xl border border-slate-200 px-4 md:px-6">${list}</div></div></div>`;
}

function capturedPage(slug, html) {
  const main = slug === 'faqs' ? faqHtml(html) : capturedMain(html);
  if (!main) return null;
  const title = brand(text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(main)?.[1] ?? '')) || slug;
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1];
  return {
    slug,
    title,
    body: main,
    seoTitle: brand(decode(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? title)).slice(0, 200),
    seoDescription: description ? brand(decode(description)).slice(0, 300) : excerpt(main),
  };
}

function blogBody(post) {
  return post
    .replace(/<div id="ez-toc-container"[\s\S]*?<\/nav>\s*<\/div>/g, '')
    .replace(/<(?:div|section)[^>]*class="[^"]*(?:sharedaddy|jp-relatedposts|vce-share|addtoany)[^"]*"[\s\S]*$/g, '')
    .replace(/\sstyle="[^"]*"/g, '')
    .replace(/\s(?:srcset|sizes|loading|decoding)="[^"]*"/g, '')
    .replace(/(src|href)="(?:\.\.\/)+images\//g, '$1="https://www.fnp.ae/images/');
}

function blogPost(slug, html) {
  const body = bodyOf(html);
  const title = /<h1 class="entry-title">([\s\S]*?)<\/h1>/.exec(body)?.[1];
  const start = body.indexOf('<div class="entry-content">');
  if (!title || start < 0) return null;
  const content = blogBody(elementAt(body, start).replace(/^<div class="entry-content">|<\/div>$/g, ''));
  const date = /<span class="updated">([^<]+)<\/span>/.exec(body)?.[1]?.trim();
  const published = date && !Number.isNaN(Date.parse(date)) ? new Date(`${date} 12:00 UTC`).toISOString() : undefined;
  const cleanTitle = brand(text(title));
  const article = rewrite(
    `<article class="mx-auto max-w-3xl px-4 py-8 md:py-12"><nav class="mb-4 text-sm text-slate-500"><a href="/">Home</a> › <a href="/blog">Blog</a></nav><h1 class="font-dmSans mb-3 text-2xl font-semibold leading-tight tracking-tight text-slate-900 md:text-4xl">${escapeHtml(cleanTitle)}</h1>${date ? `<p class="font-dmSans mb-8 text-sm text-slate-500">${escapeHtml(date)}</p>` : ''}<div class="store-prose font-dmSans text-slate-700">${content}</div></article>`,
  );
  return {
    slug,
    title: cleanTitle,
    body: article,
    seoTitle: cleanTitle.slice(0, 200),
    seoDescription: excerpt(content),
    ...(published ? { publishedAt: published } : {}),
  };
}

async function pagesUnder(directory) {
  const found = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name === 'index.html') found.push(path);
    }
  }
  await walk(directory);
  return found;
}

/** The CDN does not serve product shots under /images/pr/; the main host does. */
const fixImages = (page) => ({ ...page, body: page.body.replace(/https:\/\/static-assets-prod\.fnp\.ae\/images\/pr\//g, 'https://www.fnp.ae/images/pr/') });

const slugFor = (file) => relative(site, dirname(file)).split('/').join('--').toLowerCase();

async function main() {
  const pages = [];
  const skipped = [];
  for (const name of STATIC_PAGES) {
    const page = capturedPage(name, await readFile(join(site, name, 'index.html'), 'utf8'));
    if (page) pages.push(page); else skipped.push(name);
  }
  for (const section of ['article', 'quotes']) {
    for (const file of await pagesUnder(join(site, section))) {
      const page = capturedPage(slugFor(file), await readFile(file, 'utf8'));
      if (page) pages.push(page); else skipped.push(slugFor(file));
    }
  }
  for (const entry of await readdir(join(site, 'blog'))) {
    if (['author', 'category', 'tag', 'page'].includes(entry)) continue;
    const file = join(site, 'blog', entry, 'index.html');
    if (!(await stat(file).catch(() => null))) continue;
    const post = blogPost(`blog--${entry.toLowerCase()}`, await readFile(file, 'utf8'));
    if (post) pages.push(post); else skipped.push(`blog--${entry}`);
  }
  const valid = pages.map(fixImages).filter((page) => /^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/.test(page.slug) && page.slug.length <= 200);
  await mkdir(join(storeRoot, 'data'), { recursive: true });
  await writeFile(join(storeRoot, 'data/content-import.json'), JSON.stringify(valid));
  const count = (prefix) => valid.filter((page) => page.slug.startsWith(prefix)).length;
  process.stdout.write(`${JSON.stringify({ pages: valid.length, blog: count('blog--'), article: count('article'), quotes: count('quotes'), invalidSlugs: pages.length - valid.length, skipped })}\n`);
}

await main();
