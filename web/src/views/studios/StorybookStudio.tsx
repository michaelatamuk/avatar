import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createStorybookStory,
  deleteStorybookVoice,
  downloadStorybookExport,
  narrateStorybookStory,
  storybookIllustrationUrl,
  storybookStories,
  storybookThemes,
  storybookVoices,
  STORYBOOK_CONSENT_PROMPT,
  updateStorybookStory,
  uploadStorybookVoice,
  type Story,
  type StorybookTheme,
  type StoryParentVoice,
} from '../../api/studios';
import { startAudioRecording, type ActiveRecorder } from './recorder';
import { triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function offlineKey(storyId: string): string {
  return `avatar.storybook.offline.${storyId}`;
}

export function StorybookStudio() {
  const [themes, setThemes] = useState<StorybookTheme[]>([]);
  const [voice, setVoice] = useState<StoryParentVoice | null>(null);
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [consent, setConsent] = useState(false);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceFilename, setVoiceFilename] = useState('parent.wav');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const recorderRef = useRef<ActiveRecorder | null>(null);

  const [theme, setTheme] = useState('bedtime');
  const [childName, setChildName] = useState('');
  const [lesson, setLesson] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editLines, setEditLines] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [narrating, setNarrating] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([storybookThemes(), storybookVoices(), storybookStories()])
      .then(([themeData, voiceData, storyData]) => {
        if (cancelled) return;
        setThemes(themeData.themes);
        if (themeData.themes.length > 0) setTheme(themeData.themes[0].id);
        setVoice(voiceData);
        setStories(storyData.stories);
        setSelectedId((current) => current ?? storyData.stories[0]?.id ?? null);
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(
    () => stories.find((story) => story.id === selectedId) ?? null,
    [stories, selectedId],
  );

  useEffect(() => {
    if (!selected) {
      setEditTitle('');
      setEditLines('');
      return;
    }
    setEditTitle(selected.title);
    setEditLines(selected.lines.join('\n'));
    setCurrentMs(0);
  }, [selected?.id, selected?.title, selected?.lines]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  function patchStory(updated: Story) {
    setStories((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
  }

  async function saveVoice(event: React.FormEvent) {
    event.preventDefault();
    if (voiceBusy) return;
    if (!voiceBlob) {
      setVoiceError('Choose an audio file or record about one minute of speech first.');
      return;
    }
    setVoiceBusy(true);
    setVoiceError(null);
    setVoiceMessage(null);
    try {
      const updated = await uploadStorybookVoice(
        voiceBlob,
        consent,
        STORYBOOK_CONSENT_PROMPT,
        voiceFilename,
      );
      setVoice(updated);
      setVoiceBlob(null);
      setVoiceMessage('Parent voice saved for local narration.');
    } catch (caught) {
      setVoiceError(errorMessage(caught));
    } finally {
      setVoiceBusy(false);
    }
  }

  async function toggleRecordVoice() {
    if (recordingVoice) {
      const recorder = recorderRef.current;
      recorderRef.current = null;
      setRecordingVoice(false);
      if (!recorder) return;
      try {
        const blob = await recorder.stop();
        setVoiceBlob(blob);
        setVoiceFilename('parent-recording.webm');
        setVoiceMessage('Recording kept. Add consent and save the parent voice.');
      } catch (caught) {
        setVoiceError(errorMessage(caught));
      }
      return;
    }
    setVoiceError(null);
    try {
      recorderRef.current = await startAudioRecording();
      setRecordingVoice(true);
    } catch (caught) {
      setVoiceError(errorMessage(caught));
    }
  }

  async function removeVoice() {
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      await deleteStorybookVoice();
      setVoice({ available: false, consent: false, voice_id: null });
      setVoiceMessage('Voice sample deleted.');
    } catch (caught) {
      setVoiceError(errorMessage(caught));
    } finally {
      setVoiceBusy(false);
    }
  }

  async function createStory(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const story = await createStorybookStory({
        theme,
        child_name: childName.trim(),
        lesson: lesson.trim(),
      });
      setStories((previous) => [story, ...previous]);
      setSelectedId(story.id);
      setChildName('');
      setLesson('');
    } catch (caught) {
      setCreateError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function saveStoryEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || savingEdit) return;
    setSavingEdit(true);
    setEditMessage(null);
    setStoryError(null);
    try {
      const lines = editLines
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const updated = await updateStorybookStory(selected.id, {
        title: editTitle.trim(),
        lines,
      });
      patchStory(updated);
      setEditMessage('Story saved.');
    } catch (caught) {
      setStoryError(errorMessage(caught));
    } finally {
      setSavingEdit(false);
    }
  }

  async function listen() {
    if (!selected || narrating) return;
    setNarrating(true);
    setStoryError(null);
    try {
      const narration = await narrateStorybookStory(selected.id, 'en');
      patchStory({ ...selected, narration });
      setCurrentMs(0);
    } catch (caught) {
      setStoryError(errorMessage(caught));
    } finally {
      setNarrating(false);
    }
  }

  async function exportStory(storyId: string, format: 'html' | 'pdf' | 'zip') {
    setExporting(format);
    setStoryError(null);
    try {
      const file = await downloadStorybookExport(storyId, format);
      triggerBlobDownload(file.blob, file.filename);
    } catch (caught) {
      setStoryError(errorMessage(caught));
    } finally {
      setExporting(null);
    }
  }

  function saveOfflineCopy(story: Story) {
    try {
      window.localStorage.setItem(offlineKey(story.id), JSON.stringify(story));
      setOfflineMessage('Saved an offline copy of this story on this device.');
    } catch {
      setOfflineMessage('Offline storage is not available in this browser.');
    }
  }

  return (
    <div className="storybook-studio">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Storybook Studio</p>
        <h1>Bedtime stories in a parent voice</h1>
        <p className="studios-shelf-sub">
          A consented parent voice reads short illustrated stories. The child avatar is always an
          illustration — child faces and voices are never cloned.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Storybook Studio…</p>}

      <section className="storybook-voice-card" aria-label="Parent voice">
        <p className="eyebrow">Step 1</p>
        <h2>Parent voice sample</h2>
        <p className="storybook-safety-note">
          Child faces and voices are never cloned. Record only a parent or guardian; the child
          avatar stays an illustration.
        </p>
        {voice?.available ? (
          <div className="storybook-voice-status">
            <span className="memoir-mode-badge">Parent voice on file</span>
            <span className="field-hint">
              {voice.consent ? 'Consent recorded' : 'Consent missing'}
              {voice.created_at ? ` · saved ${voice.created_at}` : ''}
            </span>
            <button
              type="button"
              className="text-button danger-text"
              disabled={voiceBusy}
              onClick={() => void removeVoice()}
            >
              Delete voice sample
            </button>
          </div>
        ) : (
          <p className="field-hint">No parent voice sample yet. {voice?.sample_hint}</p>
        )}
        <form className="storybook-voice-form" onSubmit={(event) => void saveVoice(event)}>
          <label className="field">
            <span className="field-label">Upload about one minute of clear speech</span>
            <input
              type="file"
              accept="audio/wav,audio/webm,audio/mpeg,audio/mp4,audio/ogg"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setVoiceBlob(file);
                setVoiceFilename(file?.name ?? 'parent.wav');
              }}
            />
          </label>
          <div className="persona-action-row">
            <button
              type="button"
              className="ui-button ui-button-secondary"
              onClick={() => void toggleRecordVoice()}
            >
              {recordingVoice ? 'Stop recording' : 'Record parent voice'}
            </button>
          </div>
          {voiceBlob && (
            <p className="field-hint">
              Ready to save: {voiceFilename}
              {voiceBlob instanceof File ? ` (${Math.round(voiceBlob.size / 1024)} KB)` : ''}
            </p>
          )}
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>{STORYBOOK_CONSENT_PROMPT}</span>
          </label>
          {voiceError && (
            <p className="form-error" role="alert">
              {voiceError}
            </p>
          )}
          {voiceMessage && (
            <p className="settings-saved" role="status">
              {voiceMessage}
            </p>
          )}
          <div className="persona-action-row">
            <button type="submit" className="primary-button" disabled={voiceBusy}>
              {voiceBusy ? 'Saving…' : 'Save parent voice'}
            </button>
          </div>
        </form>
      </section>

      <section className="storybook-create-card" aria-label="Create a story">
        <p className="eyebrow">Step 2</p>
        <h2>Pick a theme and a value</h2>
        <form className="storybook-create-form" onSubmit={(event) => void createStory(event)}>
          <label className="field">
            <span className="field-label">Theme</span>
            <select value={theme} onChange={(event) => setTheme(event.target.value)}>
              {themes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Child&apos;s name (optional, illustration only)</span>
            <input
              type="text"
              value={childName}
              maxLength={30}
              onChange={(event) => setChildName(event.target.value)}
              placeholder="Mia"
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Value to practise</span>
            <input
              type="text"
              value={lesson}
              maxLength={120}
              onChange={(event) => setLesson(event.target.value)}
              placeholder="small steps count"
            />
          </label>
          {createError && (
            <p className="form-error" role="alert">
              {createError}
            </p>
          )}
          <div className="persona-action-row">
            <button
              type="submit"
              className="primary-button"
              disabled={creating || !childName.trim()}
            >
              {creating ? 'Writing…' : 'Create story draft'}
            </button>
          </div>
        </form>
      </section>

      <section className="storybook-shelf" aria-label="Bedtime shelf">
        <p className="eyebrow">Step 3</p>
        <h2>Bedtime shelf</h2>
        {stories.length === 0 ? (
          <p className="field-hint">
            No stories yet. Create a draft above and it will appear on the bedtime shelf.
          </p>
        ) : (
          <ul className="storybook-shelf-list">
            {stories.map((story) => (
              <li key={story.id}>
                <button
                  type="button"
                  className={`storybook-shelf-card ${story.id === selectedId ? 'is-active' : ''}`.trim()}
                  aria-pressed={story.id === selectedId}
                  onClick={() => setSelectedId(story.id)}
                >
                  <strong>{story.title}</strong>
                  <span className="field-hint">
                    {story.theme_title} · {story.lines.length} lines
                    {story.narration ? ' · narrated' : ' · not narrated yet'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected && (
          <article className="storybook-player" aria-label="Story player">
            <div className="storybook-player-head">
              <img
                className="storybook-illustration"
                src={storybookIllustrationUrl(selected.id)}
                alt={`Illustrated child avatar for ${selected.child_name}, never a cloned face`}
              />
              <div>
                <span className="memoir-mode-badge">Illustrated child avatar · never cloned</span>
                <p className="field-hint">{selected.illustration.note}</p>
                {!selected.narration && (
                  <p className="field-hint">
                    Listen once to narrate with the consented parent voice and enable word
                    highlighting.
                  </p>
                )}
                <div className="persona-action-row">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={narrating}
                    onClick={() => void listen()}
                  >
                    {narrating ? 'Narrating…' : selected.narration ? 'Listen again' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button-secondary"
                    disabled={exporting !== null}
                    onClick={() => void exportStory(selected.id, 'html')}
                  >
                    {exporting === 'html' ? 'Exporting…' : 'Export HTML'}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button-secondary"
                    disabled={exporting !== null}
                    onClick={() => void exportStory(selected.id, 'pdf')}
                  >
                    {exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button-secondary"
                    disabled={exporting !== null}
                    onClick={() => void exportStory(selected.id, 'zip')}
                  >
                    {exporting === 'zip' ? 'Preparing…' : 'Offline download (ZIP)'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => saveOfflineCopy(selected)}
                  >
                    Save offline copy
                  </button>
                </div>
                {offlineMessage && (
                  <p className="settings-saved" role="status">
                    {offlineMessage}
                  </p>
                )}
              </div>
            </div>

            {storyError && (
              <p className="form-error" role="alert">
                {storyError}
              </p>
            )}

            {selected.narration && (
              <div className="storybook-listen">
                <audio
                  controls
                  src={selected.narration.audio_url}
                  aria-label={`${selected.title} narration`}
                  onTimeUpdate={(event) => setCurrentMs(event.currentTarget.currentTime * 1000)}
                  onEnded={() => setCurrentMs(0)}
                />
                <p className="field-hint">{selected.narration.label}</p>
                <div className="storybook-lines" aria-label="Story with word highlighting">
                  {selected.narration.lines.map((line, lineIndex) => (
                    <p key={lineIndex} className="story-line">
                      {line.words.map((word, wordIndex) => {
                        const active =
                          currentMs >= word.start_ms && currentMs < word.end_ms;
                        return (
                          <span
                            key={`${word.start_ms}-${wordIndex}`}
                            className={`story-word ${active ? 'is-active' : ''}`.trim()}
                            aria-current={active ? 'true' : undefined}
                          >
                            {word.word}{' '}
                          </span>
                        );
                      })}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <form className="storybook-edit-form" onSubmit={(event) => void saveStoryEdit(event)}>
              <h3>Edit story draft</h3>
              <label className="field">
                <span className="field-label">Title</span>
                <input
                  type="text"
                  value={editTitle}
                  maxLength={120}
                  onChange={(event) => setEditTitle(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Story lines (one per line)</span>
                <textarea
                  rows={6}
                  value={editLines}
                  onChange={(event) => setEditLines(event.target.value)}
                />
              </label>
              {editMessage && (
                <p className="settings-saved" role="status">
                  {editMessage}
                </p>
              )}
              <div className="persona-action-row">
                <button type="submit" className="primary-button" disabled={savingEdit}>
                  {savingEdit ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </form>
          </article>
        )}
      </section>
    </div>
  );
}
