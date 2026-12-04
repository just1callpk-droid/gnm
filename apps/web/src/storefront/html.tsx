import parse, { Element, type DOMNode, type HTMLReactParserOptions } from 'html-react-parser';
import type { ReactNode } from 'react';

export type Replacer = (node: Element) => ReactNode | undefined;

/**
 * Renders captured storefront markup as React elements on the server.
 * `replacers` swap specific nodes (matched by attributes) for live components.
 */
export function CapturedHtml({ html, replacers = [] }: { html: string; replacers?: Replacer[] }) {
  const options: HTMLReactParserOptions = {
    replace(node: DOMNode) {
      if (!(node instanceof Element)) return undefined;
      for (const replacer of replacers) {
        const replacement = replacer(node);
        if (replacement !== undefined) return <>{replacement}</>;
      }
      return undefined;
    },
  };
  return <>{parse(html, options)}</>;
}

export const hasClass = (node: Element, value: string) => (node.attribs.class ?? '').split(/\s+/).includes(value);

/** Plain text of a parsed node, for matching captured blocks by their wording. */
export function textOf(node: DOMNode): string {
  if (node.type === 'text') return (node as unknown as { data: string }).data;
  if (node instanceof Element) return node.children.map((child) => textOf(child as DOMNode)).join('');
  return '';
}
