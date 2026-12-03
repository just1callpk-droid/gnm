export default async function ResetAdminPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token = '', error } = await searchParams;
  return (
    <section className="admin-login">
      <form className="admin-login-card" action="/api/admin/password/reset" method="post">
        <img className="admin-auth-logo" src="/gnm-logo.png" alt="GNM Logo" width="132" height="64" />
        <p className="eyebrow">GIFTSNMOMENTS COMMERCE</p>
        <h1>Choose a new password</h1>
        <p>The link is single-use and expires after 30 minutes.</p>
        <input name="token" type="hidden" value={token} />
        <label className="admin-field">
          New password
          <input autoComplete="new-password" minLength={12} name="password" type="password" required />
        </label>
        {error && <p className="form-message" role="alert">This reset link is invalid or expired.</p>}
        <button className="primary-button full" disabled={!token} type="submit">Update password</button>
        <a className="text-button" href="/admin">Back to sign in</a>
      </form>
    </section>
  );
}
