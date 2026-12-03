import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildReferenceCandidates,
  isPathInside,
  rewriteReferenceHtml,
  selectReferenceRoots,
} from './reference-storefront';

describe('reference storefront renderer', () => {
  it('rewrites original captured assets without changing storefront markup', () => {
    const html = [
      '<link rel="stylesheet" href="_next/static/chunks/site.css">',
      '<img src="./_static-assets-prod.fnp.ae/images/rose.avif">',
      '<img srcset="../_static-assets-prod.fnp.qa/images/rose-1x.avif 1x, ../_static-assets-prod.fnp.qa/images/rose-2x.avif 2x">',
      '<span style="mask-image:url(../_static-assets-prod.fnp.qa/icons/cart.svg)"></span>',
      '<script src="/_next/static/chunks/app.js"></script>',
      '<script>self.__next_f.push([1,"hydrate"])</script>',
      '<script type="application/ld+json">{"@type":"Product"}</script>',
      '<a href="/gift/red-roses.html">Roses</a>',
      '</body>',
    ].join('');

    const rendered = rewriteReferenceHtml(html, {
      apiUrl: 'http://localhost:3001',
      storefrontDomain: 'localhost',
    });

    expect(rendered).toContain('href="/reference-assets/_next/static/chunks/site.css"');
    expect(rendered).toContain('src="/reference-assets/_static-assets-prod.fnp.ae/images/rose.avif"');
    expect(rendered).toContain('srcset="/reference-assets/_static-assets-prod.fnp.qa/images/rose-1x.avif 1x, /reference-assets/_static-assets-prod.fnp.qa/images/rose-2x.avif 2x"');
    expect(rendered).toContain('url(/reference-assets/_static-assets-prod.fnp.qa/icons/cart.svg)');
    expect(rendered).not.toContain('../_static-assets-prod');
    expect(rendered).toContain('src="/reference-assets/_next/static/chunks/app.js"');
    expect(rendered).toContain('__next_f');
    expect(rendered).toContain('<script type="application/ld+json">{"@type":"Product"}</script>');
    expect(rendered).toContain('<a href="/gift/red-roses.html">Roses</a>');
    expect(rendered).toContain('window.__GNM_STORE_CONFIG__');
    expect(rendered).toContain('src="/store-bridge.js"');
  });

  it('rebrands captured storefront content while preserving legacy asset host paths', () => {
    const html = [
      '<meta name="apple-mobile-web-app-title" content="FNP">',
      '<meta name="application-name" content="FNP">',
      '<title>Flowers & Gifts - fnp.ae</title>',
      '<meta name="description" content="Order gifts from FNP.ae and Ferns N Petals">',
      '<link rel="manifest" href="manifest.json">',
      '<link rel="icon" href="favicon.ico">',
      '<a id="fnp-logo" aria-label="FNP home"><img alt="FNP Logo" src="logo.avif"></a>',
      '<img src="_static-assets-prod.fnp.ae/images/product.jpg">',
      '<script>self.__next_f.push([1,"FNP Logo|logo.avif|FNP.ae"])</script>',
      '<p>Ferns n Petals delivers with FNP across UAE.</p>',
      '</body>',
    ].join('');

    const rendered = rewriteReferenceHtml(html, {
      apiUrl: 'http://localhost:4000/api/v1',
      storefrontDomain: 'localhost',
    });

    expect(rendered).toContain('content="giftsnmoments"');
    expect(rendered).toContain('<title>Flowers & Gifts - giftsnmoments</title>');
    expect(rendered).toContain('src="/gnm-logo.png"');
    expect(rendered).toContain('alt="GNM Logo"');
    expect(rendered).toContain('id="gnm-logo"');
    expect(rendered).toContain('href="/gnm-manifest.json"');
    expect(rendered).toContain('href="/gnm-logo.png"');
    expect(rendered).toContain('giftsnmoments delivers with giftsnmoments across UAE.');
    expect(rendered).toContain('/reference-assets/_static-assets-prod.fnp.ae/images/product.jpg');
    const withoutLegacyAssetPaths = rendered.replaceAll(
      '/reference-assets/_static-assets-prod.fnp.ae',
      '/reference-assets/captured-production-assets',
    );
    expect(withoutLegacyAssetPaths).not.toMatch(/Ferns\s+[Nn]\s+Petals|FNP\.ae|fnp\.ae|FNP Logo|logo\.avif/);
  });

  it('selects the captured responsive and locale roots', () => {
    expect(selectReferenceRoots('/gift/rose.html', 'Mozilla/5.0 iPhone')).toEqual([
      'mobile-site',
      'site',
      'ar-site',
      'rendered-site',
    ]);
    expect(selectReferenceRoots('/ar/gift/rose.html', 'Mozilla/5.0')).toEqual([
      'ar-site',
      'site',
      'rendered-site',
    ]);
    expect(selectReferenceRoots('/flowers.html', 'Mozilla/5.0')).toEqual([
      'rendered-site',
      'site',
      'ar-site',
    ]);
  });

  it('supports both exported folder and html route shapes', () => {
    expect(buildReferenceCandidates('/gift/red-roses.html')).toEqual([
      '/gift/red-roses.html',
      '/gift/red-roses/index.html',
      '/gift/red-roses.html/index.html',
      '/gift/red-roses.html.html',
    ]);
  });

  it('rejects traversal outside a captured root', () => {
    const root = path.resolve('/tmp/reference-site');
    expect(isPathInside(root, path.resolve(root, 'gift/rose/index.html'))).toBe(true);
    expect(isPathInside(root, path.resolve(root, '../secret'))).toBe(false);
  });
});
