import '../../storefront/store-css';
import { StoreShell } from '../../storefront/StoreShell';

export default function StoreLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <StoreShell locale="en">{children}</StoreShell>;
}
