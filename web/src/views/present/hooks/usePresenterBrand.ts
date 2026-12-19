import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../api';
import type { PresenterBrand } from '../../../types';

export interface PresenterBrandState {
  brand: PresenterBrand | null;
  loading: boolean;
  saving: boolean;
  saved: boolean;
  error: string | null;
  save: (input: {
    enabled: boolean;
    brand_name: string;
    tagline: string;
    accent_color: string;
  }) => Promise<PresenterBrand | null>;
}

/** Presenter brand kit loader/saver (presenter/global settings). */
export function usePresenterBrand(): PresenterBrandState {
  const [brand, setBrand] = useState<PresenterBrand | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .presenterBrand()
      .then((value) => {
        if (!cancelled) setBrand(value);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Could not load brand kit.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback<PresenterBrandState['save']>(async (input) => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await api.updatePresenterBrand(input);
      setBrand(updated);
      setSaved(true);
      return updated;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save brand kit.');
      return null;
    } finally {
      setSaving(false);
    }
  }, []);

  return { brand, loading, saving, saved, error, save };
}
