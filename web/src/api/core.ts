import type {
  AuthStatus,
  AuthUser,
  Meta,
} from '../types';
import { ensureOk, jsonBody, request } from './http';

export const coreApi = {
  meta: () => request<Meta>('/api/meta'),
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  authRegister: (username: string, password: string) =>
    request<AuthUser>('/api/auth/register', {
      method: 'POST',
      ...jsonBody({ username, password }),
    }),
  authLogin: (username: string, password: string) =>
    request<AuthUser>('/api/auth/login', { method: 'POST', ...jsonBody({ username, password }) }),
  authLogout: () => request<{ status: string }>('/api/auth/logout', { method: 'POST' }),
  exportDataArchive: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/export');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'avatar-data-archive.zip' };
  },
  downloadDataBackup: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/backup');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'avatar-backup.zip' };
  },
  restoreDataBackup: (file: File, force: boolean) => {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('force', force ? 'true' : 'false');
    return request<{ home: string; restored_files: number; previous_home: string | null }>(
      '/api/data/restore',
      { method: 'POST', body: form },
    );
  },
  deletionReport: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/deletion-report');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? 'avatar-deletion-report.json',
    };
  },
};
