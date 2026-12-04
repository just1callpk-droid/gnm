import type { Metadata } from 'next';
import { ProductView, productMetadata } from '../../../../../storefront/views/ProductView';

interface Props {
  params: Promise<{ slug: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return productMetadata((await params).slug, 'ar');
}

export default async function ArabicProductPage({ params }: Props) {
  return <ProductView segments={(await params).slug} locale="ar" />;
}
