import { request } from './http';

export interface ScanDocumentResult {
  filename: string;
  source: string;
  text: string;
  chars: number;
  words: number;
  tables: string[][];
  label: string;
  note: string;
  created_at?: string;
}

export function scanDocument(file: File): Promise<ScanDocumentResult> {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<ScanDocumentResult>('/api/scan/document', { method: 'POST', body: form });
}
