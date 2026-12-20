import type {
  ForgetReceipt,
  Persona,
  PersonaCreateInput,
  PersonaDataSummary,
  ProvenanceManifest,
} from '../types';
import { ensureOk, jsonBody, request } from './http';
import type { SculptModel } from './sculpt';

export function createPersonaFigurine(
  personaId: string,
  mode = 'turntable',
): Promise<SculptModel> {
  return request<SculptModel>(
    `/api/personas/${encodeURIComponent(personaId)}/figurine?mode=${encodeURIComponent(mode)}`,
    { method: 'POST' },
  );
}

export const personaApi = {
  personaTemplates: () =>
    request<Array<Record<string, unknown>>>('/api/persona-templates'),
  personas: () => request<Persona[]>('/api/personas'),
  createPersona: (input: PersonaCreateInput) =>
    request<Persona>('/api/personas', { method: 'POST', ...jsonBody(input) }),
  persona: (personaId: string) => request<Persona>(`/api/personas/${personaId}`),
  updatePersona: (personaId: string, patch: Partial<PersonaCreateInput>) =>
    request<Persona>(`/api/personas/${personaId}`, { method: 'PATCH', ...jsonBody(patch) }),
  uploadPersonaPhoto: async (personaId: string, file: File | Blob, filename = 'photo.jpg') => {
    const form = new FormData();
    form.append('photo', file, filename);
    return request<Persona>(`/api/personas/${personaId}/photo`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersonaPhoto: (personaId: string) =>
    request<Persona>(`/api/personas/${personaId}/photo`, { method: 'DELETE' }),
  deletePersona: (personaId: string) =>
    request<void>(`/api/personas/${personaId}`, { method: 'DELETE' }),
  exportPersona: async (
    personaId: string,
    includeMemories = true,
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(
      `/api/personas/${personaId}/export?include_memories=${includeMemories ? 'true' : 'false'}`,
    );
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'persona.json' };
  },
  importPersona: (card: unknown) =>
    request<Persona>('/api/personas/import', { method: 'POST', ...jsonBody(card) }),
  personaDataSummary: (personaId: string) =>
    request<PersonaDataSummary>(`/api/personas/${personaId}/data-summary`),
  forgetPersonaData: (personaId: string, scopes: string[]) =>
    request<ForgetReceipt>(`/api/personas/${personaId}/forget`, {
      method: 'POST',
      ...jsonBody({ scopes }),
    }),
  uploadPersonaVoice: async (personaId: string, file: File | Blob, consent: boolean, filename = 'voice.webm') => {
    const form = new FormData();
    form.append('voice_sample', file, filename);
    form.append('consent', consent ? 'true' : 'false');
    return request<Persona>(`/api/personas/${personaId}/voice`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersonaVoice: (personaId: string) =>
    request<void>(`/api/personas/${personaId}/voice`, { method: 'DELETE' }),
  personaProvenance: (personaId: string) =>
    request<ProvenanceManifest>(`/api/personas/${personaId}/provenance`),
  createPersonaFigurine,
};
