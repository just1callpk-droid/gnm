import 'server-only';
import { cookies } from 'next/headers';
import { MARKET_COOKIE, parseMarket, type Market } from './market';

export async function currentMarket(): Promise<Market> {
  return parseMarket((await cookies()).get(MARKET_COOKIE)?.value);
}
