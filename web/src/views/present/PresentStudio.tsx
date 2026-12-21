import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { RenderJob } from '../../types';
import { api } from '../../api';
import { PRESENTER_TEMPLATES, applyPresenterTemplate, findPresenterTemplate } from '../../presenterTemplates';
import { formatTime, speechLanguage } from '../../format';
import { JobCapabilityNotice } from '../../shell/JobCapabilityNotice';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { useVoice } from '../../state/VoiceProvider';
import { Icon } from '../../ui/Icon';
import { Button, Spinner, Stepper } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { Avatar3DClipCard } from '../tools/Avatar3DClipCard';
import { ExpressPanel } from '../tools/ExpressPanel';
import { GazePanel } from '../tools/GazePanel';
import { usePresenterBrand } from './hooks/usePresenterBrand';
import { usePresenterJobs } from './hooks/usePresenterJobs';
import { usePresenterDraft } from './hooks/presenterUtils';
import { usePresenterExport } from './hooks/usePresenterExport';
import { usePresenterPreview } from './hooks/usePresenterPreview';
import { usePresenterScripts } from './hooks/usePresenterScripts';
import { usePresenterSource } from './hooks/usePresenterSource';
import {
  DUB_LANGUAGES,
  addClipToProject,
  countWords,
  estimateSeconds,
  formatDuration,
  isJobActive,
  jobStatusLabel,
  loadPresentProject,
  removeClipFromProject,
  savePresentProject,
  slugForName,
  titleFromScript,
  type PresentProject,
} from './presentUtils';

type StepId = 'script' | 'presenter' | 'preview';

const STEPS = [
  { id: 'script', label: '1 · Script' },
  { id: 'presenter', label: '2 · Presenter' },
  { id: 'preview', label: '3 · Preview & render' },
];

interface StudioLocationState {
  script?: string;
}

interface ScriptSegment {
  text: string;
  est_seconds?: number;
}

export interface PresentStudioProps {
  pollIntervalMs?: number;
}

export function PresentStudio({ pollIntervalMs = 2000 }: PresentStudioProps) {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();
  const {
    personas,
    activePersonaId,
    selectPersona,
  } = usePersonas();
  const { rendererAvailable, voiceReady, whyUnavailable } = useCapabilities();
  const { voices, defaultVoiceId } = useVoice();

  const templateParam = searchParams.get('template');
  const scriptParam = searchParams.get('script');
  const projectParam = searchParams.get('project');
  const personaParam = searchParams.get('persona');
  const requestedPersona = personaParam
    ? personas.find((persona) => persona.id === personaParam)
    : undefined;
  const initialTemplate = findPresenterTemplate(templateParam);
  const locationState = (location.state ?? {}) as StudioLocationState;

  const defaultPersona =
    requestedPersona ??
    personas.find((persona) => persona.mode === 'presenter') ??
    personas.find((persona) => persona.id === activePersonaId) ??
    personas[0] ??
    null;
  const [personaId, setPersonaId] = useState(defaultPersona?.id ?? '');
  useEffect(() => {
    if (personaId && personas.some((persona) => persona.id === personaId)) return;
    if (defaultPersona) setPersonaId(defaultPersona.id);
  }, [defaultPersona, personaId, personas]);
  const persona = personas.find((item) => item.id === personaId) ?? defaultPersona;

  const [step, setStep] = useState<StepId>('script');
  const [showPresenceTools, setShowPresenceTools] = useState(false);
  const [showAvatar3dClip, setShowAvatar3dClip] = useState(false);
  const [templateId, setTemplateId] = useState(initialTemplate?.id ?? 'custom');
  const [aspect, setAspect] = useState(initialTemplate?.aspect ?? 'original');
  const [captions, setCaptions] = useState(initialTemplate?.captions ?? 'none');
  const [styleId, setStyleId] = useState('neutral');
  const [styles, setStyles] = useState<{ id: string; name: string; description: string }[]>([
    { id: 'neutral', name: 'Neutral', description: 'Clear and natural.' },
  ]);
  const [voiceId, setVoiceId] = useState(defaultVoiceId || voices[0]?.id || 'default');
  const [scriptLanguage, setScriptLanguage] = useState<string | null>(null);
  const {
    brief,
    setBrief,
    script,
    setScript,
  } = usePresenterDraft(
    'avatar.presentDraft.v1',
    locationState.script ??
      (() => {
        try {
          return window.localStorage.getItem('avatar.presentScriptDraft.v1') ?? '';
        } catch {
          return '';
        }
      })() ??
      '',
  );
  const [segments, setSegments] = useState<ScriptSegment[] | null>(null);
  const [segmentsBusy, setSegmentsBusy] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState('ru');
  const [glossary, setGlossary] = useState('');
  const [segmentPreviewIndex, setSegmentPreviewIndex] = useState<number | null>(null);
  const [sourceLink, setSourceLink] = useState('');
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [createdJobId, setCreatedJobId] = useState<string | null>(null);
  const [creatingJob, setCreatingJob] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<PresentProject | null>(() => loadPresentProject());
  const [alsoVertical, setAlsoVertical] = useState(false);
  const [brandEnabled, setBrandEnabled] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandTagline, setBrandTagline] = useState('');
  const [brandAccent, setBrandAccent] = useState('#ff5d8f');
  const [brandLoaded, setBrandLoaded] = useState(false);

  const source = usePresenterSource();
  const preview = usePresenterPreview();
  const brand = usePresenterBrand();
  const scripts = usePresenterScripts(persona?.id ?? null);
  const jobs = usePresenterJobs(undefined, pollIntervalMs);
  const exporter = usePresenterExport();
  const templateAppliedRef = useRef(false);
  const scriptQueryAppliedRef = useRef(false);
  const brandAppliedRef = useRef(false);

  useEffect(() => {
    if (!projectParam) return;
    let cancelled = false;
    api
      .presenterProjects()
      .then((projects) => {
        if (cancelled) return;
        const found = projects.find((item) => item.id === projectParam);
        if (!found) return;
        const mapped: PresentProject = {
          id: found.id,
          title: found.name,
          jobIds: found.clips.map((clip) => clip.job_id),
          createdAt: found.created_at,
        };
        setProject(mapped);
        savePresentProject(mapped);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectParam]);

  const activeProject = project && projectParam && project.id === projectParam ? project : null;
  const currentJob = createdJobId
    ? jobs.jobs.find((job) => job.id === createdJobId) ?? null
    : null;
  const projectJobs = activeProject
    ? jobs.jobs.filter((job) => activeProject.jobIds.includes(job.id))
    : [];
  const words = useMemo(() => countWords(script), [script]);
  const seconds = useMemo(() => estimateSeconds(script), [script]);
  const slug = slugForName(persona?.name ?? 'avatar');
  const language = scriptLanguage || speechLanguage(script, persona?.language ?? 'en');

  useEffect(() => {
    let cancelled = false;
    api
      .presenterStyles()
      .then((result) => {
        if (!cancelled && result.styles.length > 0) setStyles(result.styles);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (templateAppliedRef.current) return;
    templateAppliedRef.current = true;
    if (initialTemplate && !script.trim()) {
      const next = applyPresenterTemplate(initialTemplate, '');
      setAspect(next.aspect);
      setCaptions(next.captions);
      setStyleId(next.styleId);
      setScript(next.script);
    }
  }, [initialTemplate, script, setScript]);

  useEffect(() => {
    if (!brand.brand || brandAppliedRef.current) return;
    brandAppliedRef.current = true;
    setBrandLoaded(true);
    setBrandEnabled(brand.brand.enabled);
    setBrandName(brand.brand.brand_name);
    setBrandTagline(brand.brand.tagline);
    setBrandAccent(brand.brand.accent_color);
  }, [brand.brand]);

  useEffect(() => {
    if (!scriptParam || scriptQueryAppliedRef.current || scripts.loading) return;
    const found = scripts.scripts.find((item) => item.id === scriptParam);
    if (!found && scripts.scripts.length === 0) return;
    scriptQueryAppliedRef.current = true;
    if (found) {
      setScript(found.script.slice(0, 2000));
      setStyleId(styles.some((style) => style.id === found.style) ? found.style : 'neutral');
      setScriptLanguage(found.language && found.language !== 'auto' ? found.language : null);
    }
  }, [scriptParam, scripts.loading, scripts.scripts, styles, setScript]);

  useEffect(() => {
    if (persona?.voice_id) setVoiceId(defaultVoiceId || persona.voice_id || voices[0]?.id || 'default');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function chooseTemplate(id: string) {
    const template = findPresenterTemplate(id);
    if (!template) return;
    const next = applyPresenterTemplate(template, script);
    setTemplateId(template.id);
    setAspect(next.aspect);
    setCaptions(next.captions);
    setStyleId(next.styleId);
    if (next.script !== script) setScript(next.script);
  }

  async function saveDraft() {
    if (!persona || !script.trim()) return;
    const saved = await scripts.save({
      persona_id: persona.id,
      title: titleFromScript(script),
      script: script.trim(),
      style: styleId,
      language,
      voice_id: persona.voice_ready ? 'default' : voiceId,
    });
    if (saved) showToast('Script saved', 'success');
  }

  async function renderClip() {
    if (!persona || !script.trim() || creatingJob) return;
    if (!persona.photo_url) {
      setError(`Add a photo to put ${persona.name} on camera before rendering.`);
      return;
    }
    if (!rendererAvailable) {
      setError(whyUnavailable.renderer ?? 'The video renderer is not connected.');
      return;
    }
    setCreatingJob(true);
    setError(null);
    try {
      const voiceForJob = persona.voice_ready ? 'default' : voiceId;
      const titleForJob = titleFromScript(script);
      let createdJobs: RenderJob[];
      if (alsoVertical) {
        const aspects = aspect === '9:16' ? ['9:16', '16:9'] : ['16:9', '9:16'];
        createdJobs = await api.createPresenterVariants({
          persona_id: persona.id,
          title: titleForJob,
          script: script.trim(),
          language,
          voice_id: voiceForJob,
          style: styleId,
          captions,
          aspects,
        });
      } else {
        createdJobs = [
          await api.createPresenterJob({
            persona_id: persona.id,
            title: titleForJob,
            script: script.trim(),
            language,
            voice_id: voiceForJob,
            style: styleId,
            aspect,
            captions,
          }),
        ];
      }
      for (const created of createdJobs) jobs.upsert(created);
      if (createdJobs[0]) setCreatedJobId(createdJobs[0].id);
      if (activeProject) {
        let nextLocal: PresentProject | null = activeProject;
        for (const created of createdJobs) {
          try {
            await api.addPresenterProjectClip(activeProject.id, created.id);
            nextLocal = nextLocal
              ? {
                  ...nextLocal,
                  jobIds: nextLocal.jobIds.includes(created.id)
                    ? nextLocal.jobIds
                    : [...nextLocal.jobIds, created.id],
                }
              : nextLocal;
          } catch {
            nextLocal = addClipToProject(created.id, activeProject.title);
          }
        }
        if (nextLocal) {
          setProject(nextLocal);
          savePresentProject(nextLocal);
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not start the render.');
    } finally {
      setCreatingJob(false);
    }
  }

  async function loadSegments() {
    if (!script.trim() || segmentsBusy) return;
    setSegmentsBusy(true);
    setError(null);
    const result = await source.loadSegments(script);
    setSegmentsBusy(false);
    if (result) {
      setSegments(
        result.segments.map((item) => ({ text: item.text, est_seconds: item.est_seconds })),
      );
    } else if (source.error) {
      setError(source.error);
    }
  }

  function applySegments() {
    if (!segments) return;
    const joined = segments
      .map((item) => item.text.trim())
      .filter(Boolean)
      .join(' ');
    if (joined) setScript(joined.slice(0, 2000));
    setSegments(null);
  }

  async function translateScript() {
    if (!persona || !script.trim()) return;
    setError(null);
    const result = await source.translateScript(persona.id, script, targetLanguage, glossary);
    if (result) {
      setScript(result.text.slice(0, 2000));
      setScriptLanguage(result.target_language);
    } else if (source.error) {
      setError(source.error);
    }
  }

  async function translateSegments() {
    if (!persona || !segments) return;
    const texts = segments.map((item) => item.text.trim());
    if (texts.some((item) => !item)) {
      setError('Every segment needs some text before translating.');
      return;
    }
    setError(null);
    const result = await source.translateSegments(persona.id, texts, targetLanguage, glossary);
    if (result) {
      setSegments((previous) =>
        previous ? previous.map((item, index) => ({ ...item, text: result.segments[index] ?? item.text })) : previous,
      );
      setScriptLanguage(result.target_language);
    } else if (source.error) {
      setError(source.error);
    }
  }

  function previewSegment(segment: ScriptSegment, index: number) {
    if (!persona || !segment.text.trim()) return;
    setSegmentPreviewIndex(index);
    void preview.runPreview({
      persona_id: persona.id,
      script: segment.text,
      style: styleId,
      language,
      voice_id: persona.voice_ready ? 'default' : voiceId,
      aspect,
      captions,
      full: true,
    });
  }

  async function runSourceImport(kind: 'link' | 'file' | 'audio') {
    if (!persona) return;
    setError(null);
    const result =
      kind === 'link'
        ? await source.fromSource(persona.id, sourceLink, styleId)
        : kind === 'file' && sourceFile
          ? await source.fromFile(persona.id, sourceFile, styleId)
          : kind === 'audio' && audioFile
            ? await source.fromAudio(persona.id, audioFile, styleId)
            : null;
    if (result) {
      setScript(result.script);
      setScriptLanguage(result.language && result.language !== 'auto' ? result.language : null);
      if (kind === 'link') setSourceLink('');
      if (kind === 'file') setSourceFile(null);
      if (kind === 'audio') setAudioFile(null);
    } else if (source.error) {
      setError(source.error);
    }
  }

  function switchPersona(nextId: string) {
    setPersonaId(nextId);
    selectPersona(nextId);
  }

  const activeError =
    error || source.error || preview.error || scripts.error || brand.error || jobs.error || exporter.error;

  if (!persona) {
    return (
      <div className="present-studio">
        <p className="field-hint">No persona yet. Create one to start a clip.</p>
        <Link className="ui-button ui-button-primary" to="/personas/new">
          New persona
        </Link>
      </div>
    );
  }

  return (
    <div className="present-studio">
      <header className="present-studio-header">
        <Link to="/present" className="practice-back-link">
          <span aria-hidden="true">←</span> Present
        </Link>
        <div className="present-studio-title">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Present studio
          </p>
          <h1>Turn a script into a talking head video</h1>
        </div>
      </header>

      <div className="present-studio-grid">
        <aside className="present-studio-rail" aria-label="Studio steps">
          <Stepper steps={STEPS} currentId={step} label="Presenter steps" />
          <div className="present-rail-card">
            <span className="field-label">Draft</span>
            <strong>{titleFromScript(script || 'Untitled clip')}</strong>
            <span className="note-meta">
              {words} words · about {formatDuration(seconds)}
            </span>
            <span className="note-meta">
              {persona.name} · {aspect === 'original' ? 'original frame' : aspect} ·{' '}
              {captions === 'burned' ? 'captions on' : 'no captions'}
            </span>
          </div>
          <div className="present-step-buttons" role="group" aria-label="Jump to step">
            {STEPS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`present-step-button ${step === item.id ? 'is-current' : ''}`}
                aria-current={step === item.id ? 'step' : undefined}
                onClick={() => setStep(item.id as StepId)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {activeProject && (
            <div className="present-project-tray" aria-label="Clip project">
              <span className="field-label">{activeProject.title}</span>
              {projectJobs.length === 0 ? (
                <p className="field-hint">No clips in this project yet.</p>
              ) : (
                <ul>
                  {projectJobs.map((job) => (
                    <li key={job.id}>
                      <div>
                        <strong>{job.title}</strong>
                        <span className={`present-job-state status-${job.status}`}>
                          {jobStatusLabel(job.status)}
                        </span>
                        {job.error && job.status === 'failed' && (
                          <span className="note-meta">{job.error}</span>
                        )}
                      </div>
                      <div className="present-project-actions">
                        {job.status === 'failed' && (
                          <Button size="sm" variant="secondary" onClick={() => void jobs.retry(job.id)}>
                            Retry
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            void jobs.remove(job.id).then((ok) => {
                              if (!ok) return;
                              if (activeProject) {
                                void api
                                  .removePresenterProjectClip(activeProject.id, job.id)
                                  .then((updated) => {
                                    const mapped: PresentProject = {
                                      id: updated.id,
                                      title: updated.name,
                                      jobIds: updated.clips.map((clip) => clip.job_id),
                                      createdAt: updated.created_at,
                                    };
                                    setProject(mapped);
                                    savePresentProject(mapped);
                                  })
                                  .catch(() => setProject(removeClipFromProject(job.id)));
                              } else {
                                setProject(removeClipFromProject(job.id));
                              }
                            });
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>

        <section className="present-studio-main" aria-label={`Presenter step: ${step}`}>
          {activeError && (
            <p className="form-error" role="alert">
              {activeError}
            </p>
          )}

          {step === 'script' && (
            <div className="present-step-card">
              <div className="present-step-head">
                <p className="eyebrow">Step 1 · Script</p>
                <h2>What should the clip say?</h2>
              </div>
              <label className="field">
                <span className="field-label">Scene</span>
                <select value={templateId} onChange={(event) => chooseTemplate(event.target.value)}>
                  {PRESENTER_TEMPLATES.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Brief</span>
                <textarea
                  value={brief}
                  onChange={(event) => setBrief(event.target.value)}
                  rows={3}
                  maxLength={4000}
                  placeholder="e.g. A 45-second intro for my watercolour course"
                />
              </label>
              <div className="persona-action-row">
                <Button
                  disabled={!brief.trim() || source.busy !== null}
                  onClick={() => {
                    if (!persona) return;
                    void source.draftScript(persona.id, brief, styleId).then((value) => {
                      if (value !== null) setScript(value);
                    });
                  }}
                >
                  {source.busy === 'draft' ? 'Drafting…' : 'Draft my script'}
                </Button>
                <Button
                  variant="secondary"
                  disabled={!script.trim() || source.busy !== null}
                  onClick={() => {
                    if (!persona) return;
                    void source.polishScript(persona.id, script, styleId).then((value) => {
                      if (value !== null) setScript(value);
                    });
                  }}
                >
                  {source.busy === 'polish' ? 'Polishing…' : 'Polish'}
                </Button>
              </div>
              <label className="field">
                <span className="field-label">Script</span>
                <textarea
                  id="present-script"
                  className="present-script"
                  value={script}
                  onChange={(event) => setScript(event.target.value)}
                  rows={7}
                  maxLength={2000}
                  placeholder="Write your script, or draft from a brief or a file."
                />
              </label>
              <div className="present-script-foot">
                <span className="note-meta">
                  {words} words · about {formatDuration(seconds)} · {language}
                </span>
                <span className="present-script-foot-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void exporter.downloadScriptSubtitles(script, 'srt', `${slug}-subtitles.srt`)}
                    disabled={!script.trim() || exporter.busy !== null}
                  >
                    Download SRT
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void exporter.downloadScriptSubtitles(script, 'vtt', `${slug}-subtitles.vtt`)}
                    disabled={!script.trim() || exporter.busy !== null}
                  >
                    VTT
                  </button>
                </span>
              </div>
              <details className="present-import" open={false}>
                <summary>From a file / link / recording</summary>
                <div className="present-import-grid">
                  <div className="present-import-row">
                    <label className="field">
                      <span className="field-label">Link or notes</span>
                      <input
                        value={sourceLink}
                        onChange={(event) => setSourceLink(event.target.value)}
                        placeholder="https://… or paste notes"
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={!sourceLink.trim() || source.busy !== null}
                      onClick={() => void runSourceImport('link')}
                    >
                      {source.busy === 'source' ? 'Importing…' : 'Import from link or notes'}
                    </Button>
                  </div>
                  <div className="present-import-row">
                    <label className="field">
                      <span className="field-label">Document (PDF or PPTX)</span>
                      <input
                        type="file"
                        accept=".pdf,.pptx,application/pdf"
                        onChange={(event) => setSourceFile(event.target.files?.[0] ?? null)}
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={!sourceFile || source.busy !== null}
                      onClick={() => void runSourceImport('file')}
                    >
                      {source.busy === 'file' ? 'Reading…' : 'Import file'}
                    </Button>
                  </div>
                  <div className="present-import-row">
                    <label className="field">
                      <span className="field-label">Audio or video recording</span>
                      <input
                        type="file"
                        accept="audio/*,video/*"
                        onChange={(event) => setAudioFile(event.target.files?.[0] ?? null)}
                      />
                    </label>
                    <Button
                      variant="secondary"
                      disabled={!audioFile || source.busy !== null}
                      onClick={() => void runSourceImport('audio')}
                    >
                      {source.busy === 'audio' ? 'Transcribing…' : 'Transcribe recording'}
                    </Button>
                  </div>
                </div>
              </details>
              <details className="present-more">
                <summary>More options: timing &amp; segments</summary>
                <div className="persona-action-row">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!script.trim() || segmentsBusy}
                    onClick={() => void loadSegments()}
                  >
                    {segmentsBusy ? 'Splitting…' : 'Check timing & segments'}
                  </Button>
                </div>
                {segments && (
                  <div className="present-segments">
                    {segments.map((segment, index) => (
                      <div key={index} className="present-segment-row">
                        <label className="field">
                          <span className="field-label">
                            Segment {index + 1}
                            {segment.est_seconds ? ` ? ~${segment.est_seconds}s` : ''}
                          </span>
                          <textarea
                            value={segment.text}
                            rows={2}
                            onChange={(event) =>
                              setSegments((previous) =>
                                previous
                                  ? previous.map((item, itemIndex) =>
                                      itemIndex === index
                                        ? { ...item, text: event.target.value }
                                        : item,
                                    )
                                  : previous,
                              )
                            }
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!persona?.photo_url || preview.busy || source.busy !== null}
                          title={!persona?.photo_url ? `Add a photo to put ${persona?.name ?? 'the persona'} on camera` : 'Render this segment as a preview'}
                          onClick={() => previewSegment(segment, index)}
                        >
                          {preview.busy && segmentPreviewIndex === index ? 'Rendering...' : 'Preview segment'}
                        </Button>
                      </div>
                    ))}
                    {segmentPreviewIndex !== null && preview.previewUrl && (
                      <div className="present-preview-result">
                        <video
                          controls
                          src={preview.previewUrl}
                          aria-label={`${persona.name} segment ${segmentPreviewIndex + 1} preview`}
                        />
                        {preview.previewText && (
                          <p className="field-hint">&ldquo;{preview.previewText}&rdquo;</p>
                        )}
                      </div>
                    )}
                    <Button size="sm" onClick={applySegments}>
                      Apply segments
                    </Button>
                  </div>
                )}
              </details>
              <details className="present-more">
                <summary>Translate &amp; dub</summary>
                <div className="present-translate-grid">
                  <label className="field">
                    <span className="field-label">Dub language</span>
                    <select value={targetLanguage} onChange={(event) => setTargetLanguage(event.target.value)}>
                      {DUB_LANGUAGES.map((languageOption) => (
                        <option key={languageOption.code} value={languageOption.code}>
                          {languageOption.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Glossary (optional)</span>
                    <input
                      value={glossary}
                      onChange={(event) => setGlossary(event.target.value)}
                      placeholder="Keep names and terms consistent, e.g. Avatar=Avatar"
                      maxLength={1000}
                    />
                  </label>
                </div>
                <div className="persona-action-row">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!script.trim() || source.busy !== null}
                    onClick={() => void translateScript()}
                  >
                    {source.busy === 'translate' ? 'Translating...' : 'Translate script'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!segments || source.busy !== null}
                    onClick={() => void translateSegments()}
                  >
                    {source.busy === 'translateSegments' ? 'Translating segments...' : 'Translate segments'}
                  </Button>
                </div>
                <p className="field-hint">
                  Translation rewrites the script for dubbing or subtitles; check timing and preview segments below before rendering.
                </p>
              </details>
              <div className="present-step-actions">
                <Button variant="ghost" onClick={() => void saveDraft()} disabled={!script.trim()}>
                  Save draft
                </Button>
                <Button
                  disabled={!script.trim()}
                  onClick={() => {
                    setError(null);
                    setStep('presenter');
                  }}
                >
                  Next: Presenter
                  <Icon name="arrowRight" size={16} />
                </Button>
              </div>
            </div>
          )}

          {step === 'presenter' && (
            <div className="present-step-card">
              <div className="present-step-head">
                <p className="eyebrow">Step 2 · Presenter</p>
                <h2>Who is on camera, and how?</h2>
              </div>
              {!persona.photo_url && (
                <div className="present-prereq" role="note">
                  <span>Add a photo to put {persona.name} on camera.</span>
                  <Link className="text-button" to={`/personas/${persona.id}/look`}>
                    Open Look &amp; voice
                  </Link>
                </div>
              )}
              {!rendererAvailable && (
                <div className="present-prereq present-prereq-warm" role="note">
                  <span>Renderer not connected — you can still save this script as a draft.</span>
                  <Link className="text-button" to="/settings/models">
                    Models &amp; device
                  </Link>
                </div>
              )}
              {!voiceReady && (
                <div className="present-prereq present-prereq-warm" role="note">
                  <span>Voice helper offline — clips will use the default rendering voice when available.</span>
                </div>
              )}
              <JobCapabilityNotice persona={persona} job="present" />
              <div className="present-presenter-grid">
                <PersonaPicker
                  personas={personas}
                  activePersonaId={persona.id}
                  onSelect={switchPersona}
                />
                <label className="field">
                  <span className="field-label">Voice</span>
                  <select
                    value={voiceId}
                    onChange={(event) => setVoiceId(event.target.value)}
                    disabled={persona.voice_ready}
                  >
                    {persona.voice_ready && <option value="custom">Custom voice on file</option>}
                    {voices.length === 0 ? (
                      <option value={defaultVoiceId || 'default'}>Studio default</option>
                    ) : (
                      voices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.name}
                        </option>
                      ))
                    )}
                  </select>
                  {persona.voice_ready && (
                    <span className="field-hint">Using {persona.name}’s consented custom voice.</span>
                  )}
                </label>
                <label className="field">
                  <span className="field-label">Frame</span>
                  <select
                    value={aspect}
                    onChange={(event) =>
                      setAspect(event.target.value as 'original' | '16:9' | '9:16')
                    }
                  >
                    <option value="original">Original</option>
                    <option value="16:9">16:9 landscape</option>
                    <option value="9:16">9:16 vertical</option>
                  </select>
                </label>
                <label className="checkbox-inline">
                  <input
                    type="checkbox"
                    checked={captions === 'burned'}
                    onChange={(event) => setCaptions(event.target.checked ? 'burned' : 'none')}
                  />
                  <span>Burn captions into the video</span>
                </label>
              </div>
              <details className="present-more">
                <summary>Brand kit</summary>
                <div className="present-brand-grid">
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={brandEnabled}
                      onChange={(event) => setBrandEnabled(event.target.checked)}
                    />
                    <span>Show a small brand badge on new clips</span>
                  </label>
                  <label className="field">
                    <span className="field-label">Brand name</span>
                    <input
                      value={brandName}
                      onChange={(event) => setBrandName(event.target.value)}
                      maxLength={60}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Tagline</span>
                    <input
                      value={brandTagline}
                      onChange={(event) => setBrandTagline(event.target.value)}
                      maxLength={80}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Accent colour</span>
                    <input
                      type="color"
                      value={brandAccent}
                      onChange={(event) => setBrandAccent(event.target.value)}
                    />
                  </label>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={brand.saving || brand.loading}
                    onClick={() =>
                      void brand.save({
                        enabled: brandEnabled,
                        brand_name: brandName,
                        tagline: brandTagline,
                        accent_color: brandAccent,
                      })
                    }
                  >
                    {brand.saving ? 'Saving…' : brand.saved ? 'Brand kit saved' : 'Save brand kit'}
                  </Button>
                  {!brandLoaded && brand.loading && <Spinner label="Loading brand kit…" />}
                </div>
              </details>
              <details className="present-more">
                <summary>More options</summary>
                <label className="field">
                  <span className="field-label">Delivery style</span>
                  <select value={styleId} onChange={(event) => setStyleId(event.target.value)}>
                    {styles.map((style) => (
                      <option key={style.id} value={style.id}>
                        {style.name} — {style.description}
                      </option>
                    ))}
                  </select>
                </label>
              </details>
              <div className="present-step-actions">
                <Button variant="ghost" onClick={() => setStep('script')}>
                  Back to script
                </Button>
                <Button onClick={() => setStep('preview')}>
                  Next: Preview &amp; render
                  <Icon name="arrowRight" size={16} />
                </Button>
              </div>
            </div>
          )}

          {step === 'preview' && (
            <div className="present-step-card">
              <div className="present-step-head">
                <p className="eyebrow">Step 3 · Preview &amp; render</p>
                <h2>Check the shot, then render.</h2>
              </div>
              {!persona.photo_url && (
                <div className="present-prereq" role="note">
                  <span>Add a photo to put {persona.name} on camera.</span>
                  <Link className="text-button" to={`/personas/${persona.id}/look`}>
                    Open Look &amp; voice
                  </Link>
                </div>
              )}
              <div className="present-check-card" aria-label="Label and caption check">
                <span className="field-label">Label &amp; caption check</span>
                <ul>
                  <li>
                    <Icon name="check" size={14} /> AI-generated label and provenance are attached to every clip.
                  </li>
                  <li>
                    <Icon name="check" size={14} /> Frame: {aspect === 'original' ? 'original' : aspect} ·{' '}
                    {captions === 'burned' ? 'captions burned in' : 'captions off (add SRT/VTT below)'}
                  </li>
                  <li>
                    <Icon name="check" size={14} /> Voice: {persona.voice_ready ? 'custom voice on file' : voiceId}
                  </li>
                </ul>
              </div>
              <div className="persona-action-row">
                <Button
                  variant="secondary"
                  disabled={!script.trim() || preview.busy || !persona.photo_url}
                  onClick={() =>
                    void preview.runPreview({
                      persona_id: persona.id,
                      script,
                      style: styleId,
                      language,
                      voice_id: persona.voice_ready ? 'default' : voiceId,
                      aspect,
                      captions,
                    })
                  }
                >
                  {preview.busy ? 'Rendering preview…' : 'Preview 3 seconds'}
                </Button>
                <Button variant="ghost" onClick={() => void saveDraft()} disabled={!script.trim()}>
                  Save draft
                </Button>
              </div>
              {preview.previewUrl && (
                <div className="present-preview-result">
                  <video
                    controls
                    src={preview.previewUrl}
                    aria-label={`${persona.name} 3-second presenter preview`}
                  />
                  {preview.previewText && (
                    <p className="field-hint">“{preview.previewText}”</p>
                  )}
                </div>
              )}

              <label className="checkbox-inline present-variants-toggle">
                <input
                  type="checkbox"
                  checked={alsoVertical}
                  onChange={(event) => setAlsoVertical(event.target.checked)}
                />
                <span>Also create the other aspect (16:9 + 9:16) from this script</span>
              </label>

              {!rendererAvailable ? (
                <div className="present-draft-only" role="status">
                  <strong>Draft-only mode</strong>
                  <p className="field-hint">
                    {whyUnavailable.renderer} Save the script now; render when the renderer is
                    connected.
                  </p>
                  <Button onClick={() => void saveDraft()} disabled={!script.trim()}>
                    Save script draft
                  </Button>
                </div>
              ) : (
                <div className="present-render-box">
                  <div className="persona-action-row">
                    <Button
                      onClick={() => void renderClip()}
                      disabled={creatingJob || !script.trim() || !persona.photo_url || isJobActive(currentJob)}
                    >
                      {creatingJob
                        ? 'Starting render…'
                        : currentJob && isJobActive(currentJob)
                          ? 'Rendering…'
                          : 'Render full clip'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setStep('presenter')}
                      disabled={isJobActive(currentJob)}
                    >
                      Back to presenter
                    </Button>
                  </div>
                  {currentJob && (
                    <div className={`present-job-card status-${currentJob.status}`} role="status">
                      <div>
                        <strong>{currentJob.title}</strong>
                        <span className={`present-job-state status-${currentJob.status}`}>
                          {isJobActive(currentJob) && <Spinner label="" />}
                          {jobStatusLabel(currentJob.status)}
                        </span>
                      </div>
                      {currentJob.status === 'failed' && (
                        <div className="present-job-failure">
                          <p>
                            <strong>Render failed:</strong>{' '}
                            {currentJob.error || 'The renderer returned an error.'}
                          </p>
                          <Button size="sm" variant="secondary" onClick={() => void jobs.retry(currentJob.id)}>
                            Retry
                          </Button>
                        </div>
                      )}
                      {currentJob.status === 'ready' && (
                        <div className="present-job-ready">
                          <Link className="ui-button ui-button-primary" to={`/present/${currentJob.id}`}>
                            Open clip
                            <Icon name="arrowRight" size={16} />
                          </Link>
                          <Link className="text-button" to="/present">
                            Back to Present
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              <p className="note-meta">
                Draft autosaves locally. Last edited {formatTime(new Date().toISOString())}.
              </p>
            </div>
          )}
        </section>

        <aside className="present-studio-side" aria-label="Preview summary">
          <StagePresence
            name={persona.name}
            roleLabel={personaRoleLabel(persona)}
            mode={persona.mode}
            photoUrl={persona.photo_url}
            size="panel"
            kicker="On camera"
          />
          <div className="present-summary-card">
            <span className="field-label">This clip</span>
            <dl>
              <div>
                <dt>Script</dt>
                <dd>{words} words · {formatDuration(seconds)}</dd>
              </div>
              <div>
                <dt>Frame</dt>
                <dd>{aspect === 'original' ? 'Original' : aspect}</dd>
              </div>
              <div>
                <dt>Captions</dt>
                <dd>{captions === 'burned' ? 'Burned in' : 'Separate file'}</dd>
              </div>
              <div>
                <dt>Style</dt>
                <dd>{styles.find((style) => style.id === styleId)?.name ?? styleId}</dd>
              </div>
            </dl>
            {activeProject && (
              <p className="field-hint">
                Project · {activeProject.title} · {projectJobs.length} clip
                {projectJobs.length === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <details
            className="creator-card present-presence-card"
            aria-label="Expression and gaze"
            onToggle={(event) => setShowPresenceTools(event.currentTarget.open)}
          >
            <summary>
              <strong>Add expression or eye contact (needs local worker)</strong>
            </summary>
            {showPresenceTools && (
              <>
                <ExpressPanel compact />
                <GazePanel compact />
              </>
            )}
          </details>
          <details
            className="creator-card present-avatar3d-card"
            aria-label="3D avatar clip"
            onToggle={(event) => setShowAvatar3dClip(event.currentTarget.open)}
          >
            <summary>
              <strong>3D avatar clip (needs local avatar-3d worker)</strong>
            </summary>
            {showAvatar3dClip && <Avatar3DClipCard compact />}
          </details>
        </aside>
      </div>
    </div>
  );
}
