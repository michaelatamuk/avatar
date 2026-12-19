import { api } from '../../api';
import type { Persona, PersonaCreateInput, RenderJob } from '../../types';

export interface PhotoClipDeps {
  personas: Persona[];
  createPersona: (input: PersonaCreateInput) => Promise<Persona>;
  uploadPersonaPhoto: (
    personaId: string,
    file: File | Blob,
    filename?: string,
  ) => Promise<Persona>;
}

export interface PhotoClipInput {
  photo: File;
  line: string;
  voiceId: string;
  aspect: string;
  captionsOn: boolean;
}

/**
 * Photo-first clip: reuse or create the "My clip star" presenter persona, attach the photo and
 * queue a normal presenter render job. Returns the queued job so callers can open the result.
 */
export async function createPhotoClip(
  deps: PhotoClipDeps,
  input: PhotoClipInput,
): Promise<RenderJob> {
  let star = deps.personas.find((persona) => persona.name === 'My clip star');
  if (!star) {
    star = await deps.createPersona({
      name: 'My clip star',
      tagline: 'Made from my photo',
      mode: 'presenter',
      language: 'en',
      system_prompt: 'A friendly star made from my own photo.',
      voice_id: input.voiceId,
    });
  }
  await deps.uploadPersonaPhoto(star.id, input.photo, input.photo.name || 'photo.jpg');
  const script = input.line.trim();
  return api.createPresenterJob({
    persona_id: star.id,
    title: script.slice(0, 64),
    script,
    language: 'en',
    voice_id: input.voiceId || 'default',
    style: 'neutral',
    aspect: input.aspect,
    captions: input.captionsOn ? 'burned' : 'none',
  });
}
