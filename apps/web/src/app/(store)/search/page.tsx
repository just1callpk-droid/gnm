import type { Metadata } from 'next';
import { SearchView } from '../../../storefront/views/SearchView';

export const metadata: Metadata = { title: 'Search | giftsnmoments', robots: { index: false } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return <SearchView query={((await searchParams).q ?? '').trim().slice(0, 100)} locale="en" />;
}
