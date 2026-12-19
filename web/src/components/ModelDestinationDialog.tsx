import { useEffect, useState } from 'react';
import { api } from '../api';
import type { EgressPolicy, Meta } from '../types';
import { Callout, Spinner } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { providerStatusLabel } from '../providerLabel';

const COMPONENT_LABELS: Record<string, string> = {
  llm: 'Language model',
  worker: 'Voice helper',
  swarm: 'JiuwenSwarm bridge',
};

export function destinationLabel(destination: EgressPolicy['destinations'][number]): string {
  return destination.endpoint || destination.host || 'Not configured';
}

export interface ModelDestinationContentProps {
  meta: Meta;
  egress?: EgressPolicy | null;
  loading?: boolean;
  error?: string | null;
  titleId?: string;
}

export function ModelDestinationContent({
  meta,
  egress = null,
  loading = false,
  error = null,
  titleId = 'model-destination-title',
}: ModelDestinationContentProps) {
  const isMock = meta.provider.mock;
  const destinations = egress?.destinations ?? [];
  const llmDestination = destinations.find((item) => item.component === 'llm');
  const endpoint = isMock
    ? 'Built-in demo model'
    : llmDestination
      ? destinationLabel(llmDestination)
      : meta.provider.llm_provider;

  return (
    <div className="model-destination">
      <p className="eyebrow">Settings · Models &amp; device</p>
      <h2 id={titleId}>Model &amp; connections</h2>
      <p className="field-hint">
        {isMock
          ? 'Demo replies are generated inside your studio. Connect a model provider whenever you want your own AI.'
          : 'Prompts and conversation context go only to the model endpoint you configured.'}
      </p>

      <dl className="model-facts">
        <div>
          <dt>Status</dt>
          <dd>{providerStatusLabel(meta.provider)}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{isMock ? 'Demo model' : meta.provider.llm_model || 'Not configured'}</dd>
        </div>
        <div>
          <dt>Endpoint</dt>
          <dd className="model-endpoint">{endpoint}</dd>
        </div>
        <div>
          <dt>Connection type</dt>
          <dd>{isMock ? 'Local simulation' : 'OpenAI-compatible HTTP API'}</dd>
        </div>
      </dl>

      {error && (
        <Callout tone="warning" title="Could not load destination details">
          {error}
        </Callout>
      )}

      {loading ? (
        <Spinner label="Checking outbound destinations…" />
      ) : (
        <>
          <h3 className="model-section-title">Configured destinations</h3>
          <ul className="model-destination-list">
            {(destinations.length > 0
              ? destinations
              : [
                  {
                    component: 'llm',
                    configured: !isMock,
                    host: null,
                    endpoint: isMock ? null : endpoint,
                    provider: meta.provider.llm_provider,
                  },
                ]
            ).map((destination) => (
              <li key={destination.component} className="model-destination-item">
                <div>
                  <strong>{COMPONENT_LABELS[destination.component] ?? destination.component}</strong>
                  <span className="note-meta">
                    {destination.configured
                      ? destinationLabel(destination)
                      : destination.component === 'llm'
                        ? 'Not configured'
                        : 'Not connected'}
                  </span>
                </div>
                <span
                  className={`model-destination-state ${
                    destination.configured ? 'is-connected' : ''
                  }`.trim()}
                >
                  {destination.configured ? 'Configured' : 'Off'}
                </span>
              </li>
            ))}
          </ul>

          {egress && (
            <p className="field-hint">
              {egress.enabled
                ? `Outbound host allowlist: ${egress.allowlist.join(', ')}.`
                : 'No outbound host allowlist is set; only destinations configured above are contacted.'}{' '}
              {egress.redact_cloud ? 'Obvious secrets are redacted before cloud prompts.' : ''}
            </p>
          )}
        </>
      )}

      <p className="field-hint">
        Local documents, memories, photos and voice samples stay in your Avatar home. Nothing else
        is sent unless you configure an integration; images are shared only for a single request
        after you consent.
      </p>
    </div>
  );
}

export interface ModelDestinationDialogProps {
  open: boolean;
  onClose: () => void;
  meta: Meta;
}

export function ModelDestinationDialog({ open, onClose, meta }: ModelDestinationDialogProps) {
  const [egress, setEgress] = useState<EgressPolicy | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .egressPolicy()
      .then((policy) => {
        if (!cancelled) setEgress(policy);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Something went wrong.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Modal open={open} titleId="model-destination-title" className="model-destination-modal" onClose={onClose}>
      <button type="button" className="icon-button modal-close-corner" onClick={onClose} aria-label="Close">
        ×
      </button>
      <ModelDestinationContent meta={meta} egress={egress} loading={loading} error={error} />
    </Modal>
  );
}
