import { useEffect, useState } from 'react';
import { api } from '../api';
import { ModelDestinationContent } from '../components/ModelDestinationDialog';
import { useCapabilities } from '../state/CapabilitiesProvider';
import type { EgressPolicy } from '../types';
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
          <ModelDestinationContent
            meta={meta}
            egress={egress}
            loading={loading}
            error={error}
            titleId="truth-sheet-title"
          />
        ) : (
          <p className="field-hint">Studio state is still loading.</p>
        )}
      </Sheet>
    </>
  );
}
