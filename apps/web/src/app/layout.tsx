import type { Metadata } from 'next';
import { ConditionalHeader } from '../components/ConditionalHeader';
import './globals.css';

export const metadata: Metadata = {
  title: 'Flowers, Cakes & Gifts Online | giftsnmoments',
  description: 'Send flowers, cakes and gifts across UAE with giftsnmoments.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <ConditionalHeader />
        <main>{children}</main>
      </body>
    </html>
  );
}
