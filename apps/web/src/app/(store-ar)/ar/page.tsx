import { HomeView } from '../../../storefront/views/HomeView';

export const revalidate = 300;

export default function ArabicHomePage() {
  return <HomeView locale="ar" />;
}
