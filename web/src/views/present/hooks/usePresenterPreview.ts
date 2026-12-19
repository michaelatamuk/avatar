import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api';

export interface PresenterPreviewState {
  previewUrl: string | null;
  previewText: string;
  busy: boolean;
  error: string | null;
  runPreview: (input: {
    persona_id: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
    aspect?: string;
    captions?: string;
    full?: boolean;
  }) => Promise<boolean>;
  clearPreview: () => void;
}

/** 3-second presenter preview blob + URL lifecycle. */
export function usePresenterPreview(): PresenterPreviewState {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  const clearPreview = useCallback(() => {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setPreviewUrl(null);
    setPreviewText('');
  }, []);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const runPreview = useCallback<PresenterPreviewState['runPreview']>(async (input) => {
    if (!input.script.trim() || busy) return false;
    setBusy(true);
    setError(null);
    try {
      const result = await api.previewPresenter({ ...input, full: input.full ?? false });
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(result.blob);
      urlRef.current = url;
      setPreviewUrl(url);
      setPreviewText(result.previewText);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not render the preview.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [busy]);

  return { previewUrl, previewText, busy, error, runPreview, clearPreview };
}
