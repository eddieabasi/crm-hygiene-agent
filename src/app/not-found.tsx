import Link from "next/link";

export default function NotFound() {
  return (
    <main className="main" id="main">
      <h1>Not found</h1>
      <p>That run or proposal is not in the store.</p>
      <Link className="btn" href="/">Back to overview</Link>
    </main>
  );
}
