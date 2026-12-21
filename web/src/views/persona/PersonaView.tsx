import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { createPersonaFigurine } from '../../api/persona';
import type { SculptModel } from '../../api/sculpt';
import { VoiceRecorder } from '../../components/VoiceRecorder';
import { downloadBlob } from '../../download';
import { preparePhoto } from '../../media';
import {
  JOB_IDS,
  JOB_LABELS,
  personaDisplayName,
  personaEnabledJobs,
  personaRoleLabel,
  storePersonaJobs,
  type JobId,
} from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import type { CoachSession, KnowledgeDocument, PresenterScript, RenderJob } from '../../types';
import { Icon } from '../../ui/Icon';
import { Avatar, Button, Tabs } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { Avatar3DPanel } from '../tools/Avatar3DPanel';
import { VoiceDesignPanel } from '../tools/VoiceDesignPanel';
import { MemoryDrawer } from './MemoryDrawer';
import { MemoryPanel } from './MemoryPanel';

type TabId = 'overview' | 'look' | 'memory' | 'knowledge' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'look', label: 'Look & voice' },
  { id: 'memory', label: 'Memory' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'settings', label: 'Settings' },
];

const JOB_DESCRIPTIONS: Record<JobId, string> = {
  practice: 'Rehearse conversations and get specific feedback',
  present: 'Draft scripts and render talking-head clips',
  ask: 'Answer questions from your uploaded documents',
  talk: 'Everyday conversation with memory',
  tools: 'Use notes and reminders - every action needs your approval',
};

function mimeExtension(type: string): string {
  if (type.includes('mp4')) return 'm4a';
  if (type.includes('ogg')) return 'ogg';
  return 'webm';
}

function OverviewTab({
  personaId,
  personaName,
  roleLabel,
}: {
  personaId: string;
  personaName: string;
  roleLabel: string;
}) {
  const [sessions, setSessions] = useState<CoachSession[]>([]);
  const [scripts, setScripts] = useState<PresenterScript[]>([]);
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.coachSessions(personaId).catch(() => []),
      api.presenterScripts(personaId).catch(() => []),
      api.presenterJobs(personaId).catch(() => []),
    ]).then(([sessionItems, scriptItems, jobItems]) => {
      if (cancelled) return;
      setSessions(sessionItems);
      setScripts(scriptItems);
      setJobs(jobItems);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [personaId]);

  const latestSession = sessions[0] ?? null;
  const latestFeedback = sessions.find((session) => session.scorecard) ?? null;
  return (
    <div className="persona-tab-body">
      <section className="persona-overview-card persona-purpose-card">
        <div className="persona-purpose-copy">
          <p className="eyebrow">What this persona is for</p>
          <h3>{personaName} · {roleLabel}</h3>
          <p>Use the job cards below to start; {personaName} keeps the same face, voice and memory across jobs.</p>
        </div>
        <div className="persona-job-links" aria-label="Jobs for this persona">
          <Link className="persona-job-link job-practice" to="/practice">
            <span className="persona-job-link-icon" aria-hidden="true"><Icon name="masks" size={20} /></span>
            <span><strong>Practice</strong><small>Rehearse &amp; get feedback</small></span>
          </Link>
          <Link className="persona-job-link job-present" to="/present">
            <span className="persona-job-link-icon" aria-hidden="true"><Icon name="play" size={20} /></span>
            <span><strong>Present</strong><small>Make a talking-head clip</small></span>
          </Link>
          <Link className="persona-job-link job-ask" to="/ask">
            <span className="persona-job-link-icon" aria-hidden="true"><Icon name="book" size={20} /></span>
            <span><strong>Ask</strong><small>Answer from your files</small></span>
          </Link>
          <Link className="persona-job-link job-talk" to="/chat">
            <span className="persona-job-link-icon" aria-hidden="true"><Icon name="sparkles" size={20} /></span>
            <span><strong>Talk</strong><small>Just hang out</small></span>
          </Link>
        </div>
      </section>
      {loading ? (
        <p className="field-hint">Loading overview…</p>
      ) : (
        <div className="persona-overview-grid">
          <section className="persona-overview-card overview-next">
            <span className="overview-glyph" aria-hidden="true"><Icon name="masks" size={20} /></span>
            <h3>Next session</h3>
            {latestSession ? (
              <>
                <p><strong>{latestSession.scenario.title}</strong></p>
                <p className="field-hint">
                  {latestSession.scorecard ? `Overall ${latestSession.scorecard.overall}/5` : 'In progress'}
                </p>
                <Link className="text-button" to={`/practice/s/${latestSession.conversation_id}`}>
                  Open practice
                </Link>
              </>
            ) : (
              <p className="field-hint">No practice sessions yet.</p>
            )}
          </section>
          <section className="persona-overview-card overview-feedback">
            <span className="overview-glyph" aria-hidden="true"><Icon name="sparkles" size={20} /></span>
            <h3>Recent feedback</h3>
            {latestFeedback?.scorecard ? (
              <>
                <blockquote>“{latestFeedback.scorecard.scores.find((item) => item.evidence)?.evidence || latestFeedback.scorecard.strengths[0] || 'Keep practising.'}”</blockquote>
                <p className="field-hint">Overall {latestFeedback.scorecard.overall}/5</p>
              </>
            ) : (
              <p className="field-hint">Feedback will appear after a practice session.</p>
            )}
          </section>
          <section className="persona-overview-card overview-reel">
            <span className="overview-glyph" aria-hidden="true"><Icon name="play" size={20} /></span>
            <h3>Clips &amp; scripts</h3>
            <p className="field-hint">
              {jobs.length} render{jobs.length === 1 ? '' : 's'} · {scripts.length} saved script
              {scripts.length === 1 ? '' : 's'}
            </p>
            {scripts[0] && <p>{scripts[0].title}</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function LookVoiceTab({ personaId }: { personaId: string }) {
  const navigate = useNavigate();
  const {
    personas,
    updatePersona,
    uploadPersonaPhoto,
    deletePersonaPhoto,
    uploadPersonaVoice,
    deletePersonaVoice,
  } = usePersonas();
  const persona = personas.find((item) => item.id === personaId);
  const { voices, defaultVoiceId } = useVoice();
  const { voiceReady: capabilityVoiceReady } = useCapabilities();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [remakeBusy, setRemakeBusy] = useState(false);
  const [readyClips, setReadyClips] = useState<RenderJob[]>([]);
  const [selectedClipId, setSelectedClipId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [voiceFile, setVoiceFile] = useState<{ blob: Blob; filename: string } | null>(null);
  const [voicePreview, setVoicePreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [figurine, setFigurine] = useState<SculptModel | null>(null);
  const [figurineBusy, setFigurineBusy] = useState<'turntable' | 'model' | null>(null);
  const [figurineError, setFigurineError] = useState<string | null>(null);
  const [showAvatar3d, setShowAvatar3d] = useState(false);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .presenterJobs(personaId)
      .then((jobs) => {
        if (cancelled) return;
        const ready = jobs.filter((job) => job.status === 'ready');
        setReadyClips(ready);
        setSelectedClipId((current) =>
          current && ready.some((job) => job.id === current) ? current : ready[0]?.id ?? '',
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [personaId]);

  if (!persona) return null;

  const selectedClip =
    readyClips.find((job) => job.id === selectedClipId) ?? readyClips[0] ?? null;

  async function remakeSelectedClip() {
    if (!selectedClip || remakeBusy) return;
    setRemakeBusy(true);
    setError(null);
    try {
      const created = await api.createPresenterJob({
        persona_id: selectedClip.persona_id,
        title: selectedClip.title,
        script: selectedClip.script,
        language: selectedClip.language || 'en',
        voice_id: 'default',
        style: selectedClip.style || 'neutral',
        aspect: selectedClip.aspect || 'original',
        captions: selectedClip.captions || 'none',
      });
      navigate(`/present/${encodeURIComponent(created.id)}?quick=1`);
    } catch (remakeError) {
      setError(
        remakeError instanceof Error ? remakeError.message : 'Could not remake the clip right now.',
      );
      setRemakeBusy(false);
    }
  }

  async function onPhotoSelected(file: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    setError(null);
    try {
      const prepared = await preparePhoto(file, true);
      await uploadPersonaPhoto(personaId, prepared.blob, prepared.filename);
    } catch (photoError) {
      setError(photoError instanceof Error ? photoError.message : 'Could not upload the photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  async function previewVoice() {
    setPreviewing(true);
    setError(null);
    const current = persona;
    if (!current) return;
    try {
      const voiceId = current.voice_id || defaultVoiceId;
      const blob = await api.synthesize(
        `Hello, I'm ${current.name}. This is how I sound.`,
        current.language && current.language !== 'auto' ? current.language : 'en',
        current.id,
        voiceId,
      );
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewUrl(url);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : 'Voice preview is unavailable.');
    } finally {
      setPreviewing(false);
    }
  }

  async function makeFigurine(mode: 'turntable' | 'model') {
    if (figurineBusy) return;
    setFigurineBusy(mode);
    setFigurineError(null);
    try {
      const record = await createPersonaFigurine(personaId, mode);
      setFigurine(record);
    } catch (figError) {
      setFigurineError(
        figError instanceof Error ? figError.message : 'Could not make a persona figurine right now.',
      );
    } finally {
      setFigurineBusy(null);
    }
  }

  async function submitCustomVoice() {
    if (!voiceFile || !consent) return;
    setVoiceBusy(true);
    setError(null);
    try {
      await uploadPersonaVoice(personaId, voiceFile.blob, consent, voiceFile.filename);
      setVoiceFile(null);
      setVoicePreview(null);
      setConsent(false);
    } catch (voiceError) {
      setError(voiceError instanceof Error ? voiceError.message : 'Could not save the voice sample.');
    } finally {
      setVoiceBusy(false);
    }
  }

  return (
    <div className="persona-tab-body">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="persona-overview-card persona-photo-card">
        <h3>Portrait</h3>
        <div className="persona-photo-row">
          <div className="persona-photo-showcase">
            <span className="persona-photo-halo" aria-hidden="true" />
            <Avatar
              name={persona.name}
              src={persona.photo_url}
              size={132}
              mode={persona.mode}
              className="persona-photo-avatar"
            />
          </div>
          <div className="persona-photo-copy">
            <p className="field-hint">A photo puts {persona.name} on camera. You can swap or remove it anytime.</p>
            <div className="persona-action-row">
              <label className="ui-button ui-button-secondary ui-button-sm">
                {photoBusy ? 'Uploading…' : persona.photo_url ? 'Replace photo' : 'Add photo'}
                <input
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => void onPhotoSelected(event.target.files?.[0] ?? null)}
                  disabled={photoBusy}
                />
              </label>
              {persona.photo_url && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={photoBusy}
                  onClick={() => {
                    setPhotoBusy(true);
                    void deletePersonaPhoto(personaId)
                      .catch((removeError: unknown) =>
                        setError(removeError instanceof Error ? removeError.message : 'Could not remove the photo.'),
                      )
                      .finally(() => setPhotoBusy(false));
                  }}
                >
                  Remove portrait
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <section
        className="persona-overview-card persona-figurine-card"
        aria-label="Persona figurine"
      >
        <h3>Persona figurine</h3>
        <p className="field-hint">
          Turn {persona.name}&apos;s portrait into a local turntable preview, or a GLB model when
          the local sculpt worker is available.
        </p>
        {figurineError && (
          <p className="form-error" role="alert">
            {figurineError}
          </p>
        )}
        <div className="persona-action-row">
          <Button
            size="sm"
            variant="secondary"
            disabled={figurineBusy !== null}
            onClick={() => void makeFigurine('turntable')}
          >
            {figurineBusy === 'turntable' ? 'Making figurine…' : 'Make figurine preview'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={figurineBusy !== null}
            onClick={() => void makeFigurine('model')}
          >
            {figurineBusy === 'model' ? 'Making GLB model…' : 'Make GLB model'}
          </Button>
        </div>
        {figurine && (
          <div className="persona-figurine-result">
            {figurine.format === 'gif' ? (
              <img src={figurine.download_url} alt="Persona figurine preview" />
            ) : (
              <a href={figurine.download_url} download>
                {figurine.format === 'glb' ? 'Download GLB' : figurine.label || 'Download figurine'}
              </a>
            )}
            {figurine.label && <span className="imagine-badge">{figurine.label}</span>}
            {figurine.note && <p className="creator-note">{figurine.note}</p>}
          </div>
        )}
      </section>

      <section className="persona-overview-card persona-voice-card">
        <div className="persona-voice-head">
          <h3>Voice</h3>
          <span className="voice-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></span>
        </div>
        {!persona.voice_ready && (
          <div className="persona-action-row">
            <label className="ui-field-label" htmlFor="persona-voice-select">Preset voice</label>
            <select
              id="persona-voice-select"
              value={persona.voice_id || defaultVoiceId}
              onChange={(event) => {
                const voiceId = event.target.value;
                void updatePersona(personaId, { voice_id: voiceId });
              }}
            >
              <option value="default">Studio default</option>
              {voices.map((voice) => (
                <option key={voice.id} value={voice.id}>{voice.name}</option>
              ))}
            </select>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void previewVoice()}
              disabled={previewing || !capabilityVoiceReady}
            >
              {previewing ? 'Preparing…' : 'Preview voice'}
            </Button>
          </div>
        )}
        {previewUrl && (
          <audio controls src={previewUrl} aria-label={`${persona.name} voice preview`} />
        )}

        {persona.voice_ready ? (
          <div className="voice-saved-panel">
            <div className="voice-saved-head">
              <span className="voice-saved-pill">✓ Voice saved</span>
              <p className="voice-saved-desc">
                New clips with {persona.name} use your own voice.
              </p>
            </div>
            {selectedClip ? (
              <div className="voice-remake">
                {readyClips.length > 1 ? (
                  <label className="voice-remake-picker">
                    <span className="voice-remake-label">Clip to remake</span>
                    <span className="voice-select-wrap">
                      <select
                        value={selectedClip.id}
                        onChange={(event) => setSelectedClipId(event.target.value)}
                      >
                        {readyClips.map((job) => (
                          <option key={job.id} value={job.id}>
                            {job.title} —{' '}
                            {new Date(job.created_at).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                ) : (
                  <div className="voice-remake-picker">
                    <span className="voice-remake-label">Clip</span>
                    <strong className="voice-remake-title">{selectedClip.title}</strong>
                  </div>
                )}
                <div className="voice-remake-actions">
                  <Button disabled={remakeBusy} onClick={() => void remakeSelectedClip()}>
                    {remakeBusy ? 'Making your clip…' : 'Remake with my voice'}
                  </Button>
                  <Link
                    className="ui-button ui-button-secondary ui-button-sm"
                    to={`/present/${selectedClip.id}`}
                  >
                    Open clip
                  </Link>
                </div>
              </div>
            ) : (
              <div className="voice-remake-actions">
                <Link
                  className="ui-button ui-button-primary ui-button-sm"
                  to={`/present/new?persona=${personaId}`}
                >
                  Make a clip with my voice
                </Link>
              </div>
            )}
            <button
              type="button"
              className="voice-remove-button"
              disabled={voiceBusy}
              onClick={() => {
                setVoiceBusy(true);
                void deletePersonaVoice(personaId)
                  .catch((removeError: unknown) =>
                    setError(removeError instanceof Error ? removeError.message : 'Could not remove the voice.'),
                  )
                  .finally(() => setVoiceBusy(false));
              }}
            >
              Remove custom voice
            </button>
          </div>
        ) : (
          <div className="persona-voice-flow">
            <p className="field-hint">Record or upload 10–20 seconds, hear the sample, then confirm permission.</p>
            <VoiceRecorder
              disabled={voiceBusy}
              onRecorded={(blob, filename) => {
                setVoiceFile({ blob, filename });
                setVoicePreview(URL.createObjectURL(blob));
                setConsent(false);
              }}
            />
            <label className="field">
              <span className="field-label">Or upload a sample</span>
              <input
                type="file"
                accept="audio/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setVoiceFile({ blob: file, filename: `voice.${mimeExtension(file.type)}` });
                  setVoicePreview(URL.createObjectURL(file));
                  setConsent(false);
                }}
              />
            </label>
            {voicePreview && <audio controls src={voicePreview} aria-label="Your voice sample" />}
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                disabled={voiceBusy}
              />
              <span>I confirm this is my own voice, or I have explicit permission to use it. 我确认这是我的声音，或已获得明确许可。</span>
            </label>
            <details>
              <summary>What happens to my sample?</summary>
              <p className="field-hint">
                Your sample stays in your studio, is never used to train models, and can be replaced
                or removed at any time. 样本仅保存在你的工作室，不用于训练模型，可随时更换或删除。
              </p>
            </details>
            <Button
              size="sm"
              disabled={!voiceFile || !consent || voiceBusy}
              onClick={() => void submitCustomVoice()}
            >
              {voiceBusy ? 'Saving…' : 'Use this voice'}
            </Button>
          </div>
        )}
      </section>

      <details className="creator-card persona-voice-design-card" aria-label="Voice design">
        <summary>
          <strong>Design a voice</strong>
        </summary>
        <VoiceDesignPanel compact />
      </details>

      <details
        className="creator-card persona-avatar3d-card"
        aria-label="Avatar 3D"
        onToggle={(event) => setShowAvatar3d(event.currentTarget.open)}
      >
        <summary>
          <strong>Create a 3D avatar from a photo</strong>
        </summary>
        {showAvatar3d && <Avatar3DPanel compact />}
      </details>
    </div>
  );
}

function KnowledgeTab({ personaId }: { personaId: string }) {
  const { personas, updatePersona } = usePersonas();
  const persona = personas.find((item) => item.id === personaId);
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [statusText, setStatusText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.knowledgeDocuments(personaId).catch(() => []),
      api.knowledgeStatus().catch(() => null),
    ]).then(([items, status]) => {
      if (cancelled) return;
      setDocs(items);
      setStatusText(
        status?.configured
          ? 'Local semantic search · on'
          : 'Keyword search',
      );
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [personaId]);

  if (!persona) return null;

  return (
    <div className="persona-tab-body">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="persona-overview-card">
        <h3>Documents</h3>
        <p className="field-hint">
          Upload reference files (TXT, Markdown, PDF or PPTX). They are indexed in your studio and
          used only when you turn them on. {statusText}
        </p>
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={Boolean(persona.knowledge_enabled)}
            onChange={(event) => {
              void updatePersona(personaId, { knowledge_enabled: event.target.checked }).catch(
                (updateError: unknown) =>
                  setError(updateError instanceof Error ? updateError.message : 'Could not update knowledge setting.'),
              );
            }}
          />
          <span>Use these documents when {persona.name} answers</span>
        </label>
        <div className="persona-action-row">
          <input
            type="file"
            accept=".txt,.md,.markdown,.pdf,.pptx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            aria-label="Knowledge document file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <Button
            size="sm"
            disabled={!file || busy}
            onClick={() => {
              if (!file) return;
              setBusy(true);
              setError(null);
              void api
                .uploadKnowledgeDocument(personaId, file)
                .then((document) => {
                  setDocs((previous) => [...previous, document]);
                  setFile(null);
                })
                .catch((uploadError: unknown) =>
                  setError(uploadError instanceof Error ? uploadError.message : 'Could not add the document.'),
                )
                .finally(() => setBusy(false));
            }}
          >
            {busy ? 'Indexing…' : 'Add documents'}
          </Button>
        </div>
        {loading ? (
          <p className="field-hint">Loading documents…</p>
        ) : docs.length === 0 ? (
          <p className="field-hint">No documents yet. Drop in the PDFs, notes or slides {persona.name} should know.</p>
        ) : (
          <ul className="knowledge-list">
            {docs.map((document) => (
              <li key={document.id} className="knowledge-item">
                <div>
                  <strong>{document.title}</strong>
                  <span className="note-meta">
                    Ready · {document.chunk_count} passage{document.chunk_count === 1 ? '' : 's'}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void api
                      .deleteKnowledgeDocument(personaId, document.id)
                      .then(() => setDocs((previous) => previous.filter((item) => item.id !== document.id)))
                      .catch((deleteError: unknown) =>
                        setError(deleteError instanceof Error ? deleteError.message : 'Could not delete the document.'),
                      )
                      .finally(() => setBusy(false));
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SettingsTab({ personaId }: { personaId: string }) {
  const { personas, updatePersona, deletePersona } = usePersonas();
  const { meta } = useCapabilities();
  const persona = personas.find((item) => item.id === personaId);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [name, setName] = useState(persona?.name ?? '');
  const [tagline, setTagline] = useState(persona?.tagline ?? '');
  const [language, setLanguage] = useState(persona?.language ?? 'en');
  const [mode, setMode] = useState(persona?.mode ?? 'companion');
  const [jobs, setJobs] = useState<JobId[]>(() => personaEnabledJobs(persona));
  const [systemPrompt, setSystemPrompt] = useState(persona?.system_prompt ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const modes = meta?.modes ?? [];

  useEffect(() => {
    if (!persona) return;
    setName(persona.name);
    setTagline(persona.tagline);
    setLanguage(persona.language);
    setMode(persona.mode);
    setSystemPrompt(persona.system_prompt);
    setJobs(personaEnabledJobs(persona));
  }, [persona]);

  if (!persona) return null;

  return (
    <div className="persona-tab-body">
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <form
        className="persona-overview-card persona-settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          setSaving(true);
          setError(null);
          storePersonaJobs(personaId, jobs);
          void updatePersona(personaId, {
            name: name.trim(),
            tagline: tagline.trim(),
            language: language.trim() || 'auto',
            mode,
            system_prompt: systemPrompt.trim(),
            enabled_jobs: jobs,
            tools_enabled: jobs.includes('tools'),
          })
            .then(() => showToast('Persona saved', 'success'))
            .catch((saveError: unknown) =>
              setError(saveError instanceof Error ? saveError.message : 'Could not save persona.'),
            )
            .finally(() => setSaving(false));
        }}
      >
        <h3>Settings</h3>
        <label className="field">
          <span className="field-label">Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
        </label>
        <label className="field">
          <span className="field-label">Role / tagline</span>
          <input value={tagline} onChange={(event) => setTagline(event.target.value)} maxLength={120} />
        </label>
        <label className="field">
          <span className="field-label">Language</span>
          <input value={language} onChange={(event) => setLanguage(event.target.value)} maxLength={16} placeholder="auto, en, ru, zh" />
        </label>
        <fieldset className="persona-capabilities">
          <legend className="field-label">What can this persona help with?</legend>
          <p className="field-hint">
            Choose any jobs for {persona.name}. The same face, voice and memory follow across jobs;
            these switches take effect for this studio.
          </p>
          <div className="persona-capability-grid">
            {JOB_IDS.map((job) => (
              <label key={job} className="persona-capability-option">
                <input
                  type="checkbox"
                  checked={jobs.includes(job)}
                  onChange={(event) =>
                    setJobs((previous) =>
                      event.target.checked
                        ? [...new Set([...previous, job])]
                        : previous.filter((item) => item !== job),
                    )
                  }
                />
                <span>
                  <strong>{JOB_LABELS[job]}</strong>
                  <small>{JOB_DESCRIPTIONS[job]}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <details className="persona-advanced">
          <summary>Advanced</summary>
          <label className="field">
            <span className="field-label">Legacy compatibility mode</span>
            <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
              {(modes.length > 0 ? modes : [{ id: 'companion', label: 'Companion' }]).map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Purpose & raw instructions</span>
            <textarea
              value={systemPrompt}
              onChange={(event) => setSystemPrompt(event.target.value)}
              rows={4}
              maxLength={4000}
            />
          </label>
        </details>
        <div className="persona-action-row">
          <Button type="submit" disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : 'Save persona'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void api
                .exportPersona(personaId)
                .then(({ blob, filename }) => downloadBlob(blob, filename))
                .catch((exportError: unknown) =>
                  setError(exportError instanceof Error ? exportError.message : 'Could not export persona.'),
                );
            }}
          >
            Export persona card
          </Button>
        </div>
      </form>

      <section className="persona-overview-card persona-danger-zone">
        <h3>Danger zone</h3>
        {!confirmDelete ? (
          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
            Delete persona
          </Button>
        ) : (
          <div className="confirm-row">
            <span>Delete {persona.name} and all of its data?</span>
            <Button
              variant="danger"
              size="sm"
              disabled={saving}
              onClick={() => {
                setSaving(true);
                void deletePersona(personaId)
                  .then(() => {
                    showToast('Persona deleted', 'info');
                    navigate('/');
                  })
                  .catch((deleteError: unknown) => {
                    setError(deleteError instanceof Error ? deleteError.message : 'Could not delete persona.');
                    setSaving(false);
                  });
              }}
            >
              Confirm delete persona
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

export function PersonaView() {
  const { id: personaId = '', tab } = useParams();
  const navigate = useNavigate();
  const { personas, loading } = usePersonas();
  const { showToast } = useToast();
  const persona = personas.find((item) => item.id === personaId) ?? null;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [usage, setUsage] = useState<{
    memories: number;
    documents: number;
    sessions: number;
    clips: number;
  } | null>(null);
  const activeTab: TabId = useMemo(
    () => (TABS.some((item) => item.id === tab) ? (tab as TabId) : 'overview'),
    [tab],
  );
  const redirectedRef = useRef(false);

  useEffect(() => {
    if (!personaId) return undefined;
    let cancelled = false;
    Promise.all([
      api.memories(personaId).catch(() => []),
      api.knowledgeDocuments(personaId).catch(() => []),
      api.coachSessions(personaId).catch(() => []),
      api.presenterJobs(personaId).catch(() => []),
    ]).then(([memories, documents, sessions, clips]) => {
      if (cancelled) return;
      setUsage({
        memories: memories.length,
        documents: documents.length,
        sessions: sessions.length,
        clips: clips.length,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [personaId]);

  useEffect(() => {
    if (loading || persona || redirectedRef.current) return;
    redirectedRef.current = true;
    showToast('That persona was not found.', 'error');
    navigate('/', { replace: true });
  }, [loading, persona, navigate, showToast]);

  if (loading) return <p className="field-hint" style={{ padding: 24 }}>Loading persona…</p>;
  if (!persona) return null;

  return (
    <div className="persona-view persona-atelier">
      <header className="persona-hero">
        <div className="persona-hero-glow" aria-hidden="true" />
        <div className="persona-hero-art">
          <StagePresence
            name={persona.name}
            roleLabel={personaRoleLabel(persona)}
            mode={persona.mode}
            photoUrl={persona.photo_url}
            size="panel"
            kicker={persona.is_preset ? 'Starter cast' : 'Your persona'}
          />
        </div>
        <div className="persona-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Persona atelier
            <span className="stage-kicker-muted">{personaRoleLabel(persona)}</span>
          </p>
          <h1>{personaDisplayName(persona)}</h1>
          <p className="persona-purpose">
            {persona.purpose || persona.tagline || `What ${persona.name} is for`}
          </p>
          {usage && (
            <div className="persona-usage-pills" aria-label="Usage">
              <span className="persona-usage-pill">
                <strong>{usage.memories}</strong> memories
              </span>
              <span className="persona-usage-pill">
                <strong>{usage.documents}</strong> documents
              </span>
              <span className="persona-usage-pill">
                <strong>{usage.sessions}</strong> practice sessions
              </span>
              <span className="persona-usage-pill">
                <strong>{usage.clips}</strong> clips
              </span>
            </div>
          )}
          <div className="persona-view-actions">
            <Button variant="ghost" size="sm" onClick={() => setDrawerOpen(true)}>
              {persona.name} remembers
            </Button>
            <Link
              className="ui-button ui-button-primary persona-start-link"
              to={
                persona.mode === 'coach'
                  ? '/practice'
                  : persona.mode === 'presenter'
                    ? '/present'
                    : persona.mode === 'assistant'
                      ? '/ask'
                      : '/chat'
              }
            >
              Start
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
        </div>
      </header>

      <div className="persona-tabs-bar">
        <Tabs
          label="Persona workspace"
          items={TABS}
          activeId={activeTab}
          onChange={(next) =>
            navigate(next === 'overview' ? `/personas/${persona.id}` : `/personas/${persona.id}/${next}`)
          }
        />
      </div>

      <div
        className="persona-stage-body"
        key={activeTab}
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
      >
        {activeTab === 'overview' && (
          <OverviewTab
            personaId={persona.id}
            personaName={persona.name}
            roleLabel={personaRoleLabel(persona)}
          />
        )}
        {activeTab === 'look' && <LookVoiceTab personaId={persona.id} />}
        {activeTab === 'memory' && <MemoryPanel personaId={persona.id} personaName={persona.name} />}
        {activeTab === 'knowledge' && <KnowledgeTab personaId={persona.id} />}
        {activeTab === 'settings' && <SettingsTab personaId={persona.id} />}
      </div>

      <MemoryDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        personaId={persona.id}
        personaName={persona.name}
      />
    </div>
  );
}
