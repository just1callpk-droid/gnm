import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Flowers, Cakes & Gifts Online | giftsnmoments',
  description: 'Send flowers, cakes and gifts across Pakistan and the UAE with giftsnmoments.',
  icons: { icon: '/gnm-logo.png' },
  manifest: '/gnm-manifest.json',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}
