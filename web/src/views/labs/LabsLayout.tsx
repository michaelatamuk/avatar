import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { StagePresence } from '../../shell/StagePresence';
import { personaRoleLabel } from '../../shell/personaRole';
import { useCapabilities } from '../../state/CapabilitiesProvider';
import { usePersonas } from '../../state/PersonasProvider';
import type { SystemAvailabilityComponent } from '../../types';
import { Icon } from '../../ui/Icon';
import { LabsConnectors } from './LabsConnectors';

type LabStatus = 'Available' | 'Needs helper' | 'Contract only';

interface LabCard {
  id: string;
  name: string;
  status: LabStatus;
  summary: string;
  requirement: string;
  internal?: { to: string; label: string };
  external?: { href: string; label: string };
}

interface LabSection {
  id: string;
  label: string;
  description: string;
  cards: LabCard[];
}

const DOCS_BASE = 'https://github.com/michaelatamuk/avatar/blob/main/docs/';

function buildSections(status: {
  voiceReady: boolean;
  rendererAvailable: boolean;
  liveMode: string;
  liveTurnServer: boolean;
}): LabSection[] {
  const streamingStatus: LabStatus = status.rendererAvailable ? 'Available' : 'Needs helper';
  const voiceStatus: LabStatus = status.voiceReady ? 'Available' : 'Needs helper';
  return [
    {
      id: 'connectors',
      label: 'Connectors (MCP)',
      description:
        'Register remote MCP servers. Connectors start disabled and untrusted; tools are allow-listed one by one and side effects pause for on-screen approval.',
      cards: [],
    },
    {
      id: 'developer',
      label: 'Developer',
      description:
        'Contracts for building on Avatar: webhooks, AG-UI hosts, embeds and outbound egress rules. Only controls that exist are shown.',
      cards: [
        {
          id: 'webhooks',
          name: 'Webhooks',
          status: 'Contract only',
          summary: 'Outbound webhook delivery contract for studio events.',
          requirement:
            'API contract only in this build — there is no webhook editor UI yet. Configure through the local API or CLI; no button is shown because it would be a dead end.',
          external: { href: `${DOCS_BASE}subsystems/web-studio.md`, label: 'Read web studio notes' },
        },
        {
          id: 'ag-ui',
          name: 'AG-UI bridge',
          status: 'Contract only',
          summary: 'Agent-to-UI bridge for external host apps.',
          requirement:
            'Contract only in this build. Hosts can integrate at the API layer; there is no in-app configuration screen.',
          external: { href: `${DOCS_BASE}architecture.md`, label: 'Read architecture notes' },
        },
        {
          id: 'embeds',
          name: 'Embeds & visitor channels',
          status: 'Available',
          summary: 'Put a persona on a page you control with a token snippet.',
          requirement: 'Create a channel and copy the snippet from Settings → Sharing → Channels.',
          internal: { to: '/settings/sharing', label: 'Open Channels' },
        },
        {
          id: 'egress',
          name: 'Egress policy & allowlist',
          status: 'Available',
          summary: 'See every configured destination and exact endpoint before anything leaves.',
          requirement: 'Inspect configured model, voice helper and bridge destinations in Models & device.',
          internal: { to: '/settings/models', label: 'Open Models & device' },
        },
      ],
    },
    {
      id: 'streaming',
      label: 'Streaming & devices',
      description:
        'Overlay, live-call and device-bridge lanes. Helper-dependent features say what is missing instead of offering dead controls.',
      cards: [
        {
          id: 'obs-whep',
          name: 'OBS / WHEP overlay',
          status: streamingStatus,
          summary: 'Labeled overlay and streaming output lanes for presenters.',
          requirement: status.rendererAvailable
            ? 'The video renderer is connected. Use the server overlay page with OBS or a WHEP consumer.'
            : 'Needs the local video renderer / lip-sync helper. Install and start the renderer helper, then return here.',
          internal: { to: '/overlay', label: 'Open overlay page' },
          external: { href: `${DOCS_BASE}subsystems/web-studio.md`, label: 'Setup notes' },
        },
        {
          id: 'realtime',
          name: 'Realtime lane',
          status: voiceStatus,
          summary: 'Low-latency voice turns for live rooms.',
          requirement: status.voiceReady
            ? `Voice helper is ready (${status.liveMode} transport${status.liveTurnServer ? ', turn server configured' : ', no turn server'} ).`
            : 'Needs the voice helper. Add and start the helper to unlock live audio turns.',
          external: { href: `${DOCS_BASE}architecture.md`, label: 'Architecture notes' },
        },
        {
          id: 'device-bridge',
          name: 'Device bridge',
          status: 'Needs helper',
          summary: 'Connect a local device or secondary audio route.',
          requirement: 'Needs the companion device helper on the same host or network. Not bundled with this build.',
          external: { href: `${DOCS_BASE}architecture.md`, label: 'Architecture notes' },
        },
        {
          id: 'human-puppet',
          name: 'Human-puppet',
          status: 'Needs helper',
          summary: 'Drive an avatar from a local camera.',
          requirement: 'Needs a browser with camera access and the local puppet page; motion stays local.',
          internal: { to: '/puppet', label: 'Open puppet page' },
        },
      ],
    },
    {
      id: 'play',
      label: 'Play & host',
      description:
        'Optional Studios appear here only when installed in this build. Nothing is advertised before its UI exists.',
      cards: [
        {
          id: 'tabletop',
          name: 'Tabletop',
          status: 'Contract only',
          summary: 'Run a tabletop session with a hosted persona.',
          requirement: 'Not installed in this build. It appears here only when the Studio package is installed.',
          external: { href: `${DOCS_BASE}design/studio-redesign-2026.md`, label: 'Studio roadmap' },
        },
        {
          id: 'roleplay',
          name: 'Roleplay',
          status: 'Contract only',
          summary: 'Practice social or training scenarios in character.',
          requirement: 'Not installed in this build. Use Practice for rehearsal until the Studio is installed.',
          external: { href: `${DOCS_BASE}design/studio-redesign-2026.md`, label: 'Studio roadmap' },
        },
        {
          id: 'drama',
          name: 'Drama',
          status: 'Contract only',
          summary: 'Short audio drama episodes with multiple roles.',
          requirement: 'Not installed in this build; no dead controls are shown.',
          external: { href: `${DOCS_BASE}design/studio-redesign-2026.md`, label: 'Studio roadmap' },
        },
        {
          id: 'reminiscence',
          name: 'Reminiscence',
          status: 'Contract only',
          summary: 'Guided memory sharing with a calm companion.',
          requirement: 'Not installed in this build. It appears here only when the Studio is installed.',
          external: { href: `${DOCS_BASE}design/studio-redesign-2026.md`, label: 'Studio roadmap' },
        },
      ],
    },
    {
      id: 'experimental',
      label: 'Experimental',
      description: 'Local-only experiments and diagnostics that stay off until you choose them.',
      cards: [
        {
          id: 'local-insights',
          name: 'Local insights',
          status: 'Available',
          summary: 'Private, local analytics for your own studio usage.',
          requirement:
            'Off by default and stored only in your studio; events stay local. Enable, clear or export local insights in Settings.',
          internal: { to: '/settings/local-insights', label: 'Open Local insights' },
          external: { href: `${DOCS_BASE}subsystems/web-studio.md`, label: 'Read notes' },
        },
        {
          id: 'traces',
          name: 'Turn-span viewer',
          status: 'Available',
          summary: 'Opt-in local viewer for inspecting a single turn.',
          requirement: 'Opens as a local server page. Spans stay in your Avatar home.',
          internal: { to: '/traces', label: 'Open traces page' },
        },
      ],
    },
  ];
}

export function LabsLayout() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { meta, voiceReady, lipsyncReady, liveTransport } = useCapabilities();
  const { activePersona } = usePersonas();
  const [availability, setAvailability] = useState<SystemAvailabilityComponent[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .systemAvailability()
      .then((manifest) => {
        if (!cancelled) setAvailability(manifest.components);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const liveMode = String((liveTransport as { mode?: string } | null)?.mode ?? 'websocket');
  const liveTurnServer = Boolean(
    (liveTransport as { turn_server_configured?: boolean } | null)?.turn_server_configured,
  );
  const sections = useMemo(
    () =>
      buildSections({
        voiceReady,
        rendererAvailable: lipsyncReady,
        liveMode,
        liveTurnServer,
      }),
    [voiceReady, lipsyncReady, liveMode, liveTurnServer],
  );
  const activeId = sections.some((section) => section.id === searchParams.get('section'))
    ? (searchParams.get('section') as string)
    : 'connectors';
  const active = sections.find((section) => section.id === activeId) ?? sections[0];

  return (
    <div className="labs-view library-stage-view">
      <header className="labs-hero">
        <div className="labs-hero-copy">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            Labs &amp; API
            <span className="stage-kicker-muted">the backstage workbench</span>
          </p>
          <h1>
            Connect what you <em>actually run.</em>
          </h1>
          <p className="labs-hero-sub">
            MCP tools, API contracts, streaming helpers and optional Studios — labeled honestly as
            Available, Needs helper or Contract only.
          </p>
        </div>
        {activePersona && (
          <div className="labs-hero-stage">
            <StagePresence
              name={activePersona.name}
              roleLabel={personaRoleLabel(activePersona)}
              mode={activePersona.mode}
              photoUrl={activePersona.photo_url}
              size="panel"
              kicker="Studio workbench"
            />
          </div>
        )}
      </header>

      {availability && availability.length > 0 && (
        <section className="labs-availability" aria-label="Availability manifest">
          <span className="field-label">What is ready in this studio</span>
          <div className="labs-availability-grid">
            {availability.map((item) => (
              <article key={item.id} className="labs-availability-item">
                <span
                  className={`labs-badge labs-badge-${item.status.replace(/_/g, '-')}`}
                >
                  {item.status === 'available'
                    ? 'Available'
                    : item.status === 'contract_only'
                      ? 'Contract only'
                      : 'Needs setup'}
                </span>
                <strong>{item.label}</strong>
                <span className="note-meta">{item.detail}</span>
                {item.status !== 'available' && (
                  <Link className="text-button" to={item.setup}>
                    Open setup
                  </Link>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="library-tabs-bar">
        <div className="ui-tabs labs-tabs" role="tablist" aria-label="Labs sections">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={section.id === activeId}
              className="ui-tab"
              onClick={() => setSearchParams({ section: section.id })}
            >
              {section.label}
            </button>
          ))}
        </div>
      </div>

      <section className="labs-panel" key={active.id} aria-label={`${active.label} labs panel`}>
        <div className="labs-section-intro">
          <h2>{active.label}</h2>
          <p className="field-hint">{active.description}</p>
        </div>

        {active.id === 'connectors' ? (
          <LabsConnectors />
        ) : (
          <div className="labs-card-grid">
            {active.cards.map((card) => (
              <article key={card.id} className={`labs-card labs-status-${card.status.toLowerCase().replace(/\s+/g, '-')}`}>
                <div className="labs-card-head">
                  <span className="labs-card-sigil" aria-hidden="true">
                    <Icon
                      name={
                        card.id.includes('webhook') || card.id.includes('ag-ui')
                          ? 'sparkles'
                          : card.id.includes('embed')
                            ? 'folder'
                            : card.id.includes('egress') || card.id.includes('models')
                              ? 'labs'
                              : card.id.includes('realtime') || card.id.includes('human')
                                ? 'mic'
                                : 'play'
                      }
                      size={20}
                    />
                  </span>
                  <span className={`labs-badge labs-badge-${card.status.toLowerCase().replace(/\s+/g, '-')}`}>
                    {card.status}
                  </span>
                </div>
                <h3>{card.name}</h3>
                <p className="labs-card-summary">{card.summary}</p>
                <p className="labs-card-requirement">{card.requirement}</p>
                <div className="labs-card-links">
                  {card.internal && (
                    <Link className="text-button" to={card.internal.to}>
                      {card.internal.label}
                    </Link>
                  )}
                  {card.external && (
                    <a className="text-button" href={card.external.href} target="_blank" rel="noreferrer">
                      {card.external.label}
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="library-footer">
        <span>
          {meta?.app ?? 'Avatar'} v{meta?.version ?? '0.1.0'} · every helper and connector is opt-in.
        </span>
        <Link className="text-button" to="/settings/sharing">
          Channels &amp; sharing
        </Link>
      </footer>
    </div>
  );
}
