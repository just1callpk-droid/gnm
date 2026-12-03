'use client';

import { usePathname } from 'next/navigation';
import { Header } from './Header';

export function ConditionalHeader() {
  const pathname = usePathname();
  return pathname.startsWith('/admin') ? null : <Header />;
}
