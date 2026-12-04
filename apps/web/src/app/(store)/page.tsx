import { HomeView } from '../../storefront/views/HomeView';

export const revalidate = 300;

export default function HomePage() {
  return <HomeView locale="en" />;
}
