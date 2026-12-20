import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import {
  createLesson,
  deleteLesson,
  lessons as fetchLessons,
  type Lesson,
} from '../../api/studios';
import { usePersonasOptional } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const LEVELS = [
  { id: 'beginner', title: 'Beginner' },
  { id: 'intermediate', title: 'Intermediate' },
  { id: 'advanced', title: 'Advanced' },
];

export function LessonStudio() {
  const navigate = useNavigate();
  const { voices, synthesize } = useVoice();
  const personas = usePersonasOptional()?.personas ?? [];
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState('beginner');
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [voiceId, setVoiceId] = useState('default');
  const [speaking, setSpeaking] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [personaId, setPersonaId] = useState('');
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchLessons()
      .then((data) => {
        if (cancelled) return;
        setLessons(data.lessons);
        setSelectedId((current) => current ?? data.lessons[0]?.id ?? null);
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
    () => lessons.find((item) => item.id === selectedId) ?? null,
    [lessons, selectedId],
  );

  useEffect(() => {
    setQuizAnswers({});
    setAudioUrl(null);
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
  useEffect(() => {
    if (voiceId === 'default' && voiceOptions[0]?.id) setVoiceId(voiceOptions[0].id);
  }, [voiceId, voiceOptions]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const lesson = await createLesson({ topic: topic.trim(), level, notes: notes.trim() });
      setLessons((previous) => [lesson, ...previous]);
      setSelectedId(lesson.id);
      setTopic('');
      setNotes('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(lessonId: string) {
    setError(null);
    try {
      await deleteLesson(lessonId);
      const remaining = lessons.filter((item) => item.id !== lessonId);
      setLessons(remaining);
      if (selectedId === lessonId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleSpeak() {
    if (!selected || speaking) return;
    setSpeaking(true);
    setActionError(null);
    try {
      const blob = await synthesize(selected.narration_script, 'en', undefined, voiceId || 'default');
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
      setActionError('Create a persona with a photo first to render a lesson video.');
      return;
    }
    setRendering(true);
    setActionError(null);
    try {
      const job = await api.createPresenterJob({
        persona_id: chosen.id,
        title: selected.title,
        script: selected.narration_script,
        language: 'en',
        voice_id: voiceId || 'default',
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

  const slug = (selected?.title || 'avatar-lesson')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'avatar-lesson';

  return (
    <div className="creator-studio lesson-studio">
      <div className="studios-breadcrumb">
        <Link to="/studios">← All studios</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Lesson Studio</p>
        <h1>Turn a topic or your notes into a short lesson</h1>
        <p className="studios-shelf-sub">
          Get a clear summary, key points and a quick quiz, listen to it in a persona voice, or
          render it as a talking-head lesson video.
        </p>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Lesson Studio…</p>}

      <div className="creator-grid">
        <section className="creator-card" aria-label="New lesson">
          <p className="eyebrow">Step 1</p>
          <h2>New lesson</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Topic</span>
              <input
                type="text"
                value={topic}
                maxLength={120}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="e.g. How vaccines work"
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Level</span>
              <select value={level} onChange={(event) => setLevel(event.target.value)}>
                {LEVELS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Your notes (optional)</span>
              <textarea
                rows={5}
                value={notes}
                maxLength={4000}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Paste notes or facts you want the lesson to follow…"
              />
            </label>
            <button type="submit" className="primary-button" disabled={creating || !topic.trim()}>
              {creating ? 'Building lesson…' : 'Create lesson'}
            </button>
          </form>
        </section>

        <section className="creator-card" aria-label="Saved lessons">
          <p className="eyebrow">Your lessons</p>
          <h2>Saved lessons</h2>
          {lessons.length === 0 ? (
            <p className="field-hint">No lessons yet. Ask for one on the left — it works without a model.</p>
          ) : (
            <ul className="creator-list">
              {lessons.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`creator-list-item ${item.id === selectedId ? 'is-active' : ''}`.trim()}
                    aria-pressed={item.id === selectedId}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <strong>{item.title}</strong>
                    <span>
                      {item.level} · {item.source === 'llm' ? 'Model lesson' : 'Demo lesson'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {selected && (
        <section className="creator-card creator-result" aria-label="Lesson">
          <div className="creator-result-head">
            <div>
              <p className="eyebrow">
                {selected.level} · {selected.source === 'llm' ? 'Model lesson' : 'Demo lesson'}
              </p>
              <h2>{selected.title}</h2>
            </div>
            <div className="creator-actions">
              <a
                className="ui-button ui-button-secondary"
                href={`/api/lessons/${encodeURIComponent(selected.id)}/export?format=pdf`}
                download={`${slug}.pdf`}
              >
                Download handout PDF
              </a>
              <a
                className="ui-button ui-button-secondary"
                href={`/api/lessons/${encodeURIComponent(selected.id)}/export?format=json`}
                download={`${slug}.json`}
              >
                Download lesson JSON
              </a>
              <button
                type="button"
                className="text-button danger-text"
                onClick={() => void handleDelete(selected.id)}
              >
                Delete
              </button>
            </div>
          </div>
          <p className="creator-summary">{selected.summary}</p>

          <div className="creator-sections">
            {selected.sections.map((section) => (
              <article key={section.heading} className="creator-section">
                <h3>{section.heading}</h3>
                <p>{section.body}</p>
              </article>
            ))}
          </div>

          <div className="creator-key-points">
            <h3>Key points</h3>
            <ul>
              {selected.key_points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>

          <div className="creator-quiz" aria-label="Lesson quiz">
            <h3>Quick quiz</h3>
            {selected.quiz.map((question, questionIndex) => {
              const chosen = quizAnswers[questionIndex];
              return (
                <fieldset key={`${questionIndex}-${question.question}`} className="creator-quiz-item">
                  <legend>
                    {questionIndex + 1}. {question.question}
                  </legend>
                  {question.options.map((option, optionIndex) => (
                    <label key={option} className="creator-quiz-option">
                      <input
                        type="radio"
                        name={`lesson-quiz-${selected.id}-${questionIndex}`}
                        checked={chosen === optionIndex}
                        onChange={() =>
                          setQuizAnswers((previous) => ({ ...previous, [questionIndex]: optionIndex }))
                        }
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                  {chosen !== undefined && (
                    <p
                      className={
                        chosen === question.answer_index ? 'creator-quiz-good' : 'creator-quiz-bad'
                      }
                      role="status"
                    >
                      {chosen === question.answer_index
                        ? 'Correct.'
                        : `Not quite — the answer is “${question.options[question.answer_index]}”.`}{' '}
                      {question.explanation}
                    </p>
                  )}
                </fieldset>
              );
            })}
          </div>

          <p className="creator-note">Practice: {selected.practice_task}</p>

          <div className="creator-form-row">
            <label className="field">
              <span className="field-label">Voice</span>
              <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
                {voiceOptions.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Lesson presenter</span>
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
            <button
              type="button"
              className="primary-button"
              disabled={speaking}
              onClick={() => void handleSpeak()}
            >
              {speaking ? 'Making audio…' : 'Listen to lesson'}
            </button>
            <button
              type="button"
              className="ui-button ui-button-secondary"
              disabled={rendering}
              onClick={() => void handleRender()}
            >
              {rendering ? 'Starting render…' : 'Render lesson video'}
            </button>
          </div>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          {audioUrl && (
            <div className="creator-audio">
              <audio controls autoPlay src={audioUrl} aria-label="Lesson audio" />
              <a className="ui-button ui-button-secondary" href={audioUrl} download={`${slug}.wav`}>
                Download WAV
              </a>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
