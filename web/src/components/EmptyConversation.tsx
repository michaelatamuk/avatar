import type { ReactNode } from 'react';
import { personaDisplayName, personaRoleLabel } from '../shell/personaRole';
import type { CoachScenario, Persona } from '../types';

interface EmptyConversationProps {
  persona: Persona;
  roleLabel?: string;
  description?: string;
  suggestions: string[];
  scenarios: CoachScenario[];
  focusedScenarioId?: string | null;
  busy: boolean;
  demoNotice?: ReactNode;
  onStartScenario: (scenario: CoachScenario) => void;
  onSuggestion: (suggestion: string) => void;
  onAddDocuments: () => void;
}

export function EmptyConversation({
  persona,
  roleLabel,
  description,
  suggestions,
  scenarios,
  focusedScenarioId,
  busy,
  demoNotice,
  onStartScenario,
  onSuggestion,
  onAddDocuments,
}: EmptyConversationProps) {
  return (
    <div className="empty-state">
      {demoNotice}
      <p className="eyebrow">{roleLabel ? `${personaRoleLabel(persona)} · ${roleLabel}` : personaRoleLabel(persona)}</p>
      <h2>{description || `Start a conversation with ${personaDisplayName(persona)}.`}</h2>
      <p className="empty-privacy">
        Private to this machine — nothing is shared unless you choose to share it.
      </p>

      {persona.mode === 'coach' && scenarios.length > 0 && (
        <div className="scenario-grid" aria-label="Coach scenarios">
          {scenarios.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className={`scenario-card ${
                focusedScenarioId === scenario.id ? 'is-focused' : ''
              }`}
              onClick={() => onStartScenario(scenario)}
              disabled={busy}
            >
              <span className="scenario-card-head">
                <span className="scenario-title">{scenario.title}</span>
                <span className="scenario-level">{scenario.level}</span>
              </span>
              <span className="scenario-desc">{scenario.description}</span>
              <span className="scenario-criteria">
                {scenario.rubric.map((item) => item.label).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      )}

      {persona.mode === 'assistant' && (
        <div className="ask-empty-card" aria-label="Ask about your documents">
          <strong>Ask about your documents</strong>
          <p>
            Drop in the PDFs, notes or slides {persona.name} should know. Answers cite the files
            you add.
          </p>
          <div className="ask-empty-actions">
            <button type="button" className="primary-button" onClick={onAddDocuments}>
              Add documents
            </button>
            <button
              type="button"
              className="ghost-button"
              onClick={() => onSuggestion('What do my documents say?')}
            >
              Try a sample question
            </button>
          </div>
        </div>
      )}

      <div className="suggestions">
        {suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="suggestion"
            onClick={() => onSuggestion(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}
