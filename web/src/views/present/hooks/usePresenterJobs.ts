import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api';
import type { RenderJob } from '../../../types';
import { isJobActive } from '../presentUtils';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export interface PresenterJobsState {
  jobs: RenderJob[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  upsert: (job: RenderJob) => void;
  retry: (jobId: string) => Promise<RenderJob | null>;
  remove: (jobId: string) => Promise<boolean>;
}

/** Render job queue loader with 2s polling while any job is queued/rendering. */
export function usePresenterJobs(
  personaId?: string | null,
  pollMs = 2000,
): PresenterJobsState {
  const [jobs, setJobs] = useState<RenderJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const active = jobs.some((job) => isJobActive(job));
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);

  const refresh = useCallback(async () => {
    try {
      const items = await api.presenterJobs(personaId || undefined);
      setJobs(items);
      setError(null);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setLoading(false);
    }
  }, [personaId]);
  refreshRef.current = refresh;

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => {
      void refreshRef.current();
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [active, pollMs]);

  const upsert = useCallback((job: RenderJob) => {
    setJobs((previous) => [job, ...previous.filter((item) => item.id !== job.id)]);
  }, []);

  const retry = useCallback(async (jobId: string) => {
    setError(null);
    try {
      const updated = await api.retryPresenterJob(jobId);
      setJobs((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
      return updated;
    } catch (caught) {
      setError(message(caught));
      return null;
    }
  }, []);

  const remove = useCallback(async (jobId: string) => {
    setError(null);
    try {
      await api.deletePresenterJob(jobId);
      setJobs((previous) => previous.filter((item) => item.id !== jobId));
      return true;
    } catch (caught) {
      setError(message(caught));
      return false;
    }
  }, []);

  return { jobs, loading, error, refresh, upsert, retry, remove };
}

export interface PresenterJobState {
  job: RenderJob | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

/** Single render job loader with polling until it is ready or failed. */
export function usePresenterJob(jobId: string, pollMs = 2000): PresenterJobState {
  const [job, setJob] = useState<RenderJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const active = isJobActive(job);

  const refresh = useCallback(async () => {
    if (!jobId) return;
    try {
      const updated = await api.presenterJob(jobId);
      setJob(updated);
      setError(null);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => {
      void refresh();
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [active, pollMs, refresh]);

  const retry = useCallback(async () => {
    if (!job) return;
    setError(null);
    try {
      const updated = await api.retryPresenterJob(job.id);
      setJob(updated);
    } catch (caught) {
      setError(message(caught));
    }
  }, [job]);

  return { job, loading, error, refresh, retry };
}
