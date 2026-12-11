import { adminLoginEmail, DEV_ADMIN_PASSWORD, devLoginEnabled } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const params = await searchParams;
  const next = params.next || "/";
  const loginEmail = adminLoginEmail();
  return (
    <main className="main auth-card" id="main">
      <h1>Sign in</h1>
      <p className="lede">Use the admin email and password for this workspace.</p>
      {devLoginEnabled() && loginEmail ? (
        <p className="banner">
          Mock mode dev login is {loginEmail} / {DEV_ADMIN_PASSWORD}. Uses ADMIN_EMAIL when set; otherwise admin@localhost.
          Set ADMIN_PASSWORD_HASH before production.
        </p>
      ) : null}
      {params.error ? <p className="alert" role="alert">{params.error}</p> : null}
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
        <button className="btn" type="submit">Sign in</button>
      </form>
    </main>
  );
}
