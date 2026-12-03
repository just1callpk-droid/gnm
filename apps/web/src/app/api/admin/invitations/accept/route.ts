import { NextResponse } from 'next/server';
import { adminApiUrl } from '../../../../../lib/admin-auth';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const response = await fetch(adminApiUrl('/admin/invitations/accept'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: await request.text(),
    cache: 'no-store',
  });
  if (response.status === 204) return new Response(null, { status: 204 });
  return NextResponse.json(await response.json(), { status: response.status });
}
