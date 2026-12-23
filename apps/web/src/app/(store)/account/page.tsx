'use client';

import { type FormEvent, useEffect, useState } from 'react';

type Address = { id: string; label: string; country: string; city: string; line1: string; postalCode?: string };
type Profile = { id: string; email: string; name: string; phone?: string; loyaltyPoints?: number; referralCode?: string; addresses: Address[] };
type Order = { id: string; number: string; status: string; totalMinor: number; currency: string };

export default function AccountPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot' | 'reset'>('login');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLabel, setAddressLabel] = useState('Home');
  const [addressCountry, setAddressCountry] = useState('AE');
  const [addressCity, setAddressCity] = useState('Dubai');
  const [addressLine, setAddressLine] = useState('');
  const [addressPostal, setAddressPostal] = useState('');

  async function loadAccount(): Promise<void> {
    const response = await fetch('/api/account/proxy', { cache: 'no-store' });
    if (!response.ok) { setProfile(null); setLoading(false); return; }
    const payload = (await response.json()) as { data: Profile };
    setProfile(payload.data);
    setName(payload.data.name);
    setPhone(payload.data.phone ?? '');
    const orderResponse = await fetch('/api/account/proxy/orders', { cache: 'no-store' });
    if (orderResponse.ok) setOrders(((await orderResponse.json()) as { data: Order[] }).data);
    setLoading(false);
  }

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('reset');
    if (token) { setResetToken(token); setMode('reset'); setLoading(false); return; }
    void loadAccount();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    const response = await fetch(`/api/account/${mode}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, ...(mode === 'register' ? { name } : {}) }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { code?: string; message?: string } };
      if (payload.error?.code === 'EMAIL_NOT_VERIFIED') {
        setMode('verify'); setCode(''); setSuccess('Your email is not verified yet. Enter the code we sent you, or ask for a new one.'); setLoading(false); return;
      }
      setError(payload.error?.message ?? 'Unable to continue'); setLoading(false); return;
    }
    if (mode === 'register') {
      setPassword(''); setCode(''); setMode('verify'); setSuccess(`We emailed a 6-digit code to ${email}.`); setLoading(false); return;
    }
    setPassword(''); await loadAccount();
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    const response = await fetch('/api/account/verify', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to verify the code'); setLoading(false); return;
    }
    setCode(''); setSuccess(''); await loadAccount();
  }

  async function resendCode(): Promise<void> {
    setError(''); setSuccess('');
    const response = await fetch('/api/account/verify/resend', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to send a new code right now.'); return;
    }
    setSuccess('A new code is on its way.');
  }

  async function requestReset(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    const response = await fetch('/api/account/password/forgot', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }),
    });
    setLoading(false);
    if (!response.ok) { setError('Unable to accept the reset request right now.'); return; }
    setSuccess('If an account exists, a password reset link will be sent.');
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError(''); setSuccess('');
    const response = await fetch('/api/account/password/reset', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: resetToken, password }),
    });
    setLoading(false);
    if (!response.ok) {
      const payload = await response.json() as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to reset password'); return;
    }
    setPassword(''); setResetToken(''); setSuccess('Password updated. You can now sign in.'); setMode('login');
    window.history.replaceState({}, '', '/account');
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    const response = await fetch('/api/account/proxy', {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, ...(phone.trim() ? { phone: phone.trim() } : {}) }),
    });
    if (!response.ok) {
      const payload = await response.json() as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to update profile'); setLoading(false); return;
    }
    await loadAccount();
  }

  async function addAddress(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault(); setLoading(true); setError('');
    const response = await fetch('/api/account/proxy/addresses', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label: addressLabel, country: addressCountry, city: addressCity, line1: addressLine, ...(addressPostal.trim() ? { postalCode: addressPostal.trim() } : {}) }),
    });
    if (!response.ok) {
      const payload = await response.json() as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to save address'); setLoading(false); return;
    }
    setAddressLine(''); setAddressPostal(''); await loadAccount();
  }

  async function deleteAddress(addressId: string): Promise<void> {
    setLoading(true); setError('');
    const response = await fetch(`/api/account/proxy/addresses/${encodeURIComponent(addressId)}`, { method: 'DELETE' });
    if (!response.ok) {
      const payload = await response.json() as { error?: { message?: string } };
      setError(payload.error?.message ?? 'Unable to remove address'); setLoading(false); return;
    }
    await loadAccount();
  }

  if (loading && !profile) return <section className="account-shell"><p>Loading your account…</p></section>;
  if (!profile) return (
    <section className="account-shell">
      <div className="account-card">
        <img className="admin-auth-logo" src="/gnm-logo.png" alt="GNM Logo" width="132" height="64" />
        {mode !== 'reset' && mode !== 'verify' && <div className="account-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setSuccess(''); }} type="button">Sign in</button><button className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setSuccess(''); }} type="button">Create account</button></div>}
        <h1>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : mode === 'verify' ? 'Verify your email' : mode === 'forgot' ? 'Reset your password' : 'Choose a new password'}</h1>
        {(mode === 'login' || mode === 'register') && <form onSubmit={(event) => void submit(event)}>
          {mode === 'register' && <label className="admin-field">Name<input autoComplete="name" minLength={2} required value={name} onChange={(event) => setName(event.target.value)} /></label>}
          <label className="admin-field">Email<input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="admin-field">Password<input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 12 : 1} type="password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {error && <p className="form-message" role="alert">{error}</p>}{success && <p className="admin-success">{success}</p>}
          <button className="primary-button full" disabled={loading} type="submit">{loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          {mode === 'login' && <button className="text-button full" onClick={() => { setMode('forgot'); setError(''); }} type="button">Forgot password?</button>}
        </form>}
        {mode === 'verify' && <form onSubmit={(event) => void verifyCode(event)}>
          <label className="admin-field">Email<input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="admin-field">6-digit code<input autoComplete="one-time-code" inputMode="numeric" maxLength={6} minLength={6} pattern="\d{6}" required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} /></label>
          {error && <p className="form-message" role="alert">{error}</p>}{success && <p className="admin-success">{success}</p>}
          <button className="primary-button full" disabled={loading || code.length !== 6} type="submit">{loading ? 'Please wait…' : 'Verify and continue'}</button>
          <button className="text-button full" onClick={() => void resendCode()} type="button">Send a new code</button>
          <button className="text-button full" onClick={() => { setMode('login'); setError(''); setSuccess(''); }} type="button">Back to sign in</button>
        </form>}
        {mode === 'forgot' && <form onSubmit={(event) => void requestReset(event)}><label className="admin-field">Email<input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>{error && <p className="form-message" role="alert">{error}</p>}{success && <p className="admin-success">{success}</p>}<button className="primary-button full" disabled={loading} type="submit">Send reset link</button><button className="text-button full" onClick={() => setMode('login')} type="button">Back to sign in</button></form>}
        {mode === 'reset' && <form onSubmit={(event) => void resetPassword(event)}><label className="admin-field">New password<input autoComplete="new-password" minLength={12} type="password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <p className="form-message" role="alert">{error}</p>}<button className="primary-button full" disabled={loading} type="submit">Update password</button></form>}
      </div>
    </section>
  );

  return (
    <section className="account-shell">
      <div className="account-heading"><div><p className="eyebrow">MY ACCOUNT</p><h1>Hello, {profile.name}</h1><p>{profile.email}</p><p>{profile.loyaltyPoints ?? 0} loyalty points{profile.referralCode ? ` · Referral ${profile.referralCode}` : ''}</p></div><button className="secondary-button" onClick={() => { void fetch('/api/account/logout', { method: 'POST' }); setProfile(null); setOrders([]); }} type="button">Sign out</button></div>
      {error && <p className="form-message" role="alert">{error}</p>}
      <div className="account-grid">
        <article className="account-card"><h2>Profile</h2><form onSubmit={(event) => void saveProfile(event)}><label className="admin-field">Name<input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} /></label><label className="admin-field">Phone<input minLength={7} value={phone} onChange={(event) => setPhone(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Save profile</button></form></article>
        <article className="account-card"><h2>Saved addresses</h2>{profile.addresses.length === 0 ? <p>No saved addresses yet.</p> : <div className="saved-addresses">{profile.addresses.map((address) => <div key={address.id}><strong>{address.label}</strong><span>{address.line1}, {address.city}, {address.country}</span><button onClick={() => void deleteAddress(address.id)} type="button">Remove</button></div>)}</div>}<form className="address-form" onSubmit={(event) => void addAddress(event)}><div className="admin-form-row"><label className="admin-field">Label<input required value={addressLabel} onChange={(event) => setAddressLabel(event.target.value)} /></label><label className="admin-field">Country code<input maxLength={2} minLength={2} required value={addressCountry} onChange={(event) => setAddressCountry(event.target.value.toUpperCase())} /></label></div><label className="admin-field">City<input required value={addressCity} onChange={(event) => setAddressCity(event.target.value)} /></label><label className="admin-field">Address<input required minLength={5} value={addressLine} onChange={(event) => setAddressLine(event.target.value)} /></label><label className="admin-field">Postal code<input value={addressPostal} onChange={(event) => setAddressPostal(event.target.value)} /></label><button className="secondary-button full" disabled={loading} type="submit">Save address</button></form></article>
      </div>
      <article className="account-card account-orders"><h2>Your orders</h2>{orders.length === 0 ? <p>No orders are linked to this email yet.</p> : <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Status</th><th>Total</th></tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><strong>{order.number}</strong></td><td>{order.status.replaceAll('_', ' ')}</td><td>{new Intl.NumberFormat('en-AE', { style: 'currency', currency: order.currency }).format(order.totalMinor / 100)}</td></tr>)}</tbody></table></div>}</article>
    </section>
  );
}
