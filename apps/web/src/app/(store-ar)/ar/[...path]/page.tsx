import type { Metadata } from 'next';
import { CatalogView, catalogMetadata } from '../../../../storefront/views/CatalogView';

interface Props {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return catalogMetadata((await params).path, 'ar');
}

export default async function ArabicCatalogPage({ params, searchParams }: Props) {
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? '1', 10) || 1);
  return <CatalogView segments={(await params).path} page={page} locale="ar" />;
}
