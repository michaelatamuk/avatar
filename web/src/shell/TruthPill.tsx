import { useEffect, useState } from 'react';
import { api } from '../api';
import { ModelDestinationContent } from '../components/ModelDestinationDialog';
import { useCapabilities } from '../state/CapabilitiesProvider';
import type { EgressPolicy, EgressSummary } from '../types';
import { Sheet } from '../ui/Sheet';

export function truthContextLabel(
  mock: boolean,
  model: string | undefined,
  endpointHost: string | null | undefined,
  hostname: string,
): string {
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) return 'Private server';
  if (mock) return 'On this device';
  const localEndpoint =
    !endpointHost || ['localhost', '127.0.0.1', '::1'].includes(endpointHost);
  if (localEndpoint) return 'On this device';
  return `Local studio · cloud model: ${model || endpointHost}`;
}

export function TruthPill() {
  const { meta, mock } = useCapabilities();
  const [open, setOpen] = useState(false);
  const [egress, setEgress] = useState<(EgressPolicy & Partial<EgressSummary>) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (open) {
      setLoading(true);
      setError(null);
    }
    api
      .egressSummary()
      .catch(() => api.egressPolicy())
      .then((policy) => {
        if (!cancelled) setEgress(policy);
      })
      .catch((loadError: unknown) => {
        if (!cancelled && open) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load destinations.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const llmHost = egress?.destinations.find((item) => item.component === 'llm')?.host ?? null;
  const label = truthContextLabel(
    mock,
    meta?.provider.llm_model,
    llmHost,
    typeof window === 'undefined' ? 'localhost' : window.location.hostname,
  );

  return (
    <>
      <button
        type="button"
        className="ui-truth-pill"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="ui-status-dot" aria-hidden="true" />
        {label}
      </button>
      <Sheet
        open={open}
        titleId="truth-sheet-title"
        side="right"
        onClose={() => setOpen(false)}
      >
        <button
          type="button"
          className="icon-button modal-close-corner"
          onClick={() => setOpen(false)}
          aria-label="Close"
        >
          ×
        </button>
        {meta ? (
          <>
            <ModelDestinationContent
              meta={meta}
              egress={egress}
              loading={loading}
              error={error}
              titleId="truth-sheet-title"
            />
            {egress && (
              <p className="field-hint truth-summary-note" role="status">
                {egress.local_only
                  ? 'Everything runs inside your studio right now.'
                  : `Connected destinations: ${(egress.configured ?? egress.destinations.filter((item) => item.configured)).map((item) => item.endpoint || item.host || item.component).join(', ') || 'none configured yet'}.`}
              </p>
            )}
          </>
        ) : (
          <p className="field-hint">Studio state is still loading.</p>
        )}
      </Sheet>
    </>
  );
}
