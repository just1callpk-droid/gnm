import type { Metadata } from 'next';
import { CartPage } from '../../../storefront/checkout/CartPage';

export const metadata: Metadata = { title: 'Cart | giftsnmoments' };

export default function Page() {
  return <CartPage />;
}
