'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatMoney } from '../../../lib/catalog';
import { loadCart, removeCartLine, type CartView } from '../../../lib/cart';

export default function CartPage() {
  const [cart, setCart] = useState<CartView | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => { void loadCart().then(setCart).catch(() => { setError('Could not load your bag. Please refresh.'); setCart(null); }); }, []);

  async function remove(sku: string) {
    try { setCart(await removeCartLine(sku)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not update your bag.'); }
  }

  if (cart === undefined) return <div className="checkout-shell"><p>Loading your bag…</p></div>;
  if (!cart || cart.lines.length === 0) return <div className="checkout-shell empty-bag"><h1>Your bag is empty</h1>{error ? <p className="form-message">{error}</p> : null}<p>Find something thoughtful for someone special.</p><Link className="primary-button" href="/">Continue shopping</Link></div>;

  return <div className="checkout-shell"><h1>Your bag</h1>{error ? <p className="form-message">{error}</p> : null}<div className="cart-layout"><section className="cart-lines">{cart.lines.map((line) => <article className="cart-line" key={line.variantSku}>{line.imageUrl ? <img src={line.imageUrl} alt="" /> : <div className="cart-image-placeholder" />}<div><Link href={`/gift/${line.slug.replaceAll("--", "/")}`}><h2>{line.title}</h2></Link><p>{line.variantTitle}</p><p>Qty: {line.quantity}</p>{Object.entries(line.personalization).map(([key, value]) => <p className="personalization" key={key}>{key}: {value}</p>)}</div><div className="cart-line-price"><strong>{formatMoney(line.totalMinor, cart.currency)}</strong><button type="button" onClick={() => void remove(line.variantSku)}>Remove</button></div></article>)}</section><aside className="order-summary"><h2>Order summary</h2><div><span>Subtotal</span><strong>{formatMoney(cart.subtotalMinor, cart.currency)}</strong></div><p>Delivery and tax are calculated at checkout.</p><Link className="primary-button full" href="/checkout">Continue to checkout</Link></aside></div></div>;
}
