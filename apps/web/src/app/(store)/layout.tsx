import { currentMarket } from '../../lib/market-server';
import { StoreFooter } from '../../storefront/StoreFooter';
import { StoreHeader } from '../../storefront/StoreHeader';
import '../storefront-css/ae3a1e1440e978e1.css';
import '../storefront-css/e96465483b92a34a.css';
import '../storefront-css/96215bb6e20192cf.css';
import '../storefront-css/d46de78b3e2b2936.css';
import '../storefront-css/store-extras.css';

export default async function StoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const market = await currentMarket();
  return (
    <div className="dm_sans_a14ff433-module__OkhNkq__variable antialiased font-sans bg-white text-slate-900">
      <StoreHeader market={market} />
      <main id="main-content">{children}</main>
      <StoreFooter />
    </div>
  );
}
