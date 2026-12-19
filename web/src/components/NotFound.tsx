import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <main className="share-page">
      <section className="share-card" aria-labelledby="not-found-title">
        <p className="eyebrow">Avatar</p>
        <h1 id="not-found-title">Page not found</h1>
        <p className="field-hint">That link does not match a page in this studio.</p>
        <Link className="primary-button" to="/">
          Go to Home
        </Link>
      </section>
    </main>
  );
}
