import { Icon } from '../ui/Icon';
import { Avatar } from '../ui/primitives';
import type { Persona } from '../types';
import { personaDisplayName } from './personaRole';

export interface PersonaPickerProps {
  personas: Persona[];
  activePersonaId: string | null;
  onSelect: (personaId: string) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

/** Shared "Who's helping?" switcher: name + role are inseparable and switching is one click. */
export function PersonaPicker({
  personas,
  activePersonaId,
  onSelect,
  label = "Who's helping?",
  disabled = false,
  className = '',
}: PersonaPickerProps) {
  const active = personas.find((persona) => persona.id === activePersonaId) ?? null;
  const selectId = `persona-picker-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className={`ui-persona-picker ${className}`.trim()}>
      <label className="ui-persona-picker-label" htmlFor={selectId}>
        {label}
      </label>
      <div className="ui-persona-picker-control">
        {active && <Avatar name={active.name} src={active.photo_url} size={24} />}
        <select
          id={selectId}
          value={activePersonaId ?? ''}
          onChange={(event) => onSelect(event.target.value)}
          disabled={disabled || personas.length === 0}
        >
          {personas.map((persona) => (
            <option key={persona.id} value={persona.id}>
              {personaDisplayName(persona)}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size={16} />
      </div>
    </div>
  );
}
