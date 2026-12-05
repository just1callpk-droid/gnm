'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { checkoutCart, loadCart, type CartView, type DeliveryDayOption } from '../../../lib/cart';
import { formatMoney } from '../../../lib/catalog';
import { deliveryCharge, type DeliveryChoice } from '../../../lib/delivery';
import { DeliveryPicker } from '../../../storefront/DeliveryPicker';

type Provider = 'cod' | 'safepay' | 'jazzcash' | 'easypaisa' | 'azanpay';

const defaultCity: Record<string, string> = { AE: 'Dubai', PK: 'Multan' };

export default function CheckoutPage() {
  const router = useRouter();
  const [cart, setCart] = useState<CartView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [country, setCountry] = useState('AE');
  const [city, setCity] = useState(defaultCity.AE ?? '');
  const [delivery, setDelivery] = useState<DeliveryChoice | null>(null);
  const [deliveryDays, setDeliveryDays] = useState<DeliveryDayOption[]>([]);

  useEffect(() => {
    void loadCart().then((loaded) => {
      setCart(loaded);
      if (loaded?.currency === 'PKR') {
        setCountry('PK');
        setCity(defaultCity.PK ?? '');
      }
    });
  }, []);

  const onDeliveryChange = useCallback((choice: DeliveryChoice | null, days: DeliveryDayOption[]) => {
    setDelivery(choice);
    setDeliveryDays(days);
  }, []);

  const deliveryMinor = deliveryCharge(deliveryDays, delivery);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!delivery) {
      setError('Choose a delivery date and time.');
      return;
    }
    const data = new FormData(event.currentTarget);
    const giftMessage = String(data.get('giftMessage') ?? '').trim();
    setBusy(true);
    setError('');
    try {
      const result = await checkoutCart({
        customer: { name: String(data.get('name')), email: String(data.get('email')), phone: String(data.get('phone')) },
        shippingAddress: {
          country,
          city,
          line1: String(data.get('line1')),
          ...(data.get('postalCode') ? { postalCode: String(data.get('postalCode')) } : {}),
        },
        provider: String(data.get('provider')) as Provider,
        delivery,
        ...(giftMessage ? { giftMessage } : {}),
        ...(data.get('promotionCode') ? { promotionCode: String(data.get('promotionCode')) } : {}),
      });
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else router.push(`/order-confirmed?number=${encodeURIComponent(result.orderNumber)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Checkout could not be completed.');
      setBusy(false);
    }
  }

  return (
    <div className="checkout-shell">
      <h1>Checkout</h1>
      <form className="checkout-layout" onSubmit={(event) => void submit(event)}>
        <section className="checkout-form">
          <fieldset>
            <legend>Contact</legend>
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>Full name<input name="name" autoComplete="name" required /></label>
            <label>Phone<input name="phone" type="tel" autoComplete="tel" required /></label>
          </fieldset>
          <fieldset>
            <legend>Delivery address</legend>
            <label>
              Country
              <select
                name="country"
                value={country}
                onChange={(event) => {
                  setCountry(event.target.value);
                  setCity(defaultCity[event.target.value] ?? '');
                }}
              >
                <option value="AE">United Arab Emirates</option>
                <option value="PK">Pakistan</option>
              </select>
            </label>
            <label>City<input name="city" value={city} onChange={(event) => setCity(event.target.value)} autoComplete="address-level2" required /></label>
            <label>Address<input name="line1" autoComplete="street-address" required /></label>
            <label>Postal code<input name="postalCode" autoComplete="postal-code" /></label>
          </fieldset>
          {cart ? (
            <DeliveryPicker
              country={country}
              city={city}
              currency={cart.currency}
              subtotalMinor={cart.subtotalMinor}
              value={delivery}
              onChange={onDeliveryChange}
            />
          ) : null}
          <fieldset>
            <legend>Gift message</legend>
            <label className="gift-message">
              Card message (optional)
              <textarea name="giftMessage" maxLength={500} rows={3} placeholder="Happy birthday! With love…" />
            </label>
          </fieldset>
          <fieldset>
            <legend>Payment</legend>
            <label className="radio"><input name="provider" type="radio" value="cod" defaultChecked /> Cash on delivery</label>
            <label className="radio"><input name="provider" type="radio" value="safepay" /> Safepay</label>
            <label className="radio"><input name="provider" type="radio" value="jazzcash" /> JazzCash</label>
            <label className="radio"><input name="provider" type="radio" value="easypaisa" /> Easypaisa</label>
            <label className="radio"><input name="provider" type="radio" value="azanpay" /> Azan Pay</label>
            <p className="tax-copy">Online methods activate after merchant credentials and provider approval.</p>
          </fieldset>
        </section>
        <aside className="order-summary">
          <h2>Order summary</h2>
          {cart?.lines.map((line) => (
            <div key={line.variantSku}>
              <span>{line.title} × {line.quantity}</span>
              <strong>{formatMoney(line.totalMinor, cart.currency)}</strong>
            </div>
          ))}
          <label>Discount code<input name="promotionCode" /></label>
          <div>
            <span>Subtotal</span>
            <strong>{cart ? formatMoney(cart.subtotalMinor, cart.currency) : '—'}</strong>
          </div>
          <div>
            <span>Delivery</span>
            <strong>{cart && deliveryMinor !== null ? (deliveryMinor === 0 ? 'Free' : formatMoney(deliveryMinor, cart.currency)) : '—'}</strong>
          </div>
          <div className="summary-total">
            <span>Estimated total</span>
            <strong>{cart ? formatMoney(cart.subtotalMinor + (deliveryMinor ?? 0), cart.currency) : '—'}</strong>
          </div>
          <p>Discounts and tax are applied when you place the order.</p>
          {error ? <p className="form-message" role="alert">{error}</p> : null}
          <button className="primary-button full" type="submit" disabled={busy || !cart || !delivery}>
            {busy ? 'Placing order…' : 'Place order'}
          </button>
        </aside>
      </form>
    </div>
  );
}
