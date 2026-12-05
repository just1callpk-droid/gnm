import type { Metadata } from 'next';
import '../../storefront/store-css';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Cart and checkout use their own header with the step tracker, like fnp, instead of the store header and footer. */
export default function CheckoutLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="dm_sans_a14ff433-module__OkhNkq__variable antialiased font-sans bg-[#F7F8FA] text-slate-900 min-h-screen" dir="ltr" lang="en">
      <main id="main-content">{children}</main>
    </div>
  );
}
