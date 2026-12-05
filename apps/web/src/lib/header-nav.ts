import 'server-only';
import { htmlToDOM, type DOMNode, type Element } from 'html-react-parser';
import { desktopHeaderHtml as arabicHeaderHtml } from '../storefront/generated/ar/header';
import { desktopHeaderHtml } from '../storefront/generated/header';
import type { Locale } from './i18n';

/** One top-level header menu and its mega-menu columns, read from the captured header. */
export interface NavMenu {
  label: string;
  href: string;
  groups: Array<{ title: string; links: NavLink[] }>;
}

export interface NavLink {
  label: string;
  href: string;
}

const classes = (node: Element) => (node.attribs.class ?? '').split(/\s+/);

// htmlToDOM's nodes come from its own copy of domhandler, so class checks are unreliable; use the node type.
const isElement = (node: DOMNode): node is Element => node.type === 'tag' || node.type === 'script' || node.type === 'style';
const isText = (node: DOMNode): node is DOMNode & { data: string } => node.type === 'text';

function walk(nodes: DOMNode[], visit: (node: Element) => void): void {
  for (const node of nodes) {
    if (isElement(node)) {
      visit(node);
      walk(node.children as DOMNode[], visit);
    }
  }
}

function find(nodes: DOMNode[], test: (node: Element) => boolean): Element[] {
  const found: Element[] = [];
  walk(nodes, (node) => {
    if (test(node)) found.push(node);
  });
  return found;
}

function text(node: DOMNode): string {
  if (isText(node)) return node.data;
  if (isElement(node)) return (node.children as DOMNode[]).map(text).join('');
  return '';
}

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
/** Language-neutral path: the Arabic capture links to "/ar/..."; callers add the prefix back with localePath. */
const neutral = (href: string) => href.replace(/^\/ar(?=\/|$)/, '') || '/';

function parse(html: string): NavMenu[] {
  const dom = htmlToDOM(html) as DOMNode[];
  const items = find(dom, (node) => node.name === 'a' && (node.attribs.id ?? '').startsWith('nav-item-'));
  const shell = find(dom, (node) => node.name === 'div' && ['fixed', 'left-0', 'right-0', 'bg-white', 'z-20'].every((name) => classes(node).includes(name)))[0];
  const panels = shell
    ? (shell.children as DOMNode[])
        .filter((child): child is Element => isElement(child) && child.name === 'div')
        .flatMap((child) =>
          (child.children as DOMNode[]).filter(
            (panel): panel is Element => isElement(panel) && panel.name === 'div' && classes(panel).includes('absolute') && classes(panel).includes('inset-0'),
          ),
        )
    : [];
  let panelIndex = 0;
  return items.map((item) => {
    const hasPanel = find(item.children as DOMNode[], (node) => node.name === 'svg').length > 0;
    const panel = hasPanel ? panels[panelIndex++] : undefined;
    const groups: NavMenu['groups'] = [];
    if (panel) {
      // Each column is a <p> title followed by a <ul> of links.
      for (const title of find(panel.children as DOMNode[], (node) => node.name === 'p')) {
        const list = (title.parent?.children as DOMNode[] | undefined)?.find((node): node is Element => isElement(node) && node.name === 'ul');
        const links = list
          ? find(list.children as DOMNode[], (node) => node.name === 'a' && Boolean(node.attribs.href)).map((link) => ({
              label: clean(link.attribs['aria-label'] ?? text(link)),
              href: neutral(link.attribs.href!),
            }))
          : [];
        if (links.length) groups.push({ title: clean(text(title)), links });
      }
    }
    return { label: clean(text(item)), href: neutral(item.attribs.href ?? '/'), groups };
  });
}

const cache = new Map<Locale, NavMenu[]>();

/** Header menus for the mobile menu; parsed once per language. */
export function headerNav(locale: Locale): NavMenu[] {
  let menus = cache.get(locale);
  if (!menus) {
    menus = parse(locale === 'ar' ? arabicHeaderHtml : desktopHeaderHtml);
    cache.set(locale, menus);
  }
  return menus;
}

/** Every distinct header destination with a short name, used as search suggestions. */
export function searchSuggestionIndex(locale: Locale): NavLink[] {
  const seen = new Set<string>();
  const out: NavLink[] = [];
  const add = (label: string, href: string) => {
    const key = label.toLowerCase();
    if (!label || href === '/' || seen.has(key) || /^(all|view all|shop all)\b/i.test(label)) return;
    seen.add(key);
    out.push({ label, href });
  };
  const menus = headerNav(locale);
  // Top-level menus first, so "Flowers" leads to /flowers rather than a seasonal sub-link.
  for (const menu of menus) add(menu.label.replace(/[^\p{L}\p{N}&' ]/gu, '').trim(), menu.href);
  for (const menu of menus) for (const group of menu.groups) for (const link of group.links) add(link.label, link.href);
  return out;
}
