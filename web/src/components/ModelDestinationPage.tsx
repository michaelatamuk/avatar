import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import type { EgressPolicy, Meta } from '../types';
import { ModelDestinationContent } from './ModelDestinationDialog';

export function ModelDestinationPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [egress, setEgress] = useState<EgressPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.meta(), api.egressPolicy().catch(() => null)])
      .then(([metaResult, policy]) => {
        if (cancelled) return;
        setMeta(metaResult);
        setEgress(policy);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load settings.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="settings-standalone">
      <div className="settings-standalone-card">
        <p className="settings-back">
          <Link to="/" className="text-button">
            ← Back to Home
          </Link>
        </p>
        {loading ? (
          <p className="field-hint">Loading model settings…</p>
        ) : error || !meta ? (
          <p className="form-error" role="alert">
            {error ?? 'Could not load model settings.'}
          </p>
        ) : (
          <ModelDestinationContent meta={meta} egress={egress} />
        )}
      </div>
    </main>
  );
}
