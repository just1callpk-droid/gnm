import fs from 'node:fs/promises';
import path from 'node:path';

export const referenceRootNames = ['site', 'mobile-site', 'ar-site', 'rendered-site'] as const;
export type ReferenceRootName = (typeof referenceRootNames)[number];

export interface StoreBridgeConfig {
  apiUrl: string;
  storefrontDomain: string;
}

export interface ReferenceFile {
  body: Buffer;
  filePath: string;
}

function cloneRoot(): string {
  return process.env.REFERENCE_CLONE_ROOT ?? path.resolve(process.cwd(), '../../..');
}

export function referenceRoot(name: ReferenceRootName): string {
  return path.join(cloneRoot(), name);
}

export function isPathInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function selectReferenceRoots(pathname: string, userAgent: string): ReferenceRootName[] {
  if (/^\/flowers(?:\/|\.html$|$)/.test(pathname)) {
    return ['rendered-site', 'site', 'ar-site'];
  }
  if (/^\/ar(?:\/|\.html$|$)/.test(pathname)) {
    return ['ar-site', 'site', 'rendered-site'];
  }
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) {
    return ['mobile-site', 'site', 'ar-site', 'rendered-site'];
  }
  return ['site', 'ar-site', 'rendered-site'];
}

export function buildReferenceCandidates(pathname: string): string[] {
  const extensionless = pathname.endsWith('.html')
    ? pathname.slice(0, -'.html'.length)
    : null;
  return [
    pathname,
    ...(extensionless ? [`${extensionless}/index.html`] : []),
    `${pathname.replace(/\/$/, '')}/index.html`,
    `${pathname}.html`,
  ];
}

function decodedPathname(pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname);
    return decoded.startsWith('/') ? decoded : `/${decoded}`;
  } catch {
    return null;
  }
}

async function existingFile(root: string, candidatePathname: string): Promise<string | null> {
  const absolute = path.resolve(root, `.${candidatePathname}`);
  if (!isPathInside(root, absolute)) return null;
  try {
    const stats = await fs.stat(absolute);
    return stats.isFile() ? absolute : null;
  } catch {
    return null;
  }
}

export async function readReferenceDocument(
  pathname: string,
  userAgent: string,
): Promise<ReferenceFile | null> {
  const decoded = decodedPathname(pathname);
  if (!decoded) return null;
  for (const name of selectReferenceRoots(decoded, userAgent)) {
    const root = referenceRoot(name);
    for (const candidate of buildReferenceCandidates(decoded)) {
      const filePath = await existingFile(root, candidate);
      if (filePath) return { body: await fs.readFile(filePath), filePath };
    }
  }
  return null;
}

export async function readReferenceAsset(assetPath: string): Promise<ReferenceFile | null> {
  const decoded = decodedPathname(assetPath);
  if (!decoded) return null;
  for (const name of referenceRootNames) {
    const root = referenceRoot(name);
    const filePath = await existingFile(root, decoded);
    if (filePath) return { body: await fs.readFile(filePath), filePath };
  }
  return null;
}

function rewriteAssetUrls(html: string): string {
  const capturedPath = /(["'(=,\s])(?:\.\.\/|\.\/|\/)*((?:_next|_static-assets-prod\.fnp\.(?:ae|qa))\/[^"'()\s<>]*)/gi;
  return html
    .replace(capturedPath, '$1/reference-assets/$2')
    .replace(/((?:src|href)=["'])(?:\.\.\/|\.\/|\/)*(logo\.avif|manifest\.json|pwa_logo\.png|favicon[^"']*\.ico)(["'])/gi, '$1/reference-assets/$2$3');
}

function rebrandReferenceHtml(html: string): string {
  const protectedAssetHosts = [
    '/reference-assets/_static-assets-prod.fnp.ae',
    '/reference-assets/_static-assets-prod.fnp.qa',
  ] as const;
  const protectedHtml = protectedAssetHosts.reduce(
    (value, host, index) => value.replaceAll(host, `__GNM_CAPTURED_ASSET_HOST_${index}__`),
    html,
  );
  const branded = protectedHtml
    .replaceAll('/reference-assets/logo.avif', '/gnm-logo.png')
    .replaceAll('/reference-assets/pwa_logo.png', '/gnm-logo.png')
    .replace(/\/reference-assets\/favicon[^"'\\\s<>]*\.ico/gi, '/gnm-logo.png')
    .replaceAll('/reference-assets/manifest.json', '/gnm-manifest.json')
    .replaceAll('logo.avif', '/gnm-logo.png')
    .replaceAll('pwa_logo.png', '/gnm-logo.png')
    .replace(/favicon[^"'\\\s<>]*\.ico/gi, '/gnm-logo.png')
    .replace(/(<meta\s+name=["'](?:apple-mobile-web-app-title|application-name)["']\s+content=["'])[^"']*(["'])/gi, '$1giftsnmoments$2')
    .replace(/FNP\s+Logo/gi, 'GNM Logo')
    .replace(/\bfnp-logo\b/gi, 'gnm-logo')
    .replace(/Ferns\s+(?:n|N|&)\s+Petals/gi, 'giftsnmoments')
    .replace(/\bFNP\.ae\b/gi, 'giftsnmoments')
    .replace(/\bFNP\s+(?:UAE|AE)\b/gi, 'giftsnmoments UAE')
    .replace(/\bFNP\b/g, 'giftsnmoments');

  return protectedAssetHosts.reduce(
    (value, host, index) => value.replaceAll(`__GNM_CAPTURED_ASSET_HOST_${index}__`, host),
    branded,
  );
}

export function rewriteReferenceHtml(html: string, config: StoreBridgeConfig): string {
  const safeConfig = JSON.stringify(config).replaceAll('<', '\\u003c');
  const bridge = `<script>window.__GNM_STORE_CONFIG__=${safeConfig};</script><script src="/store-bridge.js" defer></script>`;
  const rewritten = rebrandReferenceHtml(rewriteAssetUrls(html))
    .replace(
      /(<span aria-hidden="true" class="[^"]*text-slate-(?:500|600)[^"]*inline-block">)<\/span>/g,
      "$1Search 'Anniversary Gifts' 💐</span>",
    );
  return rewritten.includes('</body>')
    ? rewritten.replace('</body>', `${bridge}</body>`)
    : `${rewritten}${bridge}`;
}

export function contentType(filePath: string): string {
  const types: Record<string, string> = {
    '.avif': 'image/avif',
    '.css': 'text/css; charset=utf-8',
    '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  };
  return types[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}
