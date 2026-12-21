import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import {
  createDubJob,
  deleteDubJob,
  dubJobs,
  dubLanguages,
  transcribeDubMedia,
  updateDubJob,
  type DubJob,
  type DubLanguage,
} from '../../api/studios';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { InterpreterPanel } from '../tools/InterpreterPanel';
import { RevoicePanel } from './RevoicePanel';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function DubStudio() {
  const navigate = useNavigate();
  const { voices, synthesize } = useVoice();
  const personas = usePersonasOptional()?.personas ?? [];
  const [languages, setLanguages] = useState<DubLanguage[]>([]);
  const [jobs, setJobs] = useState<DubJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('en');
  const [targetLanguage, setTargetLanguage] = useState('es');
  const [script, setScript] = useState('');
  const [creating, setCreating] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editScript, setEditScript] = useState('');
  const [editVoiceId, setEditVoiceId] = useState('default');
  const [saving, setSaving] = useState(false);
  const [showInterpreter, setShowInterpreter] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [personaId, setPersonaId] = useState('');
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([dubLanguages(), dubJobs()])
      .then(([languageData, jobData]) => {
        if (cancelled) return;
        setLanguages(languageData.languages);
        setJobs(jobData.jobs);
        setSelectedId((current) => current ?? jobData.jobs[0]?.id ?? null);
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
    () => jobs.find((job) => job.id === selectedId) ?? null,
    [jobs, selectedId],
  );

  useEffect(() => {
    if (!selected) {
      setEditTitle('');
      setEditScript('');
      setEditVoiceId('default');
      setAudioUrl(null);
      return;
    }
    setEditTitle(selected.title);
    setEditScript(selected.dub_script);
    setEditVoiceId(selected.voice_id || 'default');
    setAudioUrl(null);
    setSavedMessage(null);
    setActionError(null);
  }, [selected?.id]);

  const photoPersonas = useMemo(
    () => personas.filter((persona) => Boolean(persona.photo_url)),
    [personas],
  );

  useEffect(() => {
    if (personaId) return;
    const preferred = photoPersonas[0] ?? personas[0];
    if (preferred) setPersonaId(preferred.id);
  }, [personaId, personas, photoPersonas]);

  const voiceOptions = voices.length > 0 ? voices : [{ id: 'default', name: 'Default voice' }];

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const job = await createDubJob({
        title: title.trim(),
        source_language: sourceLanguage,
        target_language: targetLanguage,
        script,
        voice_id: voiceOptions[0]?.id ?? 'default',
      });
      setJobs((previous) => [job, ...previous]);
      setSelectedId(job.id);
      setTitle('');
      setScript('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleTranscribe(file: File | null) {
    if (!file || transcribing) return;
    setTranscribing(true);
    setError(null);
    try {
      const result = await transcribeDubMedia(file);
      setScript(result.script);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 120));
      }
      const detected = result.language.toLowerCase().slice(0, 2);
      if (detected && languages.some((language) => language.id === detected)) {
        setSourceLanguage(detected);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setTranscribing(false);
    }
  }

  async function handleSave() {
    if (!selected || saving) return;
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      const updated = await updateDubJob(selected.id, {
        title: editTitle.trim(),
        dub_script: editScript,
        voice_id: editVoiceId,
      });
      setJobs((previous) => previous.map((job) => (job.id === updated.id ? updated : job)));
      setSavedMessage('Dub saved.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleSpeak() {
    if (!selected || speaking) return;
    setSpeaking(true);
    setActionError(null);
    try {
      const blob = await synthesize(editScript, selected.target_language, undefined, editVoiceId || 'default');
      setAudioUrl(URL.createObjectURL(blob));
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setSpeaking(false);
    }
  }

  async function handleRender() {
    if (!selected || rendering) return;
    const chosen = personas.find((persona) => persona.id === personaId) ?? photoPersonas[0];
    if (!chosen) {
      setActionError('Create a persona with a photo first to render a talking-head video.');
      return;
    }
    setRendering(true);
    setActionError(null);
    try {
      const job = await api.createPresenterJob({
        persona_id: chosen.id,
        title: editTitle.trim() || selected.title,
        script: editScript,
        language: selected.target_language,
        voice_id: editVoiceId || 'default',
        style: 'neutral',
        aspect: '9:16',
        captions: 'burned',
      });
      navigate(`/present/${encodeURIComponent(job.id)}`);
    } catch (caught) {
      setActionError(errorMessage(caught));
    } finally {
      setRendering(false);
    }
  }

  async function handleDelete(jobId: string) {
    setError(null);
    try {
      await deleteDubJob(jobId);
      const remaining = jobs.filter((job) => job.id !== jobId);
      setJobs(remaining);
      if (selectedId === jobId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const slug = (editTitle || selected?.title || 'avatar-dub')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'avatar-dub';

  return (
    <div className="creator-studio dub-studio">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Dub Studio</p>
        <h1>Dub your video into another language</h1>
        <p className="studios-shelf-sub">
          Paste the script, pick a language and a voice, then listen to the dub or render a
          talking-head video with a persona. Demo mode works offline; connect a language model for
          real translation.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Dub Studio…</p>}

      <div className="creator-grid">
        <section className="creator-card" aria-label="New dub">
          <p className="eyebrow">Step 1</p>
          <h2>New dub</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Title (optional)</span>
              <input
                type="text"
                value={title}
                maxLength={120}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Product launch clip"
              />
            </label>
            <div className="creator-form-row">
              <label className="field">
                <span className="field-label">From</span>
                <select value={sourceLanguage} onChange={(event) => setSourceLanguage(event.target.value)}>
                  {languages.map((language) => (
                    <option key={language.id} value={language.id}>
                      {language.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Into</span>
                <select value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value)}>
                  {languages.map((language) => (
                    <option key={language.id} value={language.id}>
                      {language.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dub-media">
                Upload video or audio to transcribe (optional)
              </label>
              <input
                id="dub-media"
                type="file"
                accept="audio/*,video/mp4,video/webm,video/quicktime,.mp3,.wav,.m4a"
                onChange={(event) => void handleTranscribe(event.target.files?.[0] ?? null)}
              />
              <span className="field-hint">
                {transcribing
                  ? 'Transcribing locally…'
                  : 'Uses the local speech helper; the transcript fills the script below.'}
              </span>
            </div>
            <label className="field">
              <span className="field-label">What is said in the video</span>
              <textarea
                rows={5}
                value={script}
                maxLength={3000}
                onChange={(event) => setScript(event.target.value)}
                placeholder="Paste or type the spoken script…"
                required
              />
            </label>
            <button
              type="submit"
              className="primary-button"
              disabled={creating || !script.trim() || sourceLanguage === targetLanguage}
            >
              {creating ? 'Translating…' : 'Create dub'}
            </button>
            {sourceLanguage === targetLanguage && (
              <p className="field-hint">Pick a different target language.</p>
            )}
          </form>
        </section>

        <section className="creator-card" aria-label="Saved dubs">
          <p className="eyebrow">Your dubs</p>
          <h2>Saved dubs</h2>
          {jobs.length === 0 ? (
            <p className="field-hint">No dubs yet. Create one on the left — demo translation works without a model.</p>
          ) : (
            <ul className="creator-list">
              {jobs.map((job) => (
                <li key={job.id}>
                  <button
                    type="button"
                    className={`creator-list-item ${job.id === selectedId ? 'is-active' : ''}`.trim()}
                    aria-pressed={job.id === selectedId}
                    onClick={() => setSelectedId(job.id)}
                  >
                    <strong>{job.title}</strong>
                    <span>
                      {job.source_language_title} → {job.target_language_title} ·{' '}
                      {job.translation_mode === 'llm' ? 'Model translation' : 'Demo translation'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <RevoicePanel />

      {selected && (
        <section className="creator-card creator-result" aria-label="Dub script">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">
                {selected.source_language_title} → {selected.target_language_title}
              </p>
              <h2>{editTitle || selected.title}</h2>
            </div>
            <button
              type="button"
              className="text-button danger-text"
              onClick={() => void handleDelete(selected.id)}
            >
              Delete
            </button>
          </div>

          {selected.note && (
            <p className={selected.translation_mode === 'demo' ? 'creator-note is-warn' : 'creator-note'}>
              {selected.note}
            </p>
          )}

          <label className="field">
            <span className="field-label">Dub script ({selected.target_language_title})</span>
            <textarea
              rows={5}
              value={editScript}
              maxLength={4000}
              onChange={(event) => setEditScript(event.target.value)}
            />
          </label>

          <div className="creator-form-row">
            <label className="field">
              <span className="field-label">Voice</span>
              <select value={editVoiceId} onChange={(event) => setEditVoiceId(event.target.value)}>
                {voiceOptions.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Talking-head persona</span>
              <select value={personaId} onChange={(event) => setPersonaId(event.target.value)}>
                {personas.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.name}
                    {persona.photo_url ? '' : ' (add a photo in Casting Room)'}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="creator-actions">
            <button type="button" className="primary-button" disabled={saving} onClick={() => void handleSave()}>
              {saving ? 'Saving…' : 'Save dub'}
            </button>
            <button type="button" className="ui-button ui-button-secondary" disabled={speaking} onClick={() => void handleSpeak()}>
              {speaking ? 'Making audio…' : 'Play dub audio'}
            </button>
            <button
              type="button"
              className="ui-button ui-button-secondary"
              disabled={rendering}
              onClick={() => void handleRender()}
            >
              {rendering ? 'Starting render…' : 'Render talking-head video'}
            </button>
            <a
              className="ui-button ui-button-secondary"
              href={`/api/dub/jobs/${encodeURIComponent(selected.id)}/export?format=pdf`}
              download={`${slug}-${selected.target_language}-script.pdf`}
            >
              Download script PDF
            </a>
            <a
              className="ui-button ui-button-secondary"
              href={`/api/dub/jobs/${encodeURIComponent(selected.id)}/export?format=json`}
              download={`${slug}-${selected.target_language}-script.json`}
            >
              Download script JSON
            </a>
          </div>
          {savedMessage && (
            <p className="settings-saved" role="status">
              {savedMessage}
            </p>
          )}
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {audioUrl && (
            <div className="creator-audio">
              <audio controls autoPlay src={audioUrl} aria-label="Dub audio" />
              <a className="ui-button ui-button-secondary" href={audioUrl} download={`${slug}-${selected.target_language}.wav`}>
                Download WAV
              </a>
            </div>
          )}
        </section>
      )}

      <details
        className="creator-card dub-interpreter-card"
        aria-label="Text interpreter"
        onToggle={(event) => setShowInterpreter(event.currentTarget.open)}
      >
        <summary>
          <strong>Translate text (interpreter fallback)</strong>
        </summary>
        {showInterpreter && <InterpreterPanel compact />}
      </details>
    </div>
  );
}
