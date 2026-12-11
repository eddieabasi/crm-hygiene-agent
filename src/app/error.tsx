"use client";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="main" id="main">
      <h1>Something went wrong</h1>
      <p role="alert">{error.message}</p>
      <button className="btn" type="button" onClick={reset}>Try again</button>
    </main>
  );
}
