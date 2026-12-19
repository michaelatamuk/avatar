import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

/** Full-page host for the <avatar-stage standalone> web component at /embed/:token. */
export function EmbedPage({ token }: { token: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const mount = () => {
      const container = containerRef.current;
      if (cancelled || !container) return;
      container.innerHTML = '';
      const stage = document.createElement('avatar-stage');
      stage.setAttribute('token', token);
      stage.setAttribute('standalone', '');
      container.appendChild(stage);
    };
    if (customElements.get('avatar-stage')) {
      mount();
    } else {
      const existing = document.querySelector<HTMLScriptElement>('script[data-avatar-embed]');
      const script = existing ?? document.createElement('script');
      script.src = '/embed.js';
      script.async = true;
      script.dataset.avatarEmbed = 'true';
      script.addEventListener('load', mount);
      if (!existing) document.body.appendChild(script);
    }
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="embed-page">
      <header className="embed-page-brand">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">AI-generated chat · Powered by Avatar</div>
          </div>
        </div>
      </header>
      <main className="embed-page-stage" ref={containerRef} />
      <footer className="embed-page-footer">
        <Link className="provenance-chip" to="/verify">
          AI-generated · How this was made
        </Link>
      </footer>
    </div>
  );
}
