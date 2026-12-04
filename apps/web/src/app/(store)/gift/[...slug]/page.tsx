import type { Metadata } from 'next';
import { ProductView, productMetadata } from '../../../../storefront/views/ProductView';

interface Props {
  params: Promise<{ slug: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata((await params).slug, 'en');
}

export default async function ProductPage({ params }: Props) {
  return <ProductView segments={(await params).slug} locale="en" />;
}
