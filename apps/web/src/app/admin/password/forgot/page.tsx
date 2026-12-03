export default async function ForgotAdminPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <section className="admin-login">
      <form className="admin-login-card" action="/api/admin/password/forgot" method="post">
        <img className="admin-auth-logo" src="/gnm-logo.png" alt="GNM Logo" width="132" height="64" />
        <p className="eyebrow">GIFTSNMOMENTS COMMERCE</p>
        <h1>Reset your password</h1>
        <p>Enter your staff email. If an active account exists, we’ll send a one-time reset link.</p>
        <label className="admin-field">
          Email
          <input autoComplete="username" name="email" type="email" required />
        </label>
        {error && <p className="form-message" role="alert">Password reset email delivery is not configured yet.</p>}
        <button className="primary-button full" type="submit">Send reset link</button>
        <a className="text-button" href="/admin">Back to sign in</a>
      </form>
    </section>
  );
}
