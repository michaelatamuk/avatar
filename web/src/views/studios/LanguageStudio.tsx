import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addLanguagePhrase,
  buildLanguageLesson,
  buildLanguageSong,
  checkLanguagePronunciation,
  checkLanguagePronunciationAudio,
  createLanguageDeck,
  deleteLanguageDeck,
  deleteLanguagePhrase,
  importLanguagePhrasesCsv,
  languageDecks,
  renderLanguagePhraseAudio,
  sendLanguageRoleplayTurn,
  startLanguageRoleplay,
  updateLanguageDeck,
  updateLanguagePhrase,
  type LanguageDeck,
  type LanguageLesson,
  type LanguagePhrase,
  type LanguagePronunciationAudioResult,
  type LanguagePronunciationResult,
  type LanguageSong,
} from '../../api/language';
import { useLocalVoices } from '../../state/useLocalVoices';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

const LANGUAGES = [
  ['en', 'English'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['it', 'Italian'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
];
const LEVELS = ['beginner', 'intermediate', 'advanced'];

function PronunciationCheck({
  deckId,
  phrase,
  onResult,
}: {
  deckId: string;
  phrase: LanguagePhrase;
  onResult: (result: LanguagePronunciationResult) => void;
}) {
  const [text, setText] = useState(phrase.pronunciation?.spoken_text ?? '');
  const [result, setResult] = useState<LanguagePronunciationResult | null>(
    phrase.pronunciation ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCheck() {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const next = await checkLanguagePronunciation(deckId, phrase.id, text.trim());
      setResult(next);
      onResult(next);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="creator-form">
      <label className="field">
        <span className="field-label">Type what you would say</span>
        <input
          value={text}
          maxLength={500}
          placeholder={phrase.target}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="creator-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy || !text.trim()}
          onClick={() => void handleCheck()}
        >
          {busy ? 'Checking...' : 'Check pronunciation'}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="clean-result" aria-label="Pronunciation check result">
          <strong>Text match score: {result.score}/100</strong>
          <p className="field-hint">
            {result.matched ? 'Close match' : 'Needs practice'} - {result.label}
          </p>
          <p>{result.feedback}</p>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </div>
  );
}

function PronunciationAudioCheck({
  deckId,
  phrase,
  onResult,
}: {
  deckId: string;
  phrase: LanguagePhrase;
  onResult: (result: LanguagePronunciationAudioResult) => void;
}) {
  const [audio, setAudio] = useState<File | null>(null);
  const [result, setResult] = useState<LanguagePronunciationAudioResult | null>(
    phrase.pronunciation_audio ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCheck() {
    if (busy || !audio) return;
    setBusy(true);
    setError(null);
    try {
      const next = await checkLanguagePronunciationAudio(deckId, phrase.id, audio);
      setResult(next);
      onResult(next);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="creator-form">
      <span className="field-label">Check spoken pronunciation</span>
      <label className="field">
        <span className="field-label">Spoken pronunciation audio</span>
        <input
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm"
          onChange={(event) => {
            setAudio(event.target.files?.[0] ?? null);
            setError(null);
          }}
        />
        {audio && <span className="field-hint">{audio.name}</span>}
      </label>
      <div className="creator-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy || !audio}
          onClick={() => void handleCheck()}
        >
          {busy ? 'Transcribing...' : 'Check spoken pronunciation'}
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="clean-result" aria-label="Spoken pronunciation result">
          <strong>Spoken match score: {result.score}/100</strong>
          <p className="field-hint">
            Transcript: {result.transcript || '(no speech transcribed)'} - {result.label}
          </p>
          <p>{result.feedback}</p>
          <p className="creator-note">{result.note}</p>
        </div>
      )}
    </div>
  );
}

function LanguageRoleplay({ deck }: { deck: LanguageDeck }) {
  const [started, setStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<{ role: 'tutor' | 'you'; text: string }[]>([]);
  const [meta, setMeta] = useState<{ label: string; note: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStarted(false);
    setStarting(false);
    setInput('');
    setSending(false);
    setMessages([]);
    setMeta(null);
    setError(null);
  }, [deck.id]);

  async function handleStart() {
    if (starting) return;
    setStarting(true);
    setError(null);
    try {
      const next = await startLanguageRoleplay(deck.id);
      setStarted(true);
      setMessages([{ role: 'tutor', text: next.reply }]);
      setMeta({ label: next.label, note: next.note });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setStarting(false);
    }
  }

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const next = await sendLanguageRoleplayTurn(deck.id, text);
      setMessages((previous) => [
        ...previous,
        { role: 'you', text },
        { role: 'tutor', text: next.reply },
      ]);
      setMeta({ label: next.label, note: next.note });
      setInput('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="clean-result ad-cue" role="region" aria-label="Roleplay in this language">
      <strong>Roleplay in this language</strong>
      <p className="field-hint">
        Practice a short conversation in {deck.language_title}. Uses the configured LLM when
        available, otherwise a clearly labelled scripted local fallback.
      </p>
      {!started ? (
        <div className="creator-actions">
          <button
            type="button"
            className="primary-button"
            disabled={starting}
            onClick={() => void handleStart()}
          >
            {starting ? 'Starting roleplay...' : 'Start roleplay'}
          </button>
        </div>
      ) : (
        <>
          <div className="tt-log" aria-label="Roleplay transcript">
            {messages.map((message, index) => (
              <p key={`${message.role}-${index}`}>
                <strong>{message.role === 'tutor' ? 'Tutor' : 'You'}:</strong> {message.text}
              </p>
            ))}
          </div>
          <form className="creator-form" onSubmit={(event) => void handleSend(event)}>
            <label className="field">
              <span className="field-label">Your reply</span>
              <input
                value={input}
                maxLength={1000}
                placeholder="Type your reply in the language"
                onChange={(event) => setInput(event.target.value)}
              />
            </label>
            <div className="creator-actions">
              <button
                type="submit"
                className="secondary-button"
                disabled={sending || !input.trim()}
              >
                {sending ? 'Sending...' : 'Send reply'}
              </button>
            </div>
          </form>
        </>
      )}
      {meta && (
        <p className="creator-note">
          <span className="imagine-badge">{meta.label}</span> {meta.note}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function LanguageStudio() {
  const { voices, voiceId, setVoiceId } = useLocalVoices();
  const [decks, setDecks] = useState<LanguageDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('es');
  const [level, setLevel] = useState('beginner');
  const [creating, setCreating] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [audioBusy, setAudioBusy] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSource, setEditSource] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editingDeck, setEditingDeck] = useState(false);
  const [dTitle, setDTitle] = useState('');
  const [dLanguage, setDLanguage] = useState('es');
  const [dLevel, setDLevel] = useState('beginner');
  const [savingDeck, setSavingDeck] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswer, setQuizAnswer] = useState('');
  const [quizChecked, setQuizChecked] = useState(false);
  const [quizCorrect, setQuizCorrect] = useState<boolean | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizDone, setQuizDone] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importingCsv, setImportingCsv] = useState(false);
  const [phraseFilter, setPhraseFilter] = useState('');
  const [copiedPhrases, setCopiedPhrases] = useState(false);
  const [lesson, setLesson] = useState<LanguageLesson | null>(null);
  const [lessonBuilding, setLessonBuilding] = useState(false);
  const [song, setSong] = useState<LanguageSong | null>(null);
  const [songBuilding, setSongBuilding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    languageDecks()
      .then((data) => {
        if (cancelled) return;
        setDecks(data.decks);
        setSelectedId((current) => current ?? data.decks[0]?.id ?? null);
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
    () => decks.find((deck) => deck.id === selectedId) ?? null,
    [decks, selectedId],
  );
  const filteredPhrases = useMemo(() => {
    if (!selected) return [];
    const query = phraseFilter.trim().toLowerCase();
    if (!query) return selected.phrases;
    return selected.phrases.filter((phrase) =>
      [phrase.source, phrase.target, phrase.note].join(' ').toLowerCase().includes(query),
    );
  }, [selected, phraseFilter]);

  function replaceDeck(updated: LanguageDeck) {
    setDecks((previous) => previous.map((deck) => (deck.id === updated.id ? updated : deck)));
  }

  useEffect(() => {
    setQuizOpen(false);
    setQuizIndex(0);
    setQuizAnswer('');
    setQuizChecked(false);
    setQuizCorrect(null);
    setQuizScore(0);
    setQuizDone(false);
    setPhraseFilter('');
    setCopiedPhrases(false);
    setLesson(null);
    setSong(null);
  }, [selectedId]);

  async function handleBuildSong() {
    if (!selected || songBuilding) return;
    setSongBuilding(true);
    setError(null);
    try {
      const built = await buildLanguageSong(selected.id);
      setSong(built);
      replaceDeck({
        ...selected,
        songs: [built, ...((selected.songs ?? []).filter((item) => item.id !== built.id))],
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSongBuilding(false);
    }
  }

  async function handleBuildLesson() {
    if (!selected || lessonBuilding) return;
    setLessonBuilding(true);
    setError(null);
    try {
      const built = await buildLanguageLesson(selected.id);
      setLesson(built);
      replaceDeck({
        ...selected,
        lessons: [built, ...(selected.lessons ?? []).filter((item) => item.id !== built.id)],
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLessonBuilding(false);
    }
  }
  useEffect(() => {
    setCopiedPhrases(false);
  }, [selected?.phrases]);

  async function handleCopyPhrases() {
    if (!selected) return;
    const lines = [
      `${selected.title} - phrases`,
      `Language: ${selected.language_title || selected.language} | Level: ${selected.level}`,
      '',
    ];
    if (selected.phrases.length === 0) {
      lines.push('No phrases yet.');
    } else {
      selected.phrases.forEach((phrase) => {
        lines.push(
          `${phrase.order}. ${phrase.source} - ${phrase.target}${phrase.note ? ` (${phrase.note})` : ''}`,
        );
      });
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedPhrases(true);
    } catch {
      setError('Could not copy the phrases to the clipboard.');
    }
  }

  function startQuiz() {
    if (!selected || selected.phrases.length === 0) return;
    setQuizOpen(true);
    setQuizIndex(0);
    setQuizAnswer('');
    setQuizChecked(false);
    setQuizCorrect(null);
    setQuizScore(0);
    setQuizDone(false);
  }

  function handleCheckQuiz() {
    if (!selected || quizChecked) return;
    const phrase = selected.phrases[quizIndex];
    if (!phrase || !quizAnswer.trim()) return;
    const expected = phrase.target.trim().toLowerCase().normalize('NFC');
    const actual = quizAnswer.trim().toLowerCase().normalize('NFC');
    const correct = actual === expected;
    setQuizCorrect(correct);
    setQuizChecked(true);
    if (correct) setQuizScore((value) => value + 1);
  }

  function handleNextQuiz() {
    if (!selected) return;
    if (quizIndex + 1 >= selected.phrases.length) {
      setQuizDone(true);
      return;
    }
    setQuizIndex((value) => value + 1);
    setQuizAnswer('');
    setQuizChecked(false);
    setQuizCorrect(null);
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const deck = await createLanguageDeck({ title: title.trim(), language, level });
      setDecks((previous) => [deck, ...previous]);
      setSelectedId(deck.id);
      setTitle('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteDeck(deckId: string) {
    setError(null);
    try {
      await deleteLanguageDeck(deckId);
      const remaining = decks.filter((deck) => deck.id !== deckId);
      setDecks(remaining);
      if (selectedId === deckId) setSelectedId(remaining[0]?.id ?? null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  async function handleAddPhrase(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || adding || !source.trim() || !target.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const phrase = await addLanguagePhrase(selected.id, {
        source: source.trim(),
        target: target.trim(),
        note,
      });
      replaceDeck({ ...selected, phrases: [...selected.phrases, phrase] });
      setSource('');
      setTarget('');
      setNote('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  function handleCsvFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result ?? ''));
    reader.onerror = () => setError('Could not read that CSV file.');
    reader.readAsText(file);
  }

  async function handleImportCsv() {
    if (!selected || importingCsv) return;
    if (!csvText.trim()) {
      setError('Paste CSV rows or choose a CSV file to import');
      return;
    }
    setImportingCsv(true);
    setError(null);
    try {
      replaceDeck(await importLanguagePhrasesCsv(selected.id, csvText));
      setCsvText('');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setImportingCsv(false);
    }
  }

  async function handlePronounce(phraseId: string) {
    if (!selected || audioBusy) return;
    setAudioBusy(phraseId);
    setError(null);
    try {
      const phrase = await renderLanguagePhraseAudio(selected.id, phraseId, voiceId);
      replaceDeck({
        ...selected,
        phrases: selected.phrases.map((item) => (item.id === phraseId ? phrase : item)),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAudioBusy(null);
    }
  }

  function startEditDeck() {
    if (!selected) return;
    setEditingDeck(true);
    setDTitle(selected.title);
    setDLanguage(selected.language);
    setDLevel(selected.level);
  }

  async function handleSaveDeck() {
    if (!selected || savingDeck) return;
    if (!dTitle.trim()) return;
    setSavingDeck(true);
    setError(null);
    try {
      const updated = await updateLanguageDeck(selected.id, {
        title: dTitle.trim(),
        language: dLanguage,
        level: dLevel,
      });
      replaceDeck(updated);
      setEditingDeck(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingDeck(false);
    }
  }

  function startEditPhrase(phrase: LanguagePhrase) {
    setEditingId(phrase.id);
    setEditSource(phrase.source);
    setEditTarget(phrase.target);
    setEditNote(phrase.note);
  }

  async function handleSavePhrase(phraseId: string) {
    if (!selected || savingEdit) return;
    if (!editSource.trim() || !editTarget.trim()) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await updateLanguagePhrase(selected.id, phraseId, {
        source: editSource.trim(),
        target: editTarget.trim(),
        note: editNote,
      });
      replaceDeck({
        ...selected,
        phrases: selected.phrases.map((item) => (item.id === phraseId ? updated : item)),
      });
      setEditingId(null);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeletePhrase(phraseId: string) {
    if (!selected) return;
    setError(null);
    try {
      await deleteLanguagePhrase(selected.id, phraseId);
      replaceDeck({
        ...selected,
        phrases: selected.phrases
          .filter((phrase) => phrase.id !== phraseId)
          .map((phrase, index) => ({ ...phrase, order: index + 1 })),
      });
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <div className="studio-page mv-studio">
      <div className="studio-page-head">
        <div>
          <p className="eyebrow">Language Studio</p>
          <h1>Build a local phrasebook and flashcards</h1>
          <p className="studio-lede">
            Write your own phrases in two languages, review them as cards and export a
            self-contained HTML phrasebook with click-to-reveal flashcards. No automatic
            translation or cloud calls.
          </p>
        </div>
        <Link className="text-button" to="/studios">
          All studios
        </Link>
      </div>

      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      {loading && <p className="field-hint">Opening Language Studio…</p>}

      <div className="creator-grid mv-grid">
        <section className="creator-card" aria-label="New phrasebook deck">
          <p className="eyebrow">Step 1</p>
          <h2>Create a deck</h2>
          <form className="creator-form" onSubmit={(event) => void handleCreate(event)}>
            <label className="field">
              <span className="field-label">Deck title</span>
              <input
                value={title}
                maxLength={120}
                placeholder="e.g. Travel Spanish"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="mv-scene-row">
              <label className="field">
                <span className="field-label">Language</span>
                <select value={language} onChange={(event) => setLanguage(event.target.value)}>
                  {LANGUAGES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Level</span>
                <select value={level} onChange={(event) => setLevel(event.target.value)}>
                  {LEVELS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="creator-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={creating || !title.trim()}
              >
                {creating ? 'Creating locally…' : 'Create deck'}
              </button>
            </div>
          </form>
          <p className="eyebrow mv-list-label">Decks</p>
          {decks.length === 0 && !loading ? (
            <p className="field-hint">No decks yet.</p>
          ) : (
            <ul className="mv-project-list">
              {decks.map((deck) => (
                <li key={deck.id}>
                  <button
                    type="button"
                    className={`mv-project-item ${deck.id === selectedId ? 'is-active' : ''}`.trim()}
                    onClick={() => {
                      setSelectedId(deck.id);
                      setRevealed({});
                    }}
                  >
                    <strong>{deck.title}</strong>
                    <span>
                      {deck.language_title} · {deck.level} · {deck.phrases.length} phrase(s)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <button
              type="button"
              className="text-button"
              onClick={() => void handleDeleteDeck(selected.id)}
            >
              Delete this deck
            </button>
          )}
        </section>

        <section className="creator-card" aria-label="Add phrase">
          <p className="eyebrow">Step 2</p>
          <h2>Add a phrase pair</h2>
          {selected ? (
            <form className="creator-form" onSubmit={(event) => void handleAddPhrase(event)}>
              <label className="field">
                <span className="field-label">In your language</span>
                <input
                  value={source}
                  maxLength={300}
                  placeholder="e.g. Good morning"
                  onChange={(event) => setSource(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Translation</span>
                <input
                  value={target}
                  maxLength={300}
                  placeholder="e.g. Buenos días"
                  onChange={(event) => setTarget(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Note (optional)</span>
                <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
              </label>
              <div className="creator-actions">
                <button
                  type="submit"
                  className="secondary-button"
                  disabled={adding || !source.trim() || !target.trim()}
                >
                  {adding ? 'Adding…' : 'Add phrase'}
                </button>
              </div>
            </form>
          ) : (
            <p className="field-hint">Create or pick a deck first.</p>
          )}
          {selected && (
            <div className="creator-form">
              <h3>Import CSV</h3>
              <label className="field">
                <span className="field-label">Choose CSV file (optional)</span>
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={(event) => handleCsvFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <label className="field">
                <span className="field-label">CSV phrases</span>
                <textarea
                  rows={4}
                  value={csvText}
                  placeholder={'source,target,note\nGood morning,Buenos dias,greeting'}
                  onChange={(event) => setCsvText(event.target.value)}
                />
              </label>
              <p className="field-hint">
                Header row is optional; each row adds one phrase to the deck and existing phrases
                stay.
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={importingCsv || !csvText.trim()}
                  onClick={() => void handleImportCsv()}
                >
                  {importingCsv ? 'Importing...' : 'Import CSV phrases'}
                </button>
              </div>
            </div>
          )}
          {selected && <p className="creator-note">{selected.note}</p>}
        </section>
      </div>

      {selected && (
        <section className="mv-board" aria-label="Phrasebook">
          <div className="mv-board-head">
            <div>
              <p className="eyebrow">Step 3 · Study</p>
              <h2>{selected.title}</h2>
              <p className="field-hint">
                {selected.language_title} · {selected.level} · {selected.phrases.length} phrase(s)
                · {selected.label}
              </p>
            </div>
            <div className="mv-board-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={lessonBuilding || selected.phrases.length === 0}
                onClick={() => void handleBuildLesson()}
              >
                {lessonBuilding ? 'Building mini-lesson...' : 'Build a mini-lesson'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={songBuilding || selected.phrases.length === 0}
                onClick={() => void handleBuildSong()}
              >
                {songBuilding ? 'Making practice song...' : 'Make a practice song'}
              </button>
              <button
                type="button"
                className="secondary-button"
                disabled={editingDeck}
                onClick={startEditDeck}
              >
                Edit deck
              </button>
              <a
                className="primary-button"
                href={selected.export_url}
                download={`${selected.id}-phrasebook.html`}
              >
                Download phrasebook HTML
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=pdf')}
                download={`${selected.id}-phrasebook.pdf`}
              >
                Download phrasebook PDF
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=csv')}
                download={`${selected.id}-phrasebook.csv`}
              >
                Download phrasebook CSV
              </a>
              <a
                className="secondary-button"
                href={selected.export_url.replace('format=html', 'format=json')}
                download={`${selected.id}-phrasebook.json`}
              >
                Download phrasebook JSON
              </a>
              <button
                type="button"
                className="secondary-button"
                onClick={() => void handleCopyPhrases()}
              >
                {copiedPhrases ? 'Phrases copied' : 'Copy phrases'}
              </button>
              <a className="secondary-button" href={selected.page_url} target="_blank" rel="noreferrer">
                Open flashcards
              </a>
            </div>
          </div>
          {song && (
            <div className="clean-result" role="region" aria-label="Practice song">
              <div className="mv-scene-head">
                <strong>{song.title}</strong>
                <span className="imagine-badge">{song.label}</span>
              </div>
              <p className="creator-note">Lyrics: {song.lyrics}</p>
              {song.audio_url && <audio controls src={song.audio_url} aria-label="Practice song audio" />}
              <p className="creator-note">{song.note}</p>
            </div>
          )}
          {lesson && (
            <div className="clean-result" role="region" aria-label="Mini-lesson">
              <div className="mv-scene-head">
                <strong>{lesson.title}</strong>
                <span className="imagine-badge">{lesson.label}</span>
              </div>
              <ol className="tt-log">
                {lesson.steps.map((step) => (
                  <li key={step.order}>
                    <strong>
                      {step.order}. {step.title}:
                    </strong>{' '}
                    {step.kind === 'quiz' ? step.question : step.prompt}
                    {step.kind === 'quiz' && step.options && (
                      <span> Options: {step.options.join(' / ')}</span>
                    )}
                  </li>
                ))}
              </ol>
              {lesson.audio_ready && lesson.audio_url && (
                <audio controls src={lesson.audio_url} aria-label="Mini-lesson audio" />
              )}
              <p className="creator-note">
                {lesson.note} {lesson.audio_note}
              </p>
            </div>
          )}
          {editingDeck && (
            <div className="creator-form">
              <label className="field">
                <span className="field-label">Deck title</span>
                <input
                  value={dTitle}
                  maxLength={120}
                  onChange={(event) => setDTitle(event.target.value)}
                />
              </label>
              <div className="mv-scene-row">
                <label className="field">
                  <span className="field-label">Language</span>
                  <select
                    value={dLanguage}
                    onChange={(event) => setDLanguage(event.target.value)}
                  >
                    {LANGUAGES.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span className="field-label">Level</span>
                  <select value={dLevel} onChange={(event) => setDLevel(event.target.value)}>
                    {LEVELS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="field-hint">
                Changing the language removes existing local pronunciation audio; generate it
                again after saving.
              </p>
              <div className="creator-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={savingDeck || !dTitle.trim()}
                  onClick={() => void handleSaveDeck()}
                >
                  {savingDeck ? 'Saving...' : 'Save deck'}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={savingDeck}
                  onClick={() => setEditingDeck(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <label className="field" style={{ maxWidth: 320 }}>
            <span className="field-label">Pronunciation voice (local TTS)</span>
            <select value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
              {voices.length === 0 ? (
                <option value="default">Default voice</option>
              ) : (
                voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.name}
                  </option>
                ))
              )}
            </select>
          </label>
          {selected.phrases.length > 0 && (
            <label className="field" style={{ maxWidth: 320 }}>
              <span className="field-label">Filter phrases</span>
              <input
                type="search"
                value={phraseFilter}
                placeholder="Source, translation or note"
                onChange={(event) => setPhraseFilter(event.target.value)}
              />
            </label>
          )}
          {selected.phrases.length === 0 ? (
            <p className="field-hint">No phrases yet. Add the first pair above.</p>
          ) : filteredPhrases.length === 0 ? (
            <p className="field-hint">No phrases match this filter.</p>
          ) : (
            <div className="mv-scene-grid">
              {filteredPhrases.map((phrase) => {
                const show = Boolean(revealed[phrase.id]);
                if (editingId === phrase.id) {
                  return (
                    <article key={phrase.id} className="clean-result ad-cue">
                      <label className="field">
                        <span className="field-label">Edit source phrase</span>
                        <input
                          value={editSource}
                          maxLength={300}
                          onChange={(event) => setEditSource(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Edit target phrase</span>
                        <input
                          value={editTarget}
                          maxLength={300}
                          onChange={(event) => setEditTarget(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Edit note</span>
                        <input
                          value={editNote}
                          maxLength={300}
                          onChange={(event) => setEditNote(event.target.value)}
                        />
                      </label>
                      <p className="field-hint">
                        Changing the translation removes its old local pronunciation audio; generate
                        it again after saving.
                      </p>
                      <div className="creator-actions">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={savingEdit || !editSource.trim() || !editTarget.trim()}
                          onClick={() => void handleSavePhrase(phrase.id)}
                        >
                          {savingEdit ? 'Saving...' : 'Save phrase'}
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={savingEdit}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </article>
                  );
                }
                return (
                  <article key={phrase.id} className="clean-result ad-cue">
                    <strong>{phrase.source}</strong>
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() =>
                        setRevealed((previous) => ({
                          ...previous,
                          [phrase.id]: !previous[phrase.id],
                        }))
                      }
                    >
                      {show ? phrase.target : 'Reveal translation'}
                    </button>
                    {show && phrase.note && <p className="field-hint">{phrase.note}</p>}
                    <div className="creator-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={audioBusy !== null}
                        onClick={() => void handlePronounce(phrase.id)}
                      >
                        {audioBusy === phrase.id
                          ? 'Synthesizing…'
                          : phrase.narration_ready
                            ? 'Regenerate pronunciation'
                            : 'Hear pronunciation'}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => startEditPhrase(phrase)}
                      >
                        Edit phrase
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void handleDeletePhrase(phrase.id)}
                      >
                        Remove
                      </button>
                    </div>
                    {phrase.narration_ready && phrase.narration_url && (
                      <div className="clean-result">
                        <span className="field-label">
                          {phrase.narration_label ?? 'Synthetic speech'} (local TTS)
                        </span>
                        <audio
                          controls
                          src={phrase.narration_url}
                          aria-label={`Pronunciation: ${phrase.target}`}
                        />
                        <p className="field-hint">{phrase.narration_note}</p>
                        <a
                          className="text-button"
                          href={phrase.narration_url}
                          download={`${selected.id}-${phrase.id}-pronunciation.wav`}
                        >
                          Download pronunciation WAV
                        </a>
                      </div>
                    )}
                    <PronunciationCheck
                      key={`${phrase.id}-${phrase.target}`}
                      deckId={selected.id}
                      phrase={phrase}
                      onResult={(result) =>
                        replaceDeck({
                          ...selected,
                          phrases: selected.phrases.map((item) =>
                            item.id === phrase.id ? { ...item, pronunciation: result } : item,
                          ),
                        })
                      }
                    />
                    <PronunciationAudioCheck
                      key={`${phrase.id}-${phrase.target}-audio`}
                      deckId={selected.id}
                      phrase={phrase}
                      onResult={(result) =>
                        replaceDeck({
                          ...selected,
                          phrases: selected.phrases.map((item) =>
                            item.id === phrase.id
                              ? { ...item, pronunciation_audio: result }
                              : item,
                          ),
                        })
                      }
                    />
                  </article>
                );
              })}
            </div>
          )}
          {selected.phrases.length > 0 && (
            <div className="clean-result ad-cue" role="region" aria-label="Phrase quiz">
              {!quizOpen || quizDone ? (
                <>
                  <strong>Practice quiz</strong>
                  {quizDone ? (
                    <p className="field-hint">
                      You scored {quizScore} of {selected.phrases.length}.
                    </p>
                  ) : (
                    <p className="field-hint">
                      Type the translation for each phrase. Answers are checked locally and
                      case-insensitively.
                    </p>
                  )}
                  <div className="creator-actions">
                    <button type="button" className="primary-button" onClick={startQuiz}>
                      {quizDone ? 'Restart quiz' : 'Start quiz'}
                    </button>
                  </div>
                </>
              ) : (
                (() => {
                  const quizPhrase = selected.phrases[quizIndex];
                  if (!quizPhrase) return null;
                  return (
                    <>
                      <p className="field-hint">
                        Question {quizIndex + 1} of {selected.phrases.length} · Score {quizScore}
                      </p>
                      <strong>{quizPhrase.source}</strong>
                      <label className="field">
                        <span className="field-label">Your answer</span>
                        <input
                          value={quizAnswer}
                          maxLength={300}
                          placeholder="Type the translation"
                          onChange={(event) => setQuizAnswer(event.target.value)}
                        />
                      </label>
                      {quizChecked && (
                        <p
                          className={quizCorrect ? 'settings-saved' : 'form-error'}
                          role="status"
                        >
                          {quizCorrect
                            ? 'Correct!'
                            : `Not quite. Answer: ${quizPhrase.target}`}
                        </p>
                      )}
                      <div className="creator-actions">
                        {!quizChecked ? (
                          <button
                            type="button"
                            className="primary-button"
                            disabled={!quizAnswer.trim()}
                            onClick={handleCheckQuiz}
                          >
                            Check answer
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primary-button"
                            onClick={handleNextQuiz}
                          >
                            {quizIndex + 1 >= selected.phrases.length
                              ? 'Finish quiz'
                              : 'Next question'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setQuizOpen(false)}
                        >
                          Close quiz
                        </button>
                      </div>
                    </>
                  );
                })()
              )}
            </div>
          )}
          <LanguageRoleplay deck={selected} />
        </section>
      )}
    </div>
  );
}
