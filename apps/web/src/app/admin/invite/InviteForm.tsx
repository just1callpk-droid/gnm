'use client';

import { type FormEvent, useState } from 'react';

export function InviteForm({ token }: { token: string }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setLoading(true);
    setError('');
    const response = await fetch('/api/admin/invitations/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, name, password }),
    });
    setLoading(false);
    if (response.ok) {
      setMessage('Your staff account is active. You can now sign in.');
      setPassword('');
      return;
    }
    const payload = await response.json() as { error?: { message?: string } };
    setError(payload.error?.message ?? 'Unable to accept this invitation');
  }

  return (
    <section className="admin-login">
      <form className="admin-login-card" onSubmit={(event) => void submit(event)}>
        <img className="admin-auth-logo" src="/gnm-logo.png" alt="giftsnmoments" />
        <p className="eyebrow">STAFF INVITATION</p>
        <h1>Create your account</h1>
        <label className="admin-field">Name<input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="admin-field">Password<input autoComplete="new-password" minLength={12} required type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        {!token && <p className="form-message" role="alert">This invitation link is incomplete.</p>}
        {error && <p className="form-message" role="alert">{error}</p>}
        {message && <p className="admin-success" role="status">{message} <a href="/admin">Sign in</a></p>}
        <button className="primary-button full" disabled={loading || !token || message.length > 0} type="submit">{loading ? 'Activating…' : 'Activate account'}</button>
      </form>
    </section>
  );
}
