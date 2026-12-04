import { Element } from 'html-react-parser';
import Link from 'next/link';
import type { Market } from '../lib/market';
import { desktopHeaderHtml } from './generated/header';
import { AccountButton, CartButton } from './CartButton';
import { CapturedHtml, hasClass, type Replacer } from './html';
import { MarketPicker } from './MarketPicker';
import { MegaMenu } from './MegaMenu';
import { SearchBox } from './SearchBox';

const DESKTOP_ID = 'gnm-desktop-header';

export function StoreHeader({ market }: { market: Market }) {
  const replacers: Replacer[] = [
    (node) =>
      node.name === 'div' && hasClass(node, 'inline-block') && node.children.some(
        (child) => child instanceof Element && hasClass(child, 'min-w-[154px]'),
      )
        ? <MarketPicker current={market.code} variant="location" />
        : undefined,
    (node) =>
      node.name === 'div' && hasClass(node, 'relative') && node.children.some(
        (child) => child instanceof Element && child.attribs['aria-label'] === 'Select currency',
      )
        ? <MarketPicker current={market.code} variant="currency" />
        : undefined,
    (node) =>
      node.name === 'div' && hasClass(node, 'min-w-[260px]') && hasClass(node, 'w-[60%]') ? <SearchBox /> : undefined,
    (node) => (node.attribs.id === 'cart-icon-button' ? <CartButton /> : undefined),
    (node) => (node.attribs.id === 'my-account-icon' ? <AccountButton /> : undefined),
  ];
  return (
    <>
      <div id={DESKTOP_ID} className="hidden lg:block sticky top-0 z-100">
        <CapturedHtml html={desktopHeaderHtml} replacers={replacers} />
        <MegaMenu rootId={DESKTOP_ID} />
      </div>
      <MobileHeader market={market} />
    </>
  );
}

function MobileHeader({ market }: { market: Market }) {
  return (
    <div className="lg:hidden sticky top-0 z-[110] w-full bg-white border-b-[0.5px] border-slate-100">
      <div className="flex justify-between items-center gap-3 px-4 py-2">
        <Link href="/" aria-label="Go to homepage" className="shrink-0">
          <img src="/gnm-logo.png" alt="giftsnmoments" width={64} height={31} />
        </Link>
        <MarketPicker current={market.code} variant="location" />
        <div className="flex items-center gap-2">
          <CartButton />
        </div>
      </div>
      <div className="px-4 pb-3">
        <SearchBox compact />
      </div>
    </div>
  );
}
