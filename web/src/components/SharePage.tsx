import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api';
import { formatTime, initials } from '../format';
import type { SharedConversation, SharedMemoir, SharedRender } from '../types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function SharePage({ token }: { token: string }) {
  const [item, setItem] = useState<SharedConversation | SharedRender | SharedMemoir | null>(null);
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(secret?: string) {
    setLoading(true);
    setError(null);
    try {
      const result = await api.share(token, secret);
      setItem(result);
      setNeedsPassword(false);
    } catch (shareError) {
      if (shareError instanceof ApiError && shareError.status === 401) {
        setNeedsPassword(true);
      } else {
        setError(errorMessage(shareError));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function submitPassword(event: FormEvent) {
    event.preventDefault();
    void load(password);
  }

  return (
    <div className="share-page">
      <header className="share-page-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
          </div>
          <div>
            <div className="brand-name">AVATAR</div>
            <div className="brand-tag">shared from an Avatar studio</div>
          </div>
        </div>
        <span className="presence-mode presence-ai-badge">
          {item?.kind === 'memoir' ? 'Real recording (original voice)' : 'AI-generated content'}
        </span>
      </header>
      <main className="share-page-main">
        {loading && !item ? (
          <p className="field-hint">Opening shared page…</p>
        ) : needsPassword && !item ? (
          <form className="share-password-card" onSubmit={submitPassword}>
            <p className="eyebrow">Protected link</p>
            <h1>This page is password protected</h1>
            <label className="field">
              <span className="field-label">Password</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
                required
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="primary-button" disabled={loading}>
              {loading ? 'Checking…' : 'Open'}
            </button>
          </form>
        ) : error ? (
          <div className="share-error-card" role="alert">
            <p className="eyebrow">Link unavailable</p>
            <h1>{error}</h1>
            <p className="field-hint">
              The link may have expired, reached its view limit, or been revoked by its owner.
            </p>
          </div>
        ) : item ? (
          <article className="share-card">
            <div className="share-card-head">
              <div>
                <p className="eyebrow">
                  {item.kind === 'render'
                    ? 'Shared clip'
                    : item.kind === 'memoir'
                      ? 'Shared memoir chapter'
                      : 'Shared conversation'}
                </p>
                <h1>{item.title}</h1>
                <p className="stage-subtitle">
                  {item.kind === 'memoir'
                    ? `${item.prompt} · ${formatTime(item.created_at)}`
                    : `${item.persona_name}${item.persona_tagline ? ` · ${item.persona_tagline}` : ''}`}
                </p>
              </div>
              <span className="share-ai-label">{item.label}</span>
            </div>
            {item.kind === 'memoir' ? (
              <div className="share-memoir">
                {item.has_audio && item.audio_url ? (
                  <div className="share-memoir-audio">
                    <span className="field-label">{item.label}</span>
                    <audio
                      controls
                      preload="metadata"
                      src={item.audio_url}
                      aria-label={`Real recording of ${item.title}`}
                    />
                  </div>
                ) : (
                  <p className="field-hint">This chapter was typed, so there is no recording.</p>
                )}
                {item.transcript && (
                  <div className="share-script">
                    <span className="field-label">Transcript</span>
                    <p>{item.transcript}</p>
                  </div>
                )}
                {item.photos.length > 0 && (
                  <div className="memoir-photo-grid">
                    {item.photos.map((photo) => (
                      <figure key={photo.index} className="memoir-photo">
                        <img
                          src={photo.url}
                          alt={photo.caption || `Chapter photo ${photo.index + 1}`}
                          loading="lazy"
                        />
                        {photo.caption && <figcaption>{photo.caption}</figcaption>}
                      </figure>
                    ))}
                  </div>
                )}
                <p className="field-hint">{item.note}</p>
              </div>
            ) : item.kind === 'conversation' ? (
              <div className="share-messages">
                {item.messages.length === 0 ? (
                  <p className="field-hint">This conversation has no messages yet.</p>
                ) : (
                  item.messages.map((message) => (
                    <article key={message.id} className={`message message-${message.role} share-message`}>
                      <div className="message-meta">
                        <span>{message.role === 'assistant' ? item.persona_name : 'You'}</span>
                        <time dateTime={message.created_at}>{formatTime(message.created_at)}</time>
                      </div>
                      <p className="message-content">{message.content}</p>
                    </article>
                  ))
                )}
              </div>
            ) : (
              <div className="share-render">
                {item.video_url ? (
                  <video
                    className="presenter-video"
                    src={item.video_url}
                    controls
                    playsInline
                    aria-label={`${item.persona_name} shared video`}
                  />
                ) : (
                  <p className="field-hint">
                    The clip is not ready yet (status: {item.status}). Ask the owner to share it once
                    rendering finishes.
                  </p>
                )}
                {item.video_url && (
                  <a className="download-link" href={item.video_url} download>
                    Download MP4
                  </a>
                )}
                <div className="share-script">
                  <span className="field-label">Script</span>
                  <p>{item.script}</p>
                </div>
              </div>
            )}
            <footer className="share-card-footer">
              {item.kind === 'memoir' ? (
                <>
                  <span className="share-avatar" aria-hidden="true">
                    {initials(item.title)}
                  </span>
                  <p className="field-hint">
                    This chapter was shared read-only from an Avatar studio. It plays the real
                    recording in the person&apos;s own voice; please think before forwarding.
                  </p>
                </>
              ) : (
                <>
                  <span className="share-avatar" aria-hidden="true">
                    {initials(item.persona_name)}
                  </span>
                  <p className="field-hint">
                    This page was shared read-only from an Avatar studio. It is labelled
                    AI-generated; please think before forwarding.{' '}
                    <Link className="provenance-chip" to="/verify">
                      AI-generated · How this was made
                    </Link>
                  </p>
                </>
              )}
            </footer>
          </article>
        ) : null}
      </main>
    </div>
  );
}
