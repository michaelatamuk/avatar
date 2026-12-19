import { useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImportPersonaModal } from '../../components/ImportPersonaModal';
import { VoiceRecorder } from '../../components/VoiceRecorder';
import { JOB_LABELS } from '../../shell/personaRole';
import { StagePresence } from '../../shell/StagePresence';
import {
  PURPOSE_TEMPLATES,
  STARTER_TEMPLATE_EXAMPLES,
  type PurposeTemplate,
} from '../../shell/personaTemplates';
import { usePersonas } from '../../state/PersonasProvider';
import type { PersonaCreateInput } from '../../types';
import { Icon, type IconName } from '../../ui/Icon';
import { Button } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';

const PURPOSE_ICONS: Record<string, IconName> = {
  companion: 'sparkles',
  coach: 'masks',
  presenter: 'play',
  assistant: 'book',
};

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
    enabled_jobs: template.defaultJobs,
    tools_enabled: template.defaultJobs.includes('tools'),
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
      <div className="create-persona-view create-atelier">
        <header className="create-hero">
          <p className="stage-kicker">
            <span className="stage-kicker-dot" aria-hidden="true" />
            The Casting Room
            <span className="stage-kicker-muted">new persona</span>
          </p>
          <h1>Who do you want to bring to life?</h1>
          <p className="field-hint">
            Pick a ready-made character or a working role ? each one sets a starter prompt, voice ideas and defaults you can change anytime. Every persona can take any job later.
          </p>
          <p className="starter-examples">
            Starter examples: {STARTER_TEMPLATE_EXAMPLES.map((item) => `${item.name} (${item.roleLabel})`).join(' · ')}
          </p>
          <Button variant="ghost" size="sm" onClick={() => setImportOpen(true)}>
            Import a persona card
          </Button>
        </header>
        <div className="purpose-gallery">
          {PURPOSE_TEMPLATES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={`purpose-card tone-${item.defaultMode}`}
              data-template={item.id}
              style={{ '--card-index': index } as CSSProperties}
              onClick={() => setTemplate(item)}
            >
              <span className="purpose-card-glow" aria-hidden="true" />
              <span className="purpose-sigil" aria-hidden="true">
                <Icon name={PURPOSE_ICONS[item.defaultMode] ?? 'sparkles'} size={24} />
              </span>
              <span className="eyebrow">{item.roleLabel}</span>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
              <span className="purpose-card-enter" aria-hidden="true">
                Cast this character <Icon name="arrowRight" size={14} />
              </span>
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
    <div className="create-persona-view create-atelier create-atelier-step">
      <header className="create-hero">
        <p className="stage-kicker">
          <span className="stage-kicker-dot" aria-hidden="true" />
          Starter template
          <span className="stage-kicker-muted">{template.roleLabel}</span>
        </p>
        <h1>Make this persona yours</h1>
        <p className="field-hint">{template.purpose}</p>
      </header>
      <div className="create-atelier-grid">
        <aside className="create-atelier-preview" aria-label="Persona preview">
          <StagePresence
            name={name.trim() || 'New persona'}
            roleLabel={template.roleLabel}
            mode={template.defaultMode}
            size="panel"
            kicker="On stage soon"
          />
          <div className="create-preview-notes">
            <p className="starter-template-meta">
              Jobs this template enables:{' '}
              {template.defaultJobs.map((job) => JOB_LABELS[job]).join(', ')}.
            </p>
            <p className="field-hint">
              Suggested voice: {template.suggestedVoice}. Suggested look: {template.suggestedLook}.
            </p>
          </div>
        </aside>
        <form
          className="persona-overview-card persona-settings-form create-form"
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
    </div>
  );
}
