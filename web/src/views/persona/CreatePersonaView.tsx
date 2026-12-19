import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImportPersonaModal } from '../../components/ImportPersonaModal';
import { VoiceRecorder } from '../../components/VoiceRecorder';
import { JOB_LABELS } from '../../shell/personaRole';
import {
  PURPOSE_TEMPLATES,
  STARTER_TEMPLATE_EXAMPLES,
  type PurposeTemplate,
} from '../../shell/personaTemplates';
import { usePersonas } from '../../state/PersonasProvider';
import type { PersonaCreateInput } from '../../types';
import { Button } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';

export function buildPersonaInputFromTemplate(
  template: PurposeTemplate,
  name: string,
  language = 'auto',
): PersonaCreateInput {
  return {
    name: name.trim(),
    tagline: template.purpose,
    mode: template.defaultMode,
    language: language.trim() || 'auto',
    system_prompt: template.starterPrompt,
    role_label: template.roleLabel,
    purpose: template.purpose,
    default_jobs: template.defaultJobs,
  };
}

export function CreatePersonaView() {
  const navigate = useNavigate();
  const { createPersona, uploadPersonaPhoto, uploadPersonaVoice } = usePersonas();
  const { showToast } = useToast();
  const [template, setTemplate] = useState<PurposeTemplate | null>(null);
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('auto');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [voiceFile, setVoiceFile] = useState<{ blob: Blob; filename: string } | null>(null);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  if (!template) {
    return (
      <div className="create-persona-view">
        <header>
          <p className="eyebrow">New persona</p>
          <h1>What should your persona help you do?</h1>
          <p className="field-hint">
            Start from a starter template — it sets a role label, starter prompt and defaults you can
            change anytime. These are ideas, not a fixed cast; pick any persona for any job later.
          </p>
          <p className="starter-examples">
            Starter examples: {STARTER_TEMPLATE_EXAMPLES.map((item) => `${item.name} (${item.roleLabel})`).join(' · ')}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setImportOpen(true)}>
            Import a persona card
          </Button>
        </header>
        <div className="purpose-gallery">
          {PURPOSE_TEMPLATES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="purpose-card"
              onClick={() => setTemplate(item)}
            >
              <span className="eyebrow">{item.roleLabel}</span>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </button>
          ))}
        </div>
        {importOpen && (
          <ImportPersonaModal
            onClose={() => setImportOpen(false)}
            onImported={(persona) => {
              setImportOpen(false);
              showToast(`${persona.name} imported`, 'success');
              navigate(`/personas/${persona.id}`);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="create-persona-view">
      <header>
        <p className="eyebrow">Starter template · {template.roleLabel}</p>
        <h1>Make this persona yours</h1>
        <p className="field-hint">{template.purpose}</p>
        <p className="starter-template-meta">
          Jobs this template enables:{' '}
          {template.defaultJobs.map((job) => JOB_LABELS[job]).join(', ')}. Suggested voice:{' '}
          {template.suggestedVoice}. Suggested look: {template.suggestedLook}.
        </p>
      </header>
      <form
        className="persona-overview-card persona-settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          setSubmitting(true);
          setError(null);
          void (async () => {
            try {
              const created = await createPersona(
                buildPersonaInputFromTemplate(template, name, language),
              );
              if (photoFile) {
                await uploadPersonaPhoto(created.id, photoFile, photoFile.name || 'photo.jpg');
              }
              if (voiceFile) {
                await uploadPersonaVoice(created.id, voiceFile.blob, voiceConsent, voiceFile.filename);
              }
              showToast(`${created.name} is ready`, 'success');
              navigate(template.firstFlow);
            } catch (createError) {
              setError(
                createError instanceof Error ? createError.message : 'Could not create persona.',
              );
            } finally {
              setSubmitting(false);
            }
          })();
        }}
      >
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <label className="field">
          <span className="field-label">Name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder={template.id === 'speaking-coach' ? 'e.g. Vera' : 'Your persona name'}
            required
          />
        </label>
        <label className="field">
          <span className="field-label">Language</span>
          <input
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            maxLength={16}
            placeholder="auto, en, ru, zh"
          />
        </label>
        <label className="field">
          <span className="field-label">Photo (optional)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setPhotoFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <div className="field">
          <span className="field-label">Voice sample (optional)</span>
          <VoiceRecorder
            disabled={submitting}
            onRecorded={(blob, filename) => setVoiceFile({ blob, filename })}
          />
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={voiceConsent}
              onChange={(event) => setVoiceConsent(event.target.checked)}
              disabled={submitting}
            />
            <span>I confirm this is my own voice, or I have explicit permission to use it.</span>
          </label>
        </div>
        <div className="persona-action-row">
          <Button type="submit" disabled={submitting || !name.trim()}>
            {submitting ? 'Creating…' : `Create ${template.roleLabel.toLowerCase()}`}
          </Button>
          <Button variant="ghost" type="button" onClick={() => setTemplate(null)}>
            Back to purposes
          </Button>
        </div>
      </form>
    </div>
  );
}
