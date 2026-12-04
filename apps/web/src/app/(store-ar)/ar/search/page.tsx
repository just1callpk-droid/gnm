import type { Metadata } from 'next';
import { SearchView } from '../../../../storefront/views/SearchView';

export const metadata: Metadata = { title: 'بحث | giftsnmoments', robots: { index: false } };

export default async function ArabicSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return <SearchView query={((await searchParams).q ?? '').trim().slice(0, 100)} locale="ar" />;
}
