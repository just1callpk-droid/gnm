import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PaymentPage } from '../../../storefront/checkout/PaymentPage';

export const metadata: Metadata = { title: 'Checkout | giftsnmoments' };

export default function Page() {
  return (
    <Suspense>
      <PaymentPage />
    </Suspense>
  );
}
