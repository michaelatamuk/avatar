import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  attachStorybookAmbience,
  clearStorybookAmbience,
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
  useStorybookPersonaVoice,
  type Story,
  type StorybookTheme,
  type StoryParentVoice,
} from '../../api/studios';
import { soundClips, type SoundClip } from '../../api/sound';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { startAudioRecording, type ActiveRecorder } from './recorder';
import { triggerBlobDownload } from './utils';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function StorybookStudio() {
  const personas = usePersonasOptional()?.personas ?? [];
  const voicePersonas = personas.filter((persona) => persona.voice_ready);
  const savedVoicePersona =
    voicePersonas.find((persona) => persona.name === 'My clip star') ?? voicePersonas[0] ?? null;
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
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const recorderRef = useRef<ActiveRecorder | null>(null);
  const recordingTimerRef = useRef<number | null>(null);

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
  const [autoPlayId, setAutoPlayId] = useState<string | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const narrationAudioRef = useRef<HTMLAudioElement | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [soundList, setSoundList] = useState<SoundClip[]>([]);
  const [ambienceChoice, setAmbienceChoice] = useState('');
  const [ambienceBusy, setAmbienceBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      storybookThemes(),
      storybookVoices(),
      storybookStories(),
      soundClips().catch(() => ({ clips: [] as SoundClip[] })),
    ])
      .then(([themeData, voiceData, storyData, soundData]) => {
        if (cancelled) return;
        setThemes(themeData.themes);
        if (themeData.themes.length > 0) setTheme(themeData.themes[0].id);
        setVoice(voiceData);
        setStories(storyData.stories);
        setSoundList(soundData.clips);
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
      setAmbienceChoice('');
      return;
    }
    setEditTitle(selected.title);
    setEditLines(selected.lines.join('\n'));
    setCurrentMs(0);
    setAmbienceChoice(selected.ambience_sound_id ?? '');
  }, [selected?.id, selected?.title, selected?.lines, selected?.ambience_sound_id]);

  async function handleAttachAmbience() {
    if (!selected || ambienceBusy || !ambienceChoice) return;
    setAmbienceBusy('attach');
    setStoryError(null);
    try {
      patchStory(await attachStorybookAmbience(selected.id, ambienceChoice));
    } catch (caught) {
      setStoryError(errorMessage(caught));
    } finally {
      setAmbienceBusy(null);
    }
  }

  async function handleClearAmbience() {
    if (!selected || ambienceBusy) return;
    setAmbienceBusy('clear');
    setStoryError(null);
    try {
      patchStory(await clearStorybookAmbience(selected.id));
      setAmbienceChoice('');
    } catch (caught) {
      setStoryError(errorMessage(caught));
    } finally {
      setAmbienceBusy(null);
    }
  }

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current !== null) window.clearInterval(recordingTimerRef.current);
      recorderRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!autoPlayId || !selected?.narration) return;
    if (selected.narration.id !== autoPlayId) return;
    setAutoPlayId(null);
    void narrationAudioRef.current?.play().catch(() => undefined);
  }, [autoPlayId, selected]);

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

  async function reuseSavedVoice(persona: { id: string; name: string }) {
    if (voiceBusy) return;
    setVoiceBusy(true);
    setVoiceError(null);
    setVoiceMessage(null);
    try {
      const updated = await useStorybookPersonaVoice(persona.id);
      setVoice(updated);
      setVoiceBlob(null);
      setVoiceMessage(`Using ${persona.name}'s saved voice for stories.`);
    } catch (caught) {
      setVoiceError(errorMessage(caught));
    } finally {
      setVoiceBusy(false);
    }
  }

  function clearRecordingTimer() {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }

  async function toggleRecordVoice() {
    if (recordingVoice) {
      const recorder = recorderRef.current;
      const elapsed = recordingSeconds;
      recorderRef.current = null;
      clearRecordingTimer();
      setRecordingVoice(false);
      if (!recorder) return;
      try {
        const blob = await recorder.stop();
        setVoiceBlob(blob);
        setVoiceFilename('parent-recording.webm');
        setVoiceSeconds(elapsed);
        setVoiceMessage(`Recording kept (${elapsed}s). Tick the consent box, then save.`);
      } catch (caught) {
        setVoiceError(errorMessage(caught));
      }
      return;
    }
    setVoiceError(null);
    setVoiceMessage(null);
    try {
      recorderRef.current = await startAudioRecording();
      setRecordingVoice(true);
      setRecordingSeconds(0);
      clearRecordingTimer();
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((value) => value + 1);
      }, 1000);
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
    setStoryError(null);
    if (selected.narration) {
      setCurrentMs(0);
      try {
        await narrationAudioRef.current?.play();
      } catch {
        setStoryError('Tap the play button on the audio player to listen.');
      }
      return;
    }
    setNarrating(true);
    try {
      const narration = await narrateStorybookStory(selected.id, 'en');
      patchStory({ ...selected, narration });
      setCurrentMs(0);
      setAutoPlayId(narration.id);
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

  const voiceSaved = Boolean(voice?.available);

  return (
    <div className="storybook-board">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="storybook-simple-head">
        <p className="eyebrow">Storybook Studio</p>
        <h1>Bedtime stories in a parent voice</h1>
        <p className="storybook-simple-sub">Add a parent voice, create a story, press Listen.</p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Storybook Studio…</p>}

      <section className="storybook-step" aria-label={voiceSaved ? 'Parent voice saved' : 'Parent voice'}>
        {voiceSaved ? (
          <div className="storybook-voice-bar">
            <div>
              <span className="voice-saved-pill">✓ Parent voice saved</span>
              {voiceMessage && (
                <p className="settings-saved" role="status">
                  {voiceMessage}
                </p>
              )}
              <p className="field-hint">
                Child faces and voices are never cloned — the child avatar is always an
                illustration.
              </p>
            </div>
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
          <>
            <div className="storybook-step-head">
              <span className="storybook-step-num">1</span>
              <div>
                <h2>Add a parent voice</h2>
                <p className="field-hint">About one minute of clear speech. Upload or record it.</p>
              </div>
            </div>
            <form className="storybook-voice-form" onSubmit={(event) => void saveVoice(event)}>
              {savedVoicePersona && (
                <>
                  <div className="storybook-reuse">
                    <div>
                      <strong>Already saved your voice?</strong>
                      <p className="field-hint">
                        Use the same voice you recorded for {savedVoicePersona.name} — no need to
                        record it again. Storybook only borrows that sample to read stories.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={voiceBusy}
                      onClick={() => void reuseSavedVoice(savedVoicePersona)}
                    >
                      {voiceBusy ? 'Using…' : `Use ${savedVoicePersona.name}'s voice`}
                    </button>
                  </div>
                  <div className="storybook-or" aria-hidden="true">
                    <span>or add a different voice</span>
                  </div>
                </>
              )}
              <div className="storybook-pick-row">
                <label className="storybook-upload-card" htmlFor="storybook-voice-file">
                  <input
                    id="storybook-voice-file"
                    className="start-photo-input"
                    type="file"
                    accept="audio/wav,audio/webm,audio/mpeg,audio/mp4,audio/ogg"
                    aria-label="Upload about one minute of clear speech"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setVoiceBlob(file);
                      setVoiceFilename(file?.name ?? 'parent.wav');
                    }}
                  />
                  <span className="storybook-pick-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 16V4" />
                      <path d="M7 9l5-5 5 5" />
                      <path d="M4 20h16" />
                    </svg>
                  </span>
                  <strong>Upload a voice sample</strong>
                  <span className="field-hint">MP3, WAV, M4A, WebM or OGG</span>
                </label>
                <button
                  type="button"
                  className={`storybook-record-card ${recordingVoice ? 'is-recording' : ''}`.trim()}
                  onClick={() => void toggleRecordVoice()}
                >
                  <span className="storybook-pick-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="3" width="6" height="11" rx="3" />
                      <path d="M5 11a7 7 0 0 0 14 0" />
                      <path d="M12 18v3" />
                    </svg>
                  </span>
                  <strong>{recordingVoice ? 'Stop recording' : 'Record a parent voice'}</strong>
                  {recordingVoice ? (
                    <>
                      <span className="storybook-rec-timer" role="timer">
                        {Math.floor(recordingSeconds / 60)}:
                        {String(recordingSeconds % 60).padStart(2, '0')}
                      </span>
                      <span className="field-hint">Aim for 40–60 seconds, then tap to stop</span>
                    </>
                  ) : (
                    <span className="field-hint">About 1 minute</span>
                  )}
                </button>
              </div>
              {voiceBlob && (
                <p className="storybook-ready-file">
                  ✓ {voiceFilename}
                  {voiceSeconds > 0 ? ` · ${voiceSeconds}s` : ''} — tick consent, then save
                </p>
              )}
              <label className="checkbox-inline storybook-consent">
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
              <button
                type="submit"
                className="primary-button storybook-save-voice"
                disabled={voiceBusy || !voiceBlob || !consent}
              >
                {voiceBusy ? 'Saving…' : 'Save voice'}
              </button>
              <p className="field-hint">Child faces and voices are never cloned.</p>
            </form>
          </>
        )}
      </section>

      {voiceSaved && (
        <section className="storybook-step" aria-label="Create a story">
          <div className="storybook-step-head">
            <span className="storybook-step-num">2</span>
            <div>
              <h2>Create a story</h2>
              <p className="field-hint">Pick a theme, name the child and add the value.</p>
            </div>
          </div>
          <form className="storybook-simple-form" onSubmit={(event) => void createStory(event)}>
            <div className="storybook-fields">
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
                <span className="field-label">Child&apos;s name</span>
                <input
                  type="text"
                  value={childName}
                  maxLength={30}
                  onChange={(event) => setChildName(event.target.value)}
                  placeholder="e.g. Mia"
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
                  placeholder="e.g. small steps count"
                />
              </label>
            </div>
            {createError && (
              <p className="form-error" role="alert">
                {createError}
              </p>
            )}
            <button
              type="submit"
              className="primary-button"
              disabled={creating || !childName.trim()}
            >
              {creating ? 'Writing…' : 'Create story'}
            </button>
          </form>
        </section>
      )}

      {voiceSaved && stories.length > 0 && selected && (
        <section className="storybook-step" aria-label="Bedtime shelf">
          <div className="storybook-shelf-chips" role="group" aria-label="Bedtime shelf">
            {stories.map((story) => (
              <button
                key={story.id}
                type="button"
                className={`storybook-shelf-chip ${story.id === selectedId ? 'is-active' : ''}`.trim()}
                aria-pressed={story.id === selectedId}
                onClick={() => setSelectedId(story.id)}
              >
                {story.title}
              </button>
            ))}
          </div>
          <article className="storybook-player" aria-label="Story player">
            <div className="storybook-player-head">
              <img
                className="storybook-illustration"
                src={storybookIllustrationUrl(selected.id)}
                alt={`Illustrated child avatar for ${selected.child_name}, never a cloned face`}
              />
              <div className="storybook-player-info">
                <span className="voice-saved-pill">Illustrated avatar · never a clone</span>
                <h2>{selected.title}</h2>
                <p className="field-hint">
                  {selected.theme_title} · {selected.lines.length} lines
                  {selected.narration ? ' · narrated' : ''}
                </p>
                <div className="storybook-main-actions">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={narrating}
                    onClick={() => void listen()}
                  >
                    {narrating ? 'Preparing audio…' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    className="ui-button ui-button-secondary"
                    disabled={exporting !== null}
                    onClick={() => void exportStory(selected.id, 'zip')}
                  >
                    {exporting === 'zip' ? 'Preparing…' : 'Download story'}
                  </button>
                </div>
                {narrating && (
                  <p className="field-hint" role="status">
                    Making the audio with your saved voice — this can take up to a minute, then it
                    plays automatically.
                  </p>
                )}
                {storyError && (
                  <p className="form-error" role="alert">
                    {storyError}
                  </p>
                )}
                <div className="clean-result storybook-ambience" aria-label="Story ambience">
                  <span className="field-label">Story ambience</span>
                  <label className="field">
                    <span className="field-label">Ambience clip</span>
                    <select
                      aria-label="Story ambience clip"
                      value={ambienceChoice}
                      onChange={(event) => setAmbienceChoice(event.target.value)}
                    >
                      <option value="">No ambience</option>
                      {soundList.map((clip) => (
                        <option key={clip.id} value={clip.id}>
                          {clip.title} ({clip.duration}s)
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="creator-actions">
                    <button
                      type="button"
                      className="ui-button ui-button-secondary ui-button-sm"
                      disabled={ambienceBusy !== null || !ambienceChoice}
                      onClick={() => void handleAttachAmbience()}
                    >
                      {ambienceBusy === 'attach' ? 'Attaching...' : 'Attach ambience'}
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      disabled={
                        ambienceBusy !== null ||
                        !(selected.ambience_audio_url || selected.ambience)
                      }
                      onClick={() => void handleClearAmbience()}
                    >
                      {ambienceBusy === 'clear' ? 'Clearing...' : 'Clear ambience'}
                    </button>
                  </div>
                  {selected.ambience_audio_url && (
                    <audio
                      controls
                      src={selected.ambience_audio_url}
                      aria-label="Story ambience"
                    />
                  )}
                </div>
                <details className="storybook-more">
                  <summary>Edit story</summary>
                  <div className="storybook-more-actions">
                    <button
                      type="button"
                      className="ui-button ui-button-secondary ui-button-sm"
                      disabled={exporting !== null}
                      onClick={() => void exportStory(selected.id, 'html')}
                    >
                      {exporting === 'html' ? 'Exporting…' : 'Export HTML'}
                    </button>
                    <button
                      type="button"
                      className="ui-button ui-button-secondary ui-button-sm"
                      disabled={exporting !== null}
                      onClick={() => void exportStory(selected.id, 'pdf')}
                    >
                      {exporting === 'pdf' ? 'Exporting…' : 'Export PDF'}
                    </button>
                  </div>
                  <form className="storybook-edit-form" onSubmit={(event) => void saveStoryEdit(event)}>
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
                        rows={5}
                        value={editLines}
                        onChange={(event) => setEditLines(event.target.value)}
                      />
                    </label>
                    {editMessage && (
                      <p className="settings-saved" role="status">
                        {editMessage}
                      </p>
                    )}
                    <button type="submit" className="primary-button" disabled={savingEdit}>
                      {savingEdit ? 'Saving…' : 'Save changes'}
                    </button>
                  </form>
                </details>
              </div>
            </div>

            {selected.narration && (
              <div className="storybook-listen">
                <audio
                  ref={narrationAudioRef}
                  controls
                  src={selected.narration.audio_url}
                  aria-label={`${selected.title} narration`}
                  onTimeUpdate={(event) => setCurrentMs(event.currentTarget.currentTime * 1000)}
                  onEnded={() => setCurrentMs(0)}
                />
                <div className="storybook-lines" aria-label="Story with word highlighting">
                  {selected.narration.lines.map((line, lineIndex) => (
                    <p key={lineIndex} className="story-line">
                      {line.words.map((word, wordIndex) => {
                        const active = currentMs >= word.start_ms && currentMs < word.end_ms;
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
          </article>
        </section>
      )}
    </div>
  );
}
