import Link from 'next/link';

export default async function OrderConfirmedPage({ searchParams }: { searchParams: Promise<{ number?: string }> }) {
  const { number } = await searchParams;
  return <div className="checkout-shell empty-bag"><div className="success-mark">✓</div><h1>Thank you for your order</h1><p>{number ? <>Your order number is <strong>{number}</strong>.</> : 'Your payment was received. We are confirming your order.'}</p><p>We’ll share delivery updates using the contact details provided at checkout.</p><Link className="primary-button" href="/">Continue shopping</Link></div>;
}
