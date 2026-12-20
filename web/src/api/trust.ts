import type {
  AnalyticsSummary,
  AuditEntry,
  ComplianceStatus,
  EgressPolicy,
  EgressSummary,
  VerifyResult,
  WellbeingStatus,
} from '../types';
import { ensureOk, jsonBody, request } from './http';

export interface VerifyMediaCheck {
  id: string;
  status: 'info' | 'warn' | 'unknown' | string;
  label: string;
  detail: string;
}

export interface VerifyMediaResult {
  filename: string;
  size_bytes: number;
  sha256: string;
  checks: VerifyMediaCheck[];
  metadata: Record<string, string>;
  label: string;
  note: string;
  created_at?: string;
}

export const trustApi = {
  audit: (limit = 100) => request<AuditEntry[]>(`/api/audit?limit=${limit}`),
  auditVerify: () =>
    request<{
      format?: string;
      verified?: boolean;
      entries?: number;
      tail_hash?: string | null;
      [key: string]: unknown;
    }>('/api/audit/verify'),
  auditExport: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/audit/export');
    await ensureOk(response);
    return { blob: await response.blob(), filename: 'avatar-audit.jsonl' };
  },
  doctor: () =>
    request<{
      status: string;
      generated_at?: string;
      checks: { id: string; label: string; status: string; detail: string }[];
      summary?: Record<string, number>;
      vram_guide?: Record<string, unknown>;
    }>('/api/doctor'),
  egressPolicy: () => request<EgressPolicy>('/api/egress/policy'),
  egressSummary: () => request<EgressSummary>('/api/egress/summary'),
  systemAvailability: () =>
    request<{ components: import('../types').SystemAvailabilityComponent[]; reasons: Record<string, string> }>(
      '/api/system/availability',
    ),
  wellbeing: () => request<WellbeingStatus>('/api/wellbeing'),
  compliance: () => request<ComplianceStatus>('/api/compliance'),
  updateCompliance: (input: { profile: 'standard' | 'cn_gb45438' }) =>
    request<ComplianceStatus>('/api/compliance/settings', {
      method: 'PUT',
      ...jsonBody(input),
    }),
  updateWellbeing: (input: {
    minor_mode?: boolean;
    daily_minutes?: number;
    quiet_start?: string;
    quiet_end?: string;
    guardian_name?: string;
    guardian_contact?: string;
    emergency_contact?: string;
    guardian_consent?: boolean;
  }) =>
    request<WellbeingStatus>('/api/wellbeing/settings', {
      method: 'PUT',
      ...jsonBody(input),
    }),
  analyticsSummary: (days = 30) =>
    request<AnalyticsSummary>(`/api/analytics/summary?days=${days}`),
  setAnalyticsEnabled: (enabled: boolean) =>
    request<{ enabled: boolean }>('/api/analytics/settings', {
      method: 'PUT',
      ...jsonBody({ enabled }),
    }),
  clearAnalytics: () =>
    request<{ deleted: number }>('/api/analytics/events', { method: 'DELETE' }),
  analyticsCsv: async (days = 30): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/analytics/export.csv?days=${days}`);
    await ensureOk(response);
    return { blob: await response.blob(), filename: 'avatar-analytics.csv' };
  },
  verifyArtifact: async (file: File): Promise<VerifyResult> => {
    const form = new FormData();
    form.append('file', file, file.name);
    const response = await fetch('/api/verify', { method: 'POST', body: form });
    await ensureOk(response);
    return (await response.json()) as VerifyResult;
  },
  verifyMedia: async (file: File): Promise<VerifyMediaResult> => {
    const form = new FormData();
    form.append('file', file, file.name);
    const response = await fetch('/api/verify/media', { method: 'POST', body: form });
    await ensureOk(response);
    return (await response.json()) as VerifyMediaResult;
  },
};
