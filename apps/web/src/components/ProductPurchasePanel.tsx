'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addToCart } from '../lib/cart';

interface PersonalizationField {
  key: string;
  label: string;
  type: 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'IMAGE' | 'SELECT';
  required: boolean;
  options: string[];
}

export function ProductPurchasePanel({ productId, variantSku, currency, fields }: {
  productId: string;
  variantSku: string;
  currency: string;
  fields: PersonalizationField[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(destination: 'cart' | 'checkout') {
    const missing = fields.find((field) => field.required && !values[field.key]?.trim());
    if (missing) return setMessage(`${missing.label} is required.`);
    setBusy(true);
    setMessage('');
    try {
      await addToCart({ productId, variantSku, currency, quantity: 1, personalization: values });
      if (destination === 'checkout') router.push('/checkout');
      else setMessage('Added to your bag.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not add this product.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {fields.map((field) => (
        <label className="field" key={field.key}>
          {field.label}
          {field.type === 'TEXTAREA' ? (
            <textarea required={field.required} value={values[field.key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} />
          ) : field.type === 'SELECT' ? (
            <select required={field.required} value={values[field.key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}>
              <option value="">Select</option>{field.options.map((option) => <option key={option}>{option}</option>)}
            </select>
          ) : (
            <input required={field.required} type={field.type === 'DATE' ? 'date' : field.type === 'NUMBER' ? 'number' : 'text'} value={values[field.key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} />
          )}
        </label>
      ))}
      {message ? <p className="form-message" role="status">{message}</p> : null}
      <div className="buy-actions"><button className="secondary-button" type="button" disabled={busy} onClick={() => void submit('cart')}>Add to cart</button><button className="primary-button" type="button" disabled={busy} onClick={() => void submit('checkout')}>Buy now</button></div>
    </div>
  );
}
