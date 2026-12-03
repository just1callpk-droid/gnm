import { contentType, readReferenceAsset } from '../../../lib/reference-storefront';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ path: string[] }>;
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const params = await context.params;
  const file = await readReferenceAsset(`/${params.path.join('/')}`);
  if (!file) return new Response('Asset not found', { status: 404 });
  return new Response(new Uint8Array(file.body), {
    headers: {
      'cache-control': 'public, max-age=31536000, immutable',
      'content-type': contentType(file.filePath),
    },
  });
}
