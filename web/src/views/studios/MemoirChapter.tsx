import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import {
  cleanMemoirRecording,
  deleteMemoirSession,
  enhanceMemoirPhoto,
  memoirAudioUrl,
  memoirPhotoUrl,
  memoirSession,
  memoirSettings,
  type MemoirSession,
  type MemoirSettings,
} from '../../api/studios';
import type { ShareLink } from '../../types';
import { copyToClipboard, formatChapterDate, formatDuration } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MemoirChapter() {
  const { chapterId = '' } = useParams();
  const navigate = useNavigate();
  const [chapter, setChapter] = useState<MemoirSession | null>(null);
  const [settings, setSettings] = useState<MemoirSettings | null>(null);
  const [shares, setShares] = useState<ShareLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shareLabel, setShareLabel] = useState('');
  const [sharePassword, setSharePassword] = useState('');
  const [shareExpiry, setShareExpiry] = useState('');
  const [creating, setCreating] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enhancingPhoto, setEnhancingPhoto] = useState<number | null>(null);
  const [cleaningAudio, setCleaningAudio] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [record, prefs] = await Promise.all([
        memoirSession(chapterId),
        memoirSettings().catch(() => null),
        api
          .shares('memoir', chapterId)
          .then((items) => setShares(items.filter((item) => !item.revoked)))
          .catch(() => undefined),
      ]);
      setChapter(record);
      setSettings(prefs);
      setShareLabel((current) => current || record.title || record.prompt);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createFamilyShare(event: React.FormEvent) {
    event.preventDefault();
    if (creating || !chapter) return;
    setCreating(true);
    setShareError(null);
    try {
      const hours = shareExpiry ? Number(shareExpiry) : undefined;
      const share = await api.createShare({
        resource_type: 'memoir',
        resource_id: chapter.id,
        label: shareLabel.trim() || chapter.title,
        ...(sharePassword.trim() ? { password: sharePassword.trim() } : {}),
        ...(hours ? { expires_hours: hours } : {}),
      });
      setShares((previous) => [share, ...previous]);
      setSharePassword('');
    } catch (caught) {
      setShareError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function revokeShare(shareId: string) {
    setShareError(null);
    try {
      await api.revokeShare(shareId);
      setShares((previous) => previous.filter((item) => item.id !== shareId));
    } catch (caught) {
      setShareError(errorMessage(caught));
    }
  }

  async function copyShare(share: ShareLink) {
    const absolute =
      typeof window !== 'undefined' ? `${window.location.origin}${share.url}` : share.url;
    const ok = await copyToClipboard(absolute);
    if (ok) setCopiedId(share.id);
  }

  async function enhancePhoto(index: number) {
    if (!chapter || enhancingPhoto !== null) return;
    setEnhancingPhoto(index);
    setError(null);
    try {
      const updated = await enhanceMemoirPhoto(chapter.id, index);
      setChapter(updated);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setEnhancingPhoto(null);
    }
  }

  async function cleanAudio() {
    if (!chapter || cleaningAudio) return;
    setCleaningAudio(true);
    setError(null);
    try {
      const updated = await cleanMemoirRecording(chapter.id);
      setChapter(updated);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCleaningAudio(false);
    }
  }

  async function removeChapter() {
    if (!chapter || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteMemoirSession(chapter.id);
      navigate('/studios/memoir');
    } catch (caught) {
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="memoir-chapter">
        <div className="studios-breadcrumb">
          <Link to="/studios/memoir">← Your memoir book</Link>
        </div>
        <p className="field-hint">Opening chapter…</p>
      </div>
    );
  }

  if (error && !chapter) {
    return (
      <div className="memoir-chapter">
        <div className="studios-breadcrumb">
          <Link to="/studios/memoir">← Your memoir book</Link>
        </div>
        <p className="form-error" role="alert">
          {error}
        </p>
      </div>
    );
  }

  if (!chapter) return null;

  return (
    <div className="memoir-chapter">
      <div className="studios-breadcrumb">
        <Link to="/studios/memoir">← Your memoir book</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Memoir chapter</p>
        <h1>{chapter.title || chapter.prompt}</h1>
        <p className="studios-shelf-sub">
          {chapter.prompt} · {formatChapterDate(chapter.created_at)}
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <section className="memoir-player-card" aria-label="Chapter player">
        <div className="memoir-player-head">
          <span className="memoir-mode-badge">Real recording (original voice)</span>
          <span className="field-hint">
            {chapter.has_audio
              ? `Duration ${formatDuration(chapter.duration_seconds)}`
              : 'Typed chapter · no recording'}
          </span>
        </div>
        {chapter.has_audio ? (
          <>
            <audio
              controls
              preload="metadata"
              src={memoirAudioUrl(chapter.id)}
              aria-label={`Real recording of ${chapter.title}`}
            />
            <div className="persona-action-row">
              <button
                type="button"
                className="ui-button ui-button-secondary"
                disabled={cleaningAudio}
                onClick={() => void cleanAudio()}
              >
                {cleaningAudio ? 'Cleaning…' : 'Clean recording'}
              </button>
            </div>
          </>
        ) : (
          <p className="field-hint">
            This chapter was typed, so there is no recording to play. The words are below.
          </p>
        )}

        {chapter.has_audio && chapter.cleaned_audio_ready && chapter.cleaned_audio_url && (
          <div className="memoir-cleaned-audio">
            <p className="field-label">
              {chapter.cleaned_audio_label || 'Basic local filter'}
            </p>
            <audio
              controls
              preload="metadata"
              src={chapter.cleaned_audio_url}
              aria-label={`Cleaned recording of ${chapter.title}`}
            />
            {chapter.cleaned_audio_note && (
              <p className="field-hint">{chapter.cleaned_audio_note}</p>
            )}
          </div>
        )}

        {settings?.synthetic_answers_consent ? (
          <div className="memoir-synthetic-note" data-mode="synthetic">
            <span className="memoir-synthetic-badge">Generated in style · synthetic</span>
            <p className="field-hint">
              Not the real recording. Synthetic playback is opt-in and shown separately from the
              real recording above; this chapter has no generated audio yet.
            </p>
          </div>
        ) : (
          <p className="field-hint" data-mode="real-only">
            Generated-in-style playback is hidden. Real recordings are the family default and
            synthetic answers are off.
          </p>
        )}

        <div className="memoir-transcript">
          <span className="field-label">
            Transcript ·{' '}
            {chapter.transcript_status === 'transcribed'
              ? 'transcribed'
              : chapter.transcript_status === 'typed'
                ? 'typed'
                : 'none'}
          </span>
          {chapter.transcript ? (
            <p>{chapter.transcript}</p>
          ) : (
            <p className="field-hint">No transcript yet for this chapter.</p>
          )}
        </div>

        {chapter.photos.length > 0 && (
          <div className="memoir-photo-grid">
            {chapter.photos.map((photo, index) => (
              <figure key={photo.filename} className="memoir-photo">
                <img
                  src={memoirPhotoUrl(chapter.id, index)}
                  alt={photo.caption || `Chapter photo ${index + 1}`}
                  loading="lazy"
                />
                {photo.caption && <figcaption>{photo.caption}</figcaption>}
                {photo.enhanced_url && (
                  <div className="memoir-photo-enhanced">
                    <img
                      src={photo.enhanced_url}
                      alt={`Enhanced copy of ${photo.caption || `chapter photo ${index + 1}`}`}
                      loading="lazy"
                    />
                    <a
                      className="text-button"
                      href={photo.enhanced_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Enhanced copy
                    </a>
                    {photo.enhanced_label && (
                      <span className="imagine-badge">{photo.enhanced_label}</span>
                    )}
                    {photo.enhanced_note && (
                      <p className="field-hint">{photo.enhanced_note}</p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="text-button"
                  disabled={enhancingPhoto !== null}
                  onClick={() => void enhancePhoto(index)}
                >
                  {enhancingPhoto === index ? 'Enhancing…' : 'Enhance photo'}
                </button>
              </figure>
            ))}
          </div>
        )}
      </section>

      <section className="memoir-share-card" aria-label="Family share">
        <p className="eyebrow">Family share</p>
        <h2>Share this chapter read-only</h2>
        <p className="field-hint">
          Family see one chapter with the real recording, transcript and captions. They cannot edit
          or see other chapters, and every link is labelled &ldquo;Real recording (original
          voice)&rdquo;.
        </p>
        <form className="memoir-share-form" onSubmit={(event) => void createFamilyShare(event)}>
          <label className="field">
            <span className="field-label">Link label</span>
            <input
              type="text"
              value={shareLabel}
              maxLength={120}
              onChange={(event) => setShareLabel(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Password (optional)</span>
            <input
              type="password"
              value={sharePassword}
              maxLength={128}
              onChange={(event) => setSharePassword(event.target.value)}
              placeholder="Leave empty for an open family link"
            />
          </label>
          <label className="field">
            <span className="field-label">Expires</span>
            <select value={shareExpiry} onChange={(event) => setShareExpiry(event.target.value)}>
              <option value="">Never</option>
              <option value="24">In 24 hours</option>
              <option value="168">In 7 days</option>
              <option value="720">In 30 days</option>
            </select>
          </label>
          {shareError && (
            <p className="form-error" role="alert">
              {shareError}
            </p>
          )}
          <div className="persona-action-row">
            <button type="submit" className="primary-button" disabled={creating}>
              {creating ? 'Creating…' : 'Create family link'}
            </button>
          </div>
        </form>

        {shares.length > 0 && (
          <ul className="memoir-share-list">
            {shares.map((share) => (
              <li key={share.id} className="memoir-share-item">
                <div>
                  <strong>{share.label}</strong>
                  <span className="field-hint">
                    {share.protected ? 'Password protected · ' : 'Open link · '}
                    {share.views} view{share.views === 1 ? '' : 's'}
                    {share.expires_at ? ` · expires ${formatChapterDate(share.expires_at)}` : ''}
                  </span>
                </div>
                <div className="memoir-share-actions">
                  <Link className="text-button" to={`/share/${share.token}`} target="_blank">
                    Open read-only page
                  </Link>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => void copyShare(share)}
                  >
                    {copiedId === share.id ? 'Copied' : 'Copy link'}
                  </button>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={() => void revokeShare(share.id)}
                  >
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="memoir-chapter-footer">
        <button
          type="button"
          className="text-button danger-text"
          onClick={() => void removeChapter()}
          disabled={busy}
        >
          Delete this chapter
        </button>
      </div>
    </div>
  );
}
