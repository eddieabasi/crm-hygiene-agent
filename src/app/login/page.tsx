import { DEV_ADMIN_EMAIL, devLoginEnabled } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = params.next || "/";
  return (
    <main className="main" style={{ maxWidth: 480, margin: "10vh auto" }}>
      <h1>Sign in</h1>
      <p className="lede">The dashboard and mutating APIs require an admin session. Slack and cron use their own secrets.</p>
      {devLoginEnabled() ? (
        <p className="banner">Mock mode dev login is {DEV_ADMIN_EMAIL} / dev-admin-password. Set ADMIN_PASSWORD_HASH before production.</p>
      ) : null}
      {params.error ? <p role="alert">{params.error}</p> : null}
      <form className="card" action="/api/auth/login" method="post">
        <input type="hidden" name="next" value={next} />
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <button className="btn" style={{ marginTop: 16 }} type="submit">Sign in</button>
      </form>
    </main>
  );
}
