import { request } from './http';
import type { ScanDocumentResult } from './scan';
import type { VerifyMediaResult } from './trust';

export interface ProvenanceScanSuggestion {
  title: string;
  source: string;
  notes: string;
  excerpt: string;
  scan: ScanDocumentResult;
  label: string;
  note: string;
  created: boolean;
}

export interface ProvenanceStatus {
  id: string;
  title: string;
}

export interface MediaDeskRecord {
  id: string;
  title: string;
  creator: string;
  source: string;
  licence: string;
  disclosure_status: string;
  disclosure_title: string;
  notes: string;
  original_filename: string;
  media_type: string;
  bytes: number;
  sha256: string;
  created_at: string;
  updated_at: string;
  label: string;
  note: string;
  scan?: ScanDocumentResult | null;
  excerpt?: string;
  media_verify?: VerifyMediaResult | null;
  media_error?: string | null;
  verified_at?: string;
  file_url: string;
  page_url: string;
  export_url: string;
}

export interface MediaDeskInfo {
  statuses: ProvenanceStatus[];
  label: string;
  local_only: boolean;
  c2pa_signed: boolean;
  note: string;
}

export interface ProvenanceVerification {
  record_id: string;
  file_present: boolean;
  matches: boolean;
  expected_sha256: string;
  actual_sha256: string;
  media_verify?: VerifyMediaResult | null;
  media_error?: string | null;
  verified_at?: string;
  note: string;
}

export function verifyProvenanceRecord(recordId: string): Promise<ProvenanceVerification> {
  return request<ProvenanceVerification>(
    `/api/provenance/records/${encodeURIComponent(recordId)}/verify`,
    { method: 'POST' },
  );
}

export function scanProvenanceDocument(file: File): Promise<ProvenanceScanSuggestion> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<ProvenanceScanSuggestion>('/api/provenance/scan', {
    method: 'POST',
    body: form,
  });
}

export function createProvenanceRecordFromScan(file: File): Promise<MediaDeskRecord> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<MediaDeskRecord>('/api/provenance/records/from-scan', {
    method: 'POST',
    body: form,
  });
}

export function provenanceInfo(): Promise<MediaDeskInfo> {
  return request<MediaDeskInfo>('/api/provenance/info');
}

export function provenanceRecords(): Promise<{ records: MediaDeskRecord[] }> {
  return request<{ records: MediaDeskRecord[] }>('/api/provenance/records');
}

export function createProvenanceRecord(input: {
  file: File;
  title?: string;
  creator?: string;
  source?: string;
  licence?: string;
  disclosureStatus?: string;
  notes?: string;
}): Promise<MediaDeskRecord> {
  const form = new FormData();
  form.append('file', input.file, input.file.name);
  form.append('title', input.title ?? '');
  form.append('creator', input.creator ?? '');
  form.append('source', input.source ?? '');
  form.append('licence', input.licence ?? '');
  form.append('disclosure_status', input.disclosureStatus ?? 'unknown');
  form.append('notes', input.notes ?? '');
  return request<MediaDeskRecord>('/api/provenance/records', { method: 'POST', body: form });
}

export function updateProvenanceRecord(
  recordId: string,
  input: {
    title?: string;
    creator?: string;
    source?: string;
    licence?: string;
    disclosureStatus?: string;
    notes?: string;
  },
): Promise<MediaDeskRecord> {
  return request<MediaDeskRecord>(
    `/api/provenance/records/${encodeURIComponent(recordId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        creator: input.creator,
        source: input.source,
        licence: input.licence,
        disclosure_status: input.disclosureStatus,
        notes: input.notes,
      }),
    },
  );
}

export function deleteProvenanceRecord(recordId: string): Promise<void> {
  return request<void>(`/api/provenance/records/${encodeURIComponent(recordId)}`, {
    method: 'DELETE',
  });
}
