import type { Metadata } from 'next';
import '../../../storefront/store-css';
import { StoreShell } from '../../../storefront/StoreShell';

export const metadata: Metadata = {
  title: 'giftsnmoments | هدايا وزهور وكيك',
  alternates: { languages: { en: '/', ar: '/ar' } },
};

export default function ArabicStoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <StoreShell locale="ar">{children}</StoreShell>;
}
