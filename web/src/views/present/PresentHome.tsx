import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import type { AnalyticsSummary, PresenterProject, PresenterShow } from '../../types';
import { PRESENTER_TEMPLATES } from '../../presenterTemplates';
import { formatTime } from '../../format';
import { PersonaPicker } from '../../shell/PersonaPicker';
import { personaRoleLabel } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { usePersonas } from '../../state/PersonasProvider';
import { Icon, type IconName } from '../../ui/Icon';
import { Button, Spinner } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';
import { usePresenterJobs } from './hooks/usePresenterJobs';
import { usePresenterScripts } from './hooks/usePresenterScripts';
import { formatDuration, estimateSeconds, jobStatusLabel } from './presentUtils';

const TEMPLATE_ICONS: Record<string, IconName> = {
  'course-intro': 'masks',
  'weekly-update': 'wave',
  'product-explainer': 'sparkles',
  'lesson-clip': 'book',
  custom: 'play',
};

function durationHint(template: (typeof PRESENTER_TEMPLATES)[number]): string {
  const match = template.meta.match(/\d+(?:[–-]\d+)?s/);
  return match?.[0] ?? 'Your pace';
}

export function PresentHome() {
  const navigate = useNavigate();
  const { personas, activePersonaId, selectPersona } = usePersonas();
  const { rendererAvailable, voiceReady, whyUnavailable, refresh: refreshCapabilities } = useCapabilities();
  const { showToast } = useToast();
  const [checkingSetup, setCheckingSetup] = useState(false);
  const [insights, setInsights] = useState<AnalyticsSummary | null>(null);
  const [shows, setShows] = useState<PresenterShow[]>([]);
  const [projects, setProjects] = useState<PresenterProject[]>([]);
  const { jobs, loading: jobsLoading, error: jobsError, retry, remove } = usePresenterJobs(undefined);
  const presenterPersona =
    personas.find((persona) => persona.mode === 'presenter') ??
    personas.find((persona) => persona.id === activePersonaId) ??
    personas[0] ??
    null;
  const scripts = usePresenterScripts(presenterPersona?.id);
  const [localDraft, setLocalDraft] = useState('');
  useEffect(() => {
    try {
      setLocalDraft(window.localStorage.getItem('avatar.presentDraft.v1:script') ?? '');
    } catch {
      setLocalDraft('');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsSummary(30)
      .then((summary) => {
        if (!cancelled) setInsights(summary);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .presenterShows()
      .then((items) => {
        if (!cancelled) setShows(items);
      })
      .catch(() => undefined);
    api
      .presenterProjects()
      .then((items) => {
        if (!cancelled) setProjects(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function setShowReminder(show: PresenterShow) {
    const days = show.cadence_days ?? 7;
    try {
      await api.createTask({
        title: `New episode: ${show.name}`,
        due_at: new Date(Date.now() + days * 86400000).toISOString(),
        persona_id: show.persona_id,
      });
      showToast('Reminder created in Library', 'success');
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'Could not create the reminder.', 'error');
    }
  }

  async function recheckSetup() {
    setCheckingSetup(true);
    try {
      await refreshCapabilities();
    } finally {
      setCheckingSetup(false);
    }
  }

  const personaName = (id: string) => personas.find((persona) => persona.id === id)?.name ?? 'Persona';

  return (
    <div className="present-home present-stage-home">
      <header className="present-hero">
        <div className="present-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Present
            <span className="stage-kicker-muted">the broadcast booth</span>
          </p>
          <h1>
            Turn a script into a <em>talking-head clip.</em>
          </h1>
          <p className="present-hero-sub">
            Pick a scene, write or import a script, check the 3-second preview, then render a
            labelled clip with captions and provenance.
          </p>
          <div className="present-hero-actions">
            <Link className="home-hero-primary" to="/present/quick">
              Make a clip from my photo
              <Icon name="arrowRight" size={18} />
            </Link>
            <Link className="home-hero-talk" to="/present/new?template=course-intro">
              New clip
            </Link>
            <Link className="text-button" to="/library?tab=clips">
              Open clip library
            </Link>
          </div>
        </div>
        {presenterPersona && (
          <div className="present-hero-stage">
            <div className="present-hero-glow" aria-hidden="true" />
            <StagePresence
              name={presenterPersona.name}
              roleLabel={personaRoleLabel(presenterPersona)}
              mode={presenterPersona.mode}
              photoUrl={presenterPersona.photo_url}
              size="panel"
              kicker="Your presenter"
            />
          </div>
        )}
      </header>

      {!rendererAvailable && (
        <section className="present-renderer-card" aria-label="Video renderer setup">
          <span className="present-renderer-icon" aria-hidden="true">
            <Icon name="play" size={22} />
          </span>
          <div>
            <h2>Draft-only mode</h2>
            <p className="field-hint">
              {whyUnavailable.renderer} You can still write, import and save scripts now —
              rendering unlocks when the video renderer is connected.
            </p>
          </div>
          <div className="present-renderer-actions">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void recheckSetup()}
              disabled={checkingSetup}
            >
              {checkingSetup ? 'Checking...' : 'Check again'}
            </Button>
            <Link className="ui-button ui-button-secondary" to="/settings/models">
              Models &amp; device
            </Link>
            <a className="text-button" href="/docs/guides/README.md" target="_blank" rel="noreferrer">
              Setup guide
            </a>
          </div>
        </section>
      )}

      {shows.length > 0 && (
        <section className="present-shows-section" aria-label="Shows">
          <div className="present-section-head">
            <p className="eyebrow">Shows</p>
            <h2>Recurring episodes keep the same look.</h2>
          </div>
          <div className="present-show-grid">
            {shows.map((show) => (
              <article key={show.id} className="present-show-card">
                <div>
                  <strong>{show.name}</strong>
                  <span className="note-meta">
                    {show.template_id} · {show.aspect} · {show.captions === 'burned' ? 'captions on' : 'no captions'}
                    {show.cadence_days ? ` · every ${show.cadence_days} days` : ''}
                  </span>
                </div>
                <div className="present-clip-actions">
                  <Link
                    className="text-button"
                    to={`/present/new?template=${encodeURIComponent(show.template_id)}&show=${encodeURIComponent(show.id)}`}
                  >
                    New episode
                  </Link>
                  <Button size="sm" variant="secondary" onClick={() => void setShowReminder(show)}>
                    Set reminder
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {projects.length > 0 && (
        <section className="present-projects-section" aria-label="Clip projects">
          <div className="present-section-head">
            <p className="eyebrow">Clip projects</p>
            <h2>Group clips into a series.</h2>
          </div>
          <div className="present-project-grid">
            {projects.map((project) => (
              <article key={project.id} className="present-project-card">
                <div className="present-project-card-head">
                  <strong>{project.name}</strong>
                  <input
                    aria-label={`Rename ${project.name}`}
                    defaultValue={project.name}
                    onBlur={(event) => {
                      const next = event.target.value.trim();
                      if (next && next !== project.name) {
                        void api
                          .updatePresenterProject(project.id, { name: next })
                          .then((updated) =>
                            setProjects((previous) =>
                              previous.map((item) => (item.id === updated.id ? updated : item)),
                            ),
                          )
                          .catch(() => undefined);
                      }
                    }}
                  />
                </div>
                <ul className="present-project-clip-list">
                  {project.clips.map((clip) => (
                    <li key={clip.job_id}>
                      <Link to={`/present/${clip.job_id}`}>
                        {clip.job?.title ?? 'Clip'}
                      </Link>
                      <span className={`present-job-state status-${clip.job?.status ?? 'queued'}`}>
                        {jobStatusLabel(clip.job?.status ?? 'queued')}
                      </span>
                      {clip.job?.status === 'failed' && (
                        <Button size="sm" variant="secondary" onClick={() => void retry(clip.job_id)}>
                          Retry
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="present-clip-actions">
                  <Link className="text-button" to={`/present/new?project=${encodeURIComponent(project.id)}`}>
                    Add another clip
                  </Link>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void api
                        .deletePresenterProject(project.id)
                        .then(() => setProjects((previous) => previous.filter((item) => item.id !== project.id)))
                        .catch(() => undefined)
                    }
                  >
                    Delete project
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="present-templates-section" aria-label="Presenter templates">
        <div className="present-section-head">
          <p className="eyebrow">Choose a scene</p>
          <h2>Start from a format that already knows its frame.</h2>
        </div>
        <div className="present-template-grid">
          {PRESENTER_TEMPLATES.map((template) => (
            <Link
              key={template.id}
              className={`present-template-card tone-${template.id === 'custom' ? 'custom' : template.aspect.replace(':', '-')}`}
              to={`/present/new?template=${template.id}`}
            >
              <span className="present-template-top">
                <span className="present-template-sigil" aria-hidden="true">
                  <Icon name={TEMPLATE_ICONS[template.id] ?? 'play'} size={22} />
                </span>
                <span className="present-template-meta">{durationHint(template)}</span>
              </span>
              <strong>{template.name}</strong>
              <span className="present-template-desc">
                {template.id === 'custom'
                  ? 'Your own script, frame and caption settings.'
                  : template.starter}
              </span>
              <span className="present-template-chips">
                <span>{template.aspect === 'original' ? 'Original frame' : template.aspect}</span>
                <span>{template.captions === 'burned' ? 'Burned captions' : 'No captions'}</span>
              </span>
              <span className="present-template-enter">
                Open studio <Icon name="arrowRight" size={14} />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="present-clips-section" aria-label="Recent clips">
        <div className="present-section-head present-section-head-row">
          <div>
            <p className="eyebrow">The cutting room</p>
            <h2>Recent clips</h2>
          </div>
          {jobsError && (
            <p className="form-error" role="alert">
              {jobsError}
            </p>
          )}
        </div>
        {jobsLoading ? (
          <Spinner label="Loading clips…" />
        ) : jobs.length === 0 ? (
          <div className="present-empty">
            <p className="field-hint">No clips yet. Pick a scene above to make your first one.</p>
            <Link className="text-button" to="/present/new?template=course-intro">
              Create a clip
            </Link>
          </div>
        ) : (
          <div className="present-clip-grid">
            {jobs.map((job) => (
              <article key={job.id} className={`present-clip-card status-${job.status}`}>
                <Link
                  className="present-clip-thumb"
                  to={`/present/${job.id}`}
                  aria-label={`Open clip ${job.title}`}
                >
                  {job.thumbnail_url ? (
                    <img src={job.thumbnail_url} alt="" />
                  ) : (
                    <span className="present-clip-thumb-fallback" aria-hidden="true">
                      <Icon name="play" size={28} />
                    </span>
                  )}
                  <span className={`present-clip-status status-${job.status}`}>
                    {jobStatusLabel(job.status)}
                  </span>
                </Link>
                <div className="present-clip-copy">
                  <strong>{job.title}</strong>
                  <span className="note-meta">
                    {personaName(job.persona_id)} · {job.style || 'neutral'} · {formatTime(job.updated_at || job.created_at)}
                  </span>
                  {job.error && job.status === 'failed' && (
                    <p className="present-clip-error">{job.error}</p>
                  )}
                </div>
                <div className="present-clip-actions">
                  <Link className="text-button" to={`/present/${job.id}`}>
                    Open
                  </Link>
                  {job.status === 'failed' && (
                    <Button size="sm" variant="secondary" onClick={() => void retry(job.id)}>
                      Retry
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void remove(job.id).then((ok) => {
                        if (ok) {
                          const project = window.localStorage.getItem('avatar.presentProject.v1');
                          if (project?.includes(job.id)) {
                            // Project list is refreshed when opened; clip itself is gone.
                          }
                        }
                      });
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="present-scripts-section" aria-label="Drafts and saved scripts">
        <div className="present-section-head present-section-head-row">
          <div>
            <p className="eyebrow">On the desk</p>
            <h2>Drafts &amp; saved scripts</h2>
          </div>
          {personas.length > 1 && (
            <PersonaPicker
              personas={personas}
              activePersonaId={presenterPersona?.id ?? activePersonaId}
              onSelect={(id) => selectPersona(id)}
              label="Whose scripts?"
            />
          )}
        </div>
        {scripts.error && (
          <p className="form-error" role="alert">
            {scripts.error}
          </p>
        )}
        {localDraft.trim() && (
          <div className="present-script-item present-local-draft">
            <div>
              <strong>Draft on the easel</strong>
              <span className="note-meta">
                {localDraft.trim().split(/\s+/).length} words · autosaved in your studio
              </span>
              <p>{localDraft}</p>
            </div>
            <div className="present-clip-actions">
              <Link className="text-button" to="/present/new">
                Continue draft
              </Link>
            </div>
          </div>
        )}
        {scripts.loading ? (
          <Spinner label="Loading scripts…" />
        ) : scripts.scripts.length === 0 ? (
          <div className="present-empty">
            <p className="field-hint">
              No saved scripts yet{!voiceReady ? ' · voice helper offline, drafts still work' : ''}.
              Write one in the studio and press Save draft.
            </p>
            <Link className="text-button" to="/present/new">
              Open the studio
            </Link>
          </div>
        ) : (
          <ul className="present-script-list">
            {scripts.scripts.map((item) => (
              <li key={item.id} className="present-script-item">
                <div>
                  <strong>{item.title || 'Untitled script'}</strong>
                  <span className="note-meta">
                    {formatDuration(estimateSeconds(item.script))} · {formatTime(item.created_at)} ·{' '}
                    {item.style || 'neutral'}
                  </span>
                  <p>{item.script}</p>
                </div>
                <div className="present-clip-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => navigate(`/present/new?script=${encodeURIComponent(item.id)}`)}
                  >
                    Continue script
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => void scripts.remove(item.id)}>
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="present-insights-section" aria-label="Local insights">
        <div className="present-section-head">
          <p className="eyebrow">Local insights</p>
          <h2>What your studio is paying attention to</h2>
        </div>
        {insights?.enabled ? (
          <div className="present-insights-grid">
            <span className="settings-stat-chip">{insights.share_views} share views</span>
            <span className="settings-stat-chip">{insights.embed_opens} embed opens</span>
            <span className="settings-stat-chip">{insights.live_calls} live calls</span>
            {insights.top_questions.slice(0, 3).map((item) => (
              <span key={item.question} className="settings-stat-chip">
                {item.question} ({item.count})
              </span>
            ))}
          </div>
        ) : (
          <p className="field-hint">
            Local insights are off by default and stay in your studio database.{' '}
            <Link className="text-button" to="/settings/local-insights">
              Turn on local insights
            </Link>
          </p>
        )}
      </section>

    </div>
  );
}
