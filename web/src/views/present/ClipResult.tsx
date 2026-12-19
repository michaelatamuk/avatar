import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { ProvenanceChip } from '../../components/ProvenanceChip';
import { ShareDialog } from '../../components/ShareDialog';
import { formatTime } from '../../format';
import { usePersonas } from '../../state/PersonasProvider';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Button, Spinner } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import type { ProvenanceManifest } from '../../types';
import { usePresenterExport } from './hooks/usePresenterExport';
import { usePresenterJob } from './hooks/usePresenterJobs';
import { NextStepsShelf } from '../home/NextStepsShelf';
import {
  addClipToProject,
  estimateSeconds,
  formatDuration,
  isJobActive,
  jobStatusLabel,
  loadPresentProject,
  slugForName,
  startPresentProject,
} from './presentUtils';

export interface ClipResultProps {
  pollIntervalMs?: number;
}

export function ClipResult({ pollIntervalMs = 2000 }: ClipResultProps) {
  const { clipId = '' } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { personas } = usePersonas();
  const { job, loading, error, retry } = usePresenterJob(clipId, pollIntervalMs);
  const exporter = usePresenterExport();
  const [shareOpen, setShareOpen] = useState(false);
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [manifest, setManifest] = useState<ProvenanceManifest | null>(null);
  const [provenanceError, setProvenanceError] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState<string | null>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const persona = personas.find((item) => item.id === job?.persona_id) ?? null;
  const personaName = persona?.name ?? 'Presenter';
  const slug = slugForName(personaName);

  useEffect(() => {
    if (!provenanceOpen || !job) return undefined;
    let cancelled = false;
    setProvenanceError(null);
    api
      .presenterJobProvenance(job.id)
      .then((value) => {
        if (!cancelled) setManifest(value);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setProvenanceError(
            caught instanceof Error ? caught.message : 'Could not load the provenance manifest.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [provenanceOpen, job]);

  async function remakeWithMyVoice() {
    if (!job || voiceBusy) return;
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      const created = await api.createPresenterJob({
        persona_id: job.persona_id,
        title: job.title,
        script: job.script,
        language: job.language || 'en',
        voice_id: 'default',
        style: job.style || 'neutral',
        aspect: job.aspect || 'original',
        captions: job.captions || 'none',
      });
      showToast('Making your clip with your voice', 'success');
      navigate(`/present/${encodeURIComponent(created.id)}?quick=1`);
    } catch (caught) {
      setVoiceError(
        caught instanceof Error ? caught.message : 'Could not remake the clip right now.',
      );
      setVoiceBusy(false);
    }
  }

  async function addAnotherClip() {
    if (!job) return;
    try {
      const existing = loadPresentProject();
      const created = await api.createPresenterProject({
        persona_id: job.persona_id,
        name: existing?.title ?? `${job.title} project`,
        settings: { aspect: job.aspect, captions: job.captions },
        job_ids: [job.id],
      });
      setProjectTitle(created.name);
      showToast('Added to clip project', 'info');
      navigate(`/present/new?project=${encodeURIComponent(created.id)}`);
      return;
    } catch {
      // Fall back to the local project shell when the projects endpoint is unreachable.
    }
    const existing = loadPresentProject();
    const project = existing ?? startPresentProject(`${job.title} project`);
    addClipToProject(job.id, project.title);
    setProjectTitle(project.title);
    showToast('Added to clip project', 'info');
    navigate(`/present/new?project=${encodeURIComponent(project.id)}`);
  }

  if (loading && !job) {
    return (
      <div className="clip-result clip-result-state">
        <Spinner label="Opening clip…" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="clip-result clip-result-state">
        <p className="form-error" role="alert">
          {error || 'That clip could not be found.'}
        </p>
        <Link className="ui-button ui-button-secondary" to="/present">
          Back to Present
        </Link>
      </div>
    );
  }

  const ready = job.status === 'ready';
  const active = isJobActive(job);
  const fullVideoUrl = job.video_url || `/api/presenter/jobs/${encodeURIComponent(job.id)}/video`;

  return (
    <div className="clip-result clip-result-stage">
      <header className="practice-room-header practice-review-topbar">
        <Link to="/present" className="practice-back-link">
          <span aria-hidden="true">←</span> Present
        </Link>
        <div className="practice-room-context">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Clip result
          </p>
          <h1 className="practice-room-title">{job.title}</h1>
          <span className="practice-room-session">
            {job.style || 'neutral'} · {job.aspect === 'original' || !job.aspect ? 'original frame' : job.aspect} ·{' '}
            {formatTime(job.updated_at || job.created_at)}
          </span>
        </div>
        <button
          type="button"
          className="practice-again-link"
          onClick={() => navigate('/present/new', { state: { script: job.script } })}
        >
          Make another like this
        </button>
      </header>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="clip-result-grid">
        <section className="clip-result-player-card" aria-label="Clip player">
          <div className={`clip-result-player status-${job.status}`}>
            {ready ? (
              <>
                {job.thumbnail_url && !job.video_url ? (
                  <img src={job.thumbnail_url} alt={`${personaName} clip poster`} />
                ) : null}
                <video
                  controls
                  src={fullVideoUrl}
                  poster={job.thumbnail_url ?? undefined}
                  aria-label={`${personaName} presenter clip`}
                />
              </>
            ) : active ? (
              <div className="clip-result-waiting" role="status">
                <Spinner label={`${jobStatusLabel(job.status)} — this page updates by itself.`} />
                <p className="field-hint">
                  Your clip is being made — this page updates by itself. It usually takes about
                  30 seconds.
                </p>
              </div>
            ) : (
              <div className="clip-result-waiting clip-result-failed" role="alert">
                <span className="clip-result-fail-icon" aria-hidden="true">
                  <Icon name="close" size={22} />
                </span>
                <strong>Render failed</strong>
                <p>{job.error || 'The renderer returned an error.'}</p>
                <Button size="sm" onClick={() => void retry()}>
                  Retry render
                </Button>
              </div>
            )}
          </div>
          <div className="clip-result-meta-row">
            <span className={`present-job-state status-${job.status}`}>
              {jobStatusLabel(job.status)}
            </span>
            <span className="note-meta">
              {job.language || 'auto'} · {formatDuration(estimateSeconds(job.script))} script ·{' '}
              {job.captions === 'burned' ? 'captions burned in' : 'captions separate'}
            </span>
            <ProvenanceChip persona={persona} />
          </div>
          <div className="clip-result-script-block">
            <span className="field-label">What your clip says</span>
            <p className="clip-result-script">{job.script}</p>
          </div>
        </section>

        <aside className="clip-result-actions-card" aria-label="Clip actions">
          <span className="field-label">Take it with you</span>
          <div className="clip-result-downloads">
            <a
              className={`ui-button ui-button-primary ${ready ? '' : 'is-disabled'}`.trim()}
              href={ready ? fullVideoUrl : undefined}
              download={`${slug}-presenter.mp4`}
              aria-disabled={ready ? undefined : 'true'}
              onClick={(event) => {
                if (!ready) event.preventDefault();
              }}
              title="Download MP4"
            >
              Download MP4
            </a>
            <a
              className={`ui-button ui-button-secondary ${job.thumbnail_url ? '' : 'is-disabled'}`.trim()}
              href={job.thumbnail_url ?? undefined}
              download={`${slug}-thumbnail.jpg`}
              aria-disabled={job.thumbnail_url ? undefined : 'true'}
              onClick={(event) => {
                if (!job.thumbnail_url) event.preventDefault();
              }}
              title="Download JPEG thumbnail"
            >
              Download thumbnail
            </a>
            <Button
              variant="secondary"
              disabled={exporter.busy !== null}
              onClick={() => void exporter.downloadJobSubtitles(job.id, 'srt')}
            >
              Download SRT
            </Button>
            <Button
              variant="secondary"
              disabled={exporter.busy !== null}
              onClick={() => void exporter.downloadJobSubtitles(job.id, 'vtt')}
            >
              Download VTT
            </Button>
            <Button
              variant="secondary"
              disabled={!ready || exporter.busy !== null}
              onClick={() => void exporter.exportPack([job.id])}
            >
              {exporter.busy === 'pack' ? 'Preparing pack…' : 'Export pack'}
            </Button>
            <Button variant="secondary" onClick={() => setShareOpen(true)}>
              Share clip
            </Button>
            <Button variant="secondary" onClick={() => setProvenanceOpen(true)}>
              Verify provenance
            </Button>
            <Button
              variant="secondary"
              disabled={exporter.busy !== null}
              onClick={() =>
                void exporter.downloadJobManifest(job.id, `${slug}-${job.id.slice(0, 6)}-provenance.json`)
              }
            >
              Download manifest
            </Button>
          </div>
          {exporter.error && (
            <p className="form-error" role="alert">
              {exporter.error}
            </p>
          )}
          <div className="clip-result-voice" aria-label="Your voice">
            <span className="field-label">Your voice</span>
            {ready && persona?.voice_ready ? (
              <>
                <Button
                  variant="secondary"
                  disabled={voiceBusy}
                  onClick={() => void remakeWithMyVoice()}
                >
                  {voiceBusy ? 'Making your clip…' : 'Remake with my voice'}
                </Button>
                <span className="field-hint">
                  Your recorded voice is on file. Remake this clip to hear it in your own voice.
                </span>
              </>
            ) : ready && persona ? (
              <>
                <Link className="text-button" to={`/personas/${persona.id}/look`}>
                  Add your voice
                </Link>
                <span className="field-hint">
                  Record a short voice sample once; new clips use it automatically.
                </span>
              </>
            ) : null}
            {voiceError && (
              <p className="form-error" role="alert">
                {voiceError}
              </p>
            )}
          </div>
          <div className="clip-result-next" aria-label="Next steps">
            <span className="field-label">Keep going</span>
            <Button variant="secondary" onClick={() => void addAnotherClip()}>
              Add another clip
            </Button>
            {projectTitle && (
              <span className="note-meta">Project · {projectTitle}</span>
            )}
            <Link className="text-button" to="/library?tab=clips">
              Open clip library
            </Link>
            <Link className="text-button" to="/present">
              Back to Present
            </Link>
          </div>
          <p className="field-hint">
            This clip is AI-generated. The visible AI label, watermark and signed provenance stay
            with every copy.
          </p>
        </aside>
      </div>

      <NextStepsShelf hasClip={ready} />

      {shareOpen && (
        <ShareDialog
          resourceType="render"
          resourceId={job.id}
          label={`${personaName} · ${job.title}`}
          onClose={() => setShareOpen(false)}
        />
      )}

      {provenanceOpen && (
        <Modal
          titleId="clip-provenance-title"
          className="clip-provenance-modal"
          onClose={() => setProvenanceOpen(false)}
        >
          <div className="modal-head">
            <div>
              <p className="eyebrow">Provenance</p>
              <h2 id="clip-provenance-title">Verify provenance</h2>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setProvenanceOpen(false)}
              aria-label="Close"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          {provenanceError ? (
            <p className="form-error" role="alert">
              {provenanceError}
            </p>
          ) : !manifest ? (
            <Spinner label="Loading manifest…" />
          ) : (
            <div className="clip-provenance-body">
              <p className="field-hint">
                <strong>{manifest.label}</strong> · generated {formatTime(manifest.generated_at)}
              </p>
              <dl className="model-facts">
                <div>
                  <dt>Content ID</dt>
                  <dd>{manifest.content_id || manifest.render?.job_id || job.id}</dd>
                </div>
                <div>
                  <dt>Signature</dt>
                  <dd>{manifest.signature ? `${manifest.signature.alg} · ${manifest.signature.key_id}` : 'Not signed'}</dd>
                </div>
                <div>
                  <dt>Audit chain</dt>
                  <dd>{manifest.audit?.verified ? 'Verified' : 'Not verified'}</dd>
                </div>
                <div>
                  <dt>Watermark token</dt>
                  <dd>{manifest.render?.watermark_token || manifest.layers?.audio_watermark?.token || 'Not available'}</dd>
                </div>
              </dl>
              <p className="field-hint">
                To check a file independently, open the public Verify page and upload the MP4 or
                image.
              </p>
              <div className="modal-actions">
                <Link className="ui-button ui-button-secondary" to="/verify" onClick={() => setProvenanceOpen(false)}>
                  Open Verify page
                </Link>
                <Button
                  variant="ghost"
                  onClick={() =>
                    void exporter.downloadJobManifest(job.id, `${slug}-${job.id.slice(0, 6)}-provenance.json`)
                  }
                >
                  Download manifest
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
