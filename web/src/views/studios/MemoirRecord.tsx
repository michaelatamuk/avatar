import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { createMemoirSession } from '../../api/studios';
import { startAudioRecording, startLevelMeter, type ActiveRecorder } from './recorder';
import { formatDuration } from './utils';

type Step = 'consent' | 'capture' | 'review';
type CaptureMode = 'record' | 'type';
type RecordState = 'idle' | 'recording' | 'paused' | 'finishing';

const DEFAULT_PROMPT = 'What is a memory you want to keep?';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function MemoirRecord() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const statePrompt =
    typeof (location.state as { prompt?: unknown } | null)?.prompt === 'string'
      ? ((location.state as { prompt?: string }).prompt ?? '')
      : '';
  const modeParam = searchParams.get('mode');
  const initialPrompt = statePrompt.trim() || DEFAULT_PROMPT;

  const [step, setStep] = useState<Step>(modeParam === 'type' ? 'capture' : 'consent');
  const [captureMode, setCaptureMode] = useState<CaptureMode>(
    modeParam === 'type' ? 'type' : 'record',
  );
  const [consent, setConsent] = useState(false);
  const [recordState, setRecordState] = useState<RecordState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [audioFilename, setAudioFilename] = useState('recording.webm');
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [transcriptSource, setTranscriptSource] = useState<'' | 'typed' | 'transcribed'>('');

  const [prompt, setPrompt] = useState(initialPrompt);
  const [title, setTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [typedOnly, setTypedOnly] = useState(modeParam === 'type');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoCaptions, setPhotoCaptions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const recorderRef = useRef<ActiveRecorder | null>(null);
  const meterStopRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<number | null>(null);

  function stopTimer() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function stopMeter() {
    meterStopRef.current?.();
    meterStopRef.current = null;
    setLevel(0);
  }

  useEffect(() => {
    return () => {
      stopTimer();
      stopMeter();
      recorderRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!audioBlob) {
      setPreviewUrl(null);
      return;
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(audioBlob);
    setPreviewUrl(url);
    return () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    };
  }, [audioBlob]);

  async function beginRecording() {
    setRecordError(null);
    try {
      const recorder = await startAudioRecording();
      recorderRef.current = recorder;
      setRecordState('recording');
      setElapsed(0);
      setAudioBlob(null);
      setTypedOnly(false);
      meterStopRef.current = startLevelMeter(recorder.stream, setLevel);
      stopTimer();
      timerRef.current = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    } catch (caught) {
      setRecordError(errorMessage(caught));
      setRecordState('idle');
    }
  }

  function pauseRecording() {
    recorderRef.current?.pause();
    setRecordState('paused');
  }

  function resumeRecording() {
    recorderRef.current?.resume();
    setRecordState('recording');
  }

  async function stopAndKeep() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    setRecordState('finishing');
    stopTimer();
    stopMeter();
    try {
      const blob = await recorder.stop();
      recorderRef.current = null;
      if (blob.size === 0) {
        setRecordError('That recording was empty. Try again, or type instead.');
        setRecordState('idle');
        return;
      }
      const filename = blob.type.includes('wav') ? 'recording.wav' : 'recording.webm';
      setAudioBlob(blob);
      setAudioFilename(filename);
      setRecordState('idle');
      setStep('review');
      void transcribeAudio(blob, filename);
    } catch (caught) {
      recorderRef.current = null;
      setRecordError(errorMessage(caught));
      setRecordState('idle');
    }
  }

  async function transcribeAudio(blob: Blob, filename: string) {
    setTranscribing(true);
    setTranscribeError(null);
    try {
      const result = await api.transcribe(blob, filename);
      if (result.text?.trim()) {
        setTranscript(result.text.trim());
        setTranscriptSource('transcribed');
      }
    } catch {
      setTranscribeError(
        'Automatic transcription is not available right now. Type what you said in the transcript box below.',
      );
    } finally {
      setTranscribing(false);
    }
  }

  function cancelRecording() {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    stopTimer();
    stopMeter();
    setRecordState('idle');
  }

  function chooseTypeInstead() {
    if (recorderRef.current) cancelRecording();
    setTypedOnly(true);
    setCaptureMode('type');
    setStep('capture');
  }

  function selectPhotos(files: FileList | null) {
    const selected = files ? Array.from(files).slice(0, 6) : [];
    setPhotoFiles(selected);
    setPhotoCaptions(selected.map((_, index) => photoCaptions[index] ?? ''));
  }

  async function saveChapter(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!prompt.trim()) {
      setSaveError('Add the prompt this memory answers.');
      return;
    }
    if (!audioBlob && !transcript.trim()) {
      setSaveError('Record a memory or type a few words before saving.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const chapter = await createMemoirSession({
        prompt: prompt.trim(),
        title: title.trim() || prompt.trim().slice(0, 80),
        transcript: transcript.trim(),
        transcript_source: transcriptSource || (typedOnly ? 'typed' : audioBlob ? 'transcribed' : 'typed'),
        audio: audioBlob,
        audioFilename,
        photos: photoFiles,
        photoCaptions,
      });
      navigate(`/studios/memoir/${chapter.id}`);
    } catch (caught) {
      setSaveError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="memoir-record">
      <div className="studios-breadcrumb">
        <Link to="/studios/memoir">← Your memoir book</Link>
      </div>
      <header className="studios-view-head">
        <p className="eyebrow">Memoir Studio · new chapter</p>
        <h1>Tell one memory</h1>
        <p className="studios-shelf-sub">{prompt || DEFAULT_PROMPT}</p>
      </header>

      {step === 'consent' && (
        <section className="memoir-consent-card" aria-label="Consent before recording">
          <h2>Before your first recording</h2>
          <p>
            Your voice is recorded in this browser and saved into your Memoir book. A real recording
            is the family default; synthetic playback stays off. You can delete a chapter at any
            time, and nothing is shared unless you create a family link.
          </p>
          <ul className="memoir-consent-list">
            <li>The microphone is requested only after you press the record button.</li>
            <li>Typing works just as well as speaking.</li>
            <li>Photos you add stay with this chapter.</li>
          </ul>
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>I understand how my recording is saved and I want to record this memory.</span>
          </label>
          <div className="persona-action-row">
            <button
              type="button"
              className="primary-button"
              disabled={!consent}
              onClick={() => setStep('capture')}
            >
              Continue to record
            </button>
            <button type="button" className="text-button" onClick={chooseTypeInstead}>
              Type instead
            </button>
          </div>
        </section>
      )}

      {step === 'capture' && (
        <section className="memoir-capture-card" aria-label="Record or type">
          <div className="memoir-mode-toggle" role="tablist" aria-label="How to tell this memory">
            <button
              type="button"
              role="tab"
              aria-selected={captureMode === 'record'}
              className={`memoir-mode-tab ${captureMode === 'record' ? 'is-active' : ''}`.trim()}
              onClick={() => setCaptureMode('record')}
            >
              Record voice
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={captureMode === 'type'}
              className={`memoir-mode-tab ${captureMode === 'type' ? 'is-active' : ''}`.trim()}
              onClick={chooseTypeInstead}
            >
              Type instead
            </button>
          </div>

          {captureMode === 'record' ? (
            <div className="memoir-record-panel">
              {recordError && (
                <p className="form-error" role="alert">
                  {recordError}
                </p>
              )}
              {typedOnly ? (
                <p className="field-hint">
                  You chose to type this memory.{' '}
                  <button type="button" className="text-button" onClick={() => setTypedOnly(false)}>
                    Switch to recording
                  </button>
                </p>
              ) : null}
              <div className="memoir-record-stage">
                <button
                  type="button"
                  className={`memoir-record-big ${recordState === 'recording' ? 'is-recording' : ''}`.trim()}
                  onClick={() => {
                    if (recordState === 'idle') void beginRecording();
                    else if (recordState === 'recording') pauseRecording();
                    else if (recordState === 'paused') resumeRecording();
                  }}
                  disabled={recordState === 'finishing'}
                  aria-label={
                    recordState === 'recording'
                      ? 'Pause recording'
                      : recordState === 'paused'
                        ? 'Resume recording'
                        : 'Start recording'
                  }
                >
                  {recordState === 'recording'
                    ? 'Pause'
                    : recordState === 'paused'
                      ? 'Resume'
                      : 'Record'}
                </button>
                <div
                  className="memoir-level-meter"
                  role="meter"
                  aria-label="Microphone level"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(level * 100)}
                >
                  <span style={{ width: `${Math.max(4, Math.round(level * 100))}%` }} />
                </div>
                <p className="memoir-record-timer" role="timer">
                  {formatDuration(elapsed)}
                </p>
              </div>
              <div className="persona-action-row">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void stopAndKeep()}
                  disabled={recordState !== 'recording' && recordState !== 'paused'}
                >
                  Stop &amp; keep
                </button>
                <button type="button" className="text-button" onClick={chooseTypeInstead}>
                  Type instead
                </button>
              </div>
            </div>
          ) : (
            <div className="memoir-type-panel">
              <label className="field">
                <span className="field-label">Your memory</span>
                <textarea
                  rows={7}
                  value={transcript}
                  maxLength={4000}
                  onChange={(event) => {
                    setTranscript(event.target.value);
                    setTranscriptSource('typed');
                    setTypedOnly(true);
                  }}
                  placeholder="Type as much or as little as you like."
                />
              </label>
              <div className="persona-action-row">
                <button
                  type="button"
                  className="primary-button"
                  disabled={!transcript.trim()}
                  onClick={() => {
                    setAudioBlob(null);
                    setTranscriptSource('typed');
                    setTypedOnly(true);
                    setStep('review');
                  }}
                >
                  Continue to review
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {step === 'review' && (
        <form className="memoir-review-card" onSubmit={(event) => void saveChapter(event)}>
          <h2>Review and save</h2>
          {audioBlob && (
            <div className="memoir-audio-preview">
              <p className="field-label">Real recording (original voice)</p>
              {previewUrl && <audio controls src={previewUrl} aria-label="Your recording" />}
              {transcribing && <p className="field-hint">Transcribing your recording…</p>}
              {transcribeError && (
                <p className="field-hint" role="status">
                  {transcribeError}
                </p>
              )}
              {!transcribing && !transcribeError && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void transcribeAudio(audioBlob, audioFilename)}
                >
                  Transcribe again
                </button>
              )}
            </div>
          )}
          <label className="field">
            <span className="field-label">Chapter title</span>
            <input
              type="text"
              value={title}
              maxLength={160}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. The bakery on Main Street"
            />
          </label>
          <label className="field">
            <span className="field-label">Prompt</span>
            <input
              type="text"
              value={prompt}
              maxLength={300}
              onChange={(event) => setPrompt(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Transcript</span>
            <textarea
              rows={6}
              value={transcript}
              maxLength={4000}
              onChange={(event) => {
                setTranscript(event.target.value);
                if (!transcriptSource) setTranscriptSource('typed');
              }}
              placeholder="Your words appear here after transcription, or type them."
            />
          </label>
          <label className="field">
            <span className="field-label">Add photos (optional)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => selectPhotos(event.target.files)}
            />
          </label>
          {photoFiles.map((file, index) => (
            <label className="field" key={`${file.name}-${index}`}>
              <span className="field-label">Caption for {file.name}</span>
              <input
                type="text"
                value={photoCaptions[index] ?? ''}
                maxLength={120}
                onChange={(event) =>
                  setPhotoCaptions((previous) => {
                    const next = [...previous];
                    next[index] = event.target.value;
                    return next;
                  })
                }
              />
            </label>
          ))}
          {saveError && (
            <p className="form-error" role="alert">
              {saveError}
            </p>
          )}
          <div className="persona-action-row">
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? 'Saving…' : 'Save chapter'}
            </button>
            <button type="button" className="text-button" onClick={() => setStep('capture')}>
              Back
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
