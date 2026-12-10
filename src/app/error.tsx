"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="loading">
      <h1>We couldn’t load this page</h1>
      <p>Your saved work is still available. Please try again.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
