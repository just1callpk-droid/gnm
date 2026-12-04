'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { checkoutCart, loadCart, type CartView } from '../../../lib/cart';
import { formatMoney } from '../../../lib/catalog';

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { void loadCart().then(setCart); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await checkoutCart({
        customer: { name: String(data.get('name')), email: String(data.get('email')), phone: String(data.get('phone')) },
        shippingAddress: { country: String(data.get('country')), city: String(data.get('city')), line1: String(data.get('line1')), ...(data.get('postalCode') ? { postalCode: String(data.get('postalCode')) } : {}) },
        provider: String(data.get('provider')) as 'cod' | 'safepay' | 'jazzcash' | 'easypaisa' | 'azanpay',
        ...(data.get('promotionCode') ? { promotionCode: String(data.get('promotionCode')) } : {}),
      });
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else router.push(`/order-confirmed?number=${encodeURIComponent(result.orderNumber)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Checkout could not be completed.');
      setBusy(false);
    }
  }

  return <div className="checkout-shell"><h1>Checkout</h1><form className="checkout-layout" onSubmit={(event) => void submit(event)}><section className="checkout-form"><fieldset><legend>Contact</legend><label>Email<input name="email" type="email" required /></label><label>Full name<input name="name" required /></label><label>Phone<input name="phone" required /></label></fieldset><fieldset><legend>Delivery address</legend><label>Country<select name="country" defaultValue="AE"><option value="AE">United Arab Emirates</option><option value="PK">Pakistan</option></select></label><label>City<input name="city" defaultValue="Dubai" required /></label><label>Address<input name="line1" required /></label><label>Postal code<input name="postalCode" /></label></fieldset><fieldset><legend>Payment</legend><label className="radio"><input name="provider" type="radio" value="cod" defaultChecked /> Cash on delivery</label><label className="radio"><input name="provider" type="radio" value="safepay" /> Safepay</label><label className="radio"><input name="provider" type="radio" value="jazzcash" /> JazzCash</label><label className="radio"><input name="provider" type="radio" value="easypaisa" /> Easypaisa</label><label className="radio"><input name="provider" type="radio" value="azanpay" /> Azan Pay</label><p className="tax-copy">Online methods activate after merchant credentials and provider approval.</p></fieldset></section><aside className="order-summary"><h2>Order summary</h2>{cart?.lines.map((line) => <div key={line.variantSku}><span>{line.title} × {line.quantity}</span><strong>{formatMoney(line.totalMinor, cart.currency)}</strong></div>)}<label>Discount code<input name="promotionCode" /></label><div className="summary-total"><span>Current subtotal</span><strong>{cart ? formatMoney(cart.subtotalMinor, cart.currency) : '—'}</strong></div>{error ? <p className="form-message">{error}</p> : null}<button className="primary-button full" type="submit" disabled={busy || !cart}>{busy ? 'Placing order…' : 'Place order'}</button></aside></form></div>;
}
