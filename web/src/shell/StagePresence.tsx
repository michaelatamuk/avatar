import { CompanionFace } from '../components/CompanionFace';
import { initials } from '../format';
import type { ModeName } from '../types';
import { Icon, type IconName } from '../ui/Icon';

const MODE_ICONS: Record<string, IconName> = {
  companion: 'sparkles',
  coach: 'masks',
  presenter: 'play',
  assistant: 'book',
};

export type PresenceState = 'idle' | 'thinking' | 'speaking' | 'listening';

export interface StagePresenceProps {
  name: string;
  roleLabel: string;
  mode: ModeName;
  photoUrl?: string | null;
  size?: 'hero' | 'stage' | 'panel' | 'mini';
  state?: PresenceState;
  kicker?: string;
  className?: string;
}

/**
 * The visual heart of the Open Studio: a living, lit portrait arch for the active persona.
 * Decorative layers are hidden from assistive tech; the name, role and state stay semantic.
 */
export function StagePresence({
  name,
  roleLabel,
  mode,
  photoUrl,
  size = 'stage',
  state = 'idle',
  kicker = 'In the studio',
  className = '',
}: StagePresenceProps) {
  const emblemIcon = MODE_ICONS[mode] ?? 'sparkles';
  return (
    <div
      className={`stage-presence stage-presence-${size} is-${state} tone-${mode} ${className}`.trim()}
    >
      <div className="stage-presence-grid" aria-hidden="true" />
      <div className="stage-presence-beam" aria-hidden="true" />
      <div className="stage-presence-aura" aria-hidden="true" />
      <div className="stage-presence-orbit stage-presence-orbit-a" aria-hidden="true" />
      <div className="stage-presence-orbit stage-presence-orbit-b" aria-hidden="true" />
      <span className="stage-spark stage-spark-a" aria-hidden="true">
        <Icon name="sparkles" size={16} />
      </span>
      <span className="stage-spark stage-spark-b" aria-hidden="true">
        <Icon name="sparkles" size={12} />
      </span>
      <span className="stage-spark stage-spark-c" aria-hidden="true">
        <Icon name="wave" size={14} />
      </span>

      <div className="stage-presence-frame">
        {photoUrl ? (
          <img className="stage-presence-photo" src={photoUrl} alt={`${name} portrait`} />
        ) : mode === 'companion' ? (
          <CompanionFace name={name} />
        ) : (
          <div className={`stage-presence-emblem mode-${mode}`} aria-hidden="true">
            <span className="stage-presence-emblem-ring" />
            <span className="stage-presence-emblem-glyph">{initials(name)}</span>
            <span className="stage-presence-emblem-icon">
              <Icon name={emblemIcon} size={22} />
            </span>
          </div>
        )}
      </div>

      <div className="stage-presence-footer">
        <div className="stage-presence-copy">
          <span className="stage-presence-kicker">{kicker}</span>
          <h2 className="stage-presence-name">{name}</h2>
          <span className="stage-presence-role">{roleLabel}</span>
        </div>
        <div className="stage-presence-wave" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
    </div>
  );
}
