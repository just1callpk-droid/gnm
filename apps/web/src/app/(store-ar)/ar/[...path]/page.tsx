import type { Metadata } from 'next';
import { CatalogView, catalogMetadata } from '../../../../storefront/views/CatalogView';

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return catalogMetadata((await params).path, 'ar');
}

export default async function ArabicCatalogPage({ params, searchParams }: Props) {
  const query = await searchParams;
  const rawPage = Array.isArray(query.page) ? query.page[0] : query.page;
  const page = Math.max(1, Number.parseInt(rawPage ?? '1', 10) || 1);
  return <CatalogView segments={(await params).path} page={page} locale="ar" query={query} />;
}
