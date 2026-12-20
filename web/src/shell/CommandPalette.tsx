import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../routes';
import {
  STUDIO_CATALOG,
  studioCategoryById,
} from '../views/studios/studioCatalog';
import type { Persona } from '../types';
import { Modal } from '../ui/Modal';
import { personaDisplayName } from './personaRole';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  personas?: Persona[];
  onSelectPersona?: (personaId: string) => void;
  onToggleCalm?: () => void;
  onOpenPrivacy?: () => void;
}

export function CommandPalette({
  open,
  onClose,
  personas = [],
  onSelectPersona,
  onToggleCalm,
  onOpenPrivacy,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<PaletteCommand[]>(() => {
    const go = (to: string) => () => navigate(to);
    return [
      {
        id: 'nav-home',
        label: 'Go to Home',
        hint: 'Navigate',
        keywords: 'start dashboard',
        run: go(ROUTES.home),
      },
      {
        id: 'nav-apps',
        label: 'Browse all apps',
        hint: 'Navigate',
        keywords: 'apps hub catalog all modes',
        run: go(ROUTES.apps),
      },
      {
        id: 'action-photo-clip',
        label: 'Make a clip from my photo',
        hint: 'Action',
        keywords: 'photo picture lip sync quick talking clip',
        run: go(ROUTES.presentQuick),
      },
      {
        id: 'nav-personas',
        label: 'Open Personas & Casting Room',
        hint: 'App · Characters',
        keywords: 'persona character casting photo voice memory roles',
        run: go('/personas/new'),
      },
      {
        id: 'nav-practice',
        label: 'Go to Practice',
        hint: 'Navigate',
        keywords: 'coach rehearse',
        run: go(ROUTES.practice),
      },
      {
        id: 'nav-imagine',
        label: 'Go to Imagine',
        hint: 'Navigate',
        keywords: 'generate image picture art draw local',
        run: go(ROUTES.imagine),
      },
      {
        id: 'action-imagine',
        label: 'Imagine a picture',
        hint: 'Action',
        keywords: 'new image photo local generate',
        run: go(ROUTES.imagine),
      },
      {
        id: 'nav-animate',
        label: 'Go to Animate',
        hint: 'Navigate',
        keywords: 'video motion photo move living portrait loop',
        run: go(ROUTES.animate),
      },
      {
        id: 'action-animate',
        label: 'Animate a photo',
        hint: 'Action',
        keywords: 'new video motion local living portrait',
        run: go(ROUTES.animate),
      },
      {
        id: 'nav-look',
        label: 'Go to Look',
        hint: 'Navigate',
        keywords: 'vision see picture image describe local',
        run: go(ROUTES.look),
      },
      {
        id: 'action-look',
        label: 'Look at a photo',
        hint: 'Action',
        keywords: 'new vision see describe picture image local',
        run: go(ROUTES.look),
      },
      {
        id: 'nav-sing',
        label: 'Go to Sing',
        hint: 'Navigate',
        keywords: 'song music lyrics vocals sing local',
        run: go(ROUTES.sing),
      },
      {
        id: 'action-sing',
        label: 'Sing a song',
        hint: 'Action',
        keywords: 'new song music lyrics vocals sing local',
        run: go(ROUTES.sing),
      },
      {
        id: 'nav-sound',
        label: 'Go to Sound',
        hint: 'App · Music & sound',
        keywords: 'sound effects sfx ambience rain wind footsteps chime',
        run: go(ROUTES.sound),
      },
      {
        id: 'tool-enhance',
        label: 'Open Enhance',
        hint: 'Other tool · Visual',
        keywords: 'upscale restore sharpen photo enhance',
        run: go(ROUTES.enhance),
      },
      {
        id: 'tool-cutout',
        label: 'Open Cutout',
        hint: 'Other tool · Visual',
        keywords: 'background remove cutout transparent png',
        run: go(ROUTES.cutout),
      },
      {
        id: 'tool-clean',
        label: 'Open Clean',
        hint: 'Other tool · Audio',
        keywords: 'denoise noise audio clean vocal instrumental separation',
        run: go(ROUTES.clean),
      },
      {
        id: 'tool-sculpt',
        label: 'Open Sculpt',
        hint: 'Other tool · 3D',
        keywords: 'sculpt 3d turntable glb triposr model photo',
        run: go(ROUTES.sculpt),
      },
      {
        id: 'nav-present',
        label: 'Go to Present',
        hint: 'Navigate',
        keywords: 'video clip talking head',
        run: go(ROUTES.present),
      },
      {
        id: 'nav-ask',
        label: 'Go to Ask',
        hint: 'Navigate',
        keywords: 'documents knowledge',
        run: go(ROUTES.ask),
      },
      {
        id: 'nav-studios',
        label: 'Go to Studios',
        hint: 'Navigate',
        keywords: 'memoir storybook docent',
        run: go(ROUTES.studios),
      },
      ...STUDIO_CATALOG.filter((studio) => studio.status === 'available' && studio.to).map(
        (studio) => ({
          id: `studio-${studio.id}`,
          label: `Open ${studio.title}`,
          hint: `Studio · ${studioCategoryById(studio.category).title}`,
          keywords: `${studio.headline ?? ''} ${studio.description} ${studio.keywords ?? ''}`,
          run: go(studio.to as string),
        }),
      ),
      {
        id: 'nav-library',
        label: 'Go to Library',
        hint: 'Navigate',
        keywords: 'clips chats answers shares',
        run: go(ROUTES.library),
      },
      {
        id: 'action-practice',
        label: 'Start a practice',
        hint: 'Action',
        keywords: 'new rehearse',
        run: go(ROUTES.practice),
      },
      {
        id: 'action-clip',
        label: 'New clip',
        hint: 'Action',
        keywords: 'present video script',
        run: go(ROUTES.presentNew),
      },
      {
        id: 'action-ask',
        label: 'Ask my documents',
        hint: 'Action',
        keywords: 'question files',
        run: go(ROUTES.ask),
      },
      {
        id: 'settings-privacy',
        label: 'Go to Data & privacy',
        hint: 'Settings',
        keywords: 'privacy forget data export',
        run: () => {
          if (onOpenPrivacy) onOpenPrivacy();
          else navigate(ROUTES.settings('data-privacy'));
        },
      },
      ...(onToggleCalm
        ? [
            {
              id: 'action-calm',
              label: 'Toggle Calm mode',
              hint: 'Action',
              keywords: 'reduce motion hide avatar',
              run: onToggleCalm,
            },
          ]
        : []),
      ...personas.map((persona) => ({
        id: `persona-${persona.id}`,
        label: `Open ${personaDisplayName(persona)}`,
        hint: 'Persona',
        keywords: `${persona.tagline} ${persona.mode}`,
        run: () => {
          if (onSelectPersona) onSelectPersona(persona.id);
          else navigate(ROUTES.persona(persona.id));
        },
      })),
    ];
  }, [navigate, onOpenPrivacy, onSelectPersona, onToggleCalm, personas]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return commands;
    return commands.filter((command) =>
      `${command.label} ${command.keywords ?? ''}`.toLowerCase().includes(needle),
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function execute(command: PaletteCommand | undefined) {
    if (!command) return;
    onClose();
    command.run();
  }

  return (
    <Modal open={open} titleId="command-palette-title" className="ui-palette" onClose={onClose}>
      <h2 id="command-palette-title" className="ui-sr-only">
        Command palette
      </h2>
      <input
        ref={inputRef}
        className="ui-palette-input"
        type="search"
        value={query}
        placeholder="Search pages, actions and personas…"
        aria-label="Search commands"
        aria-controls="command-palette-list"
        aria-activedescendant={
          filtered[activeIndex] ? `command-${filtered[activeIndex].id}` : undefined
        }
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (filtered.length > 0) setActiveIndex((index) => (index + 1) % filtered.length);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (filtered.length > 0) {
              setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
            }
          } else if (event.key === 'Enter') {
            event.preventDefault();
            execute(filtered[activeIndex]);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
      />
      <ul id="command-palette-list" className="ui-palette-list" role="listbox" aria-label="Commands">
        {filtered.length === 0 ? (
          <li className="ui-field-hint">No matching commands.</li>
        ) : (
          filtered.map((command, index) => (
            <li key={command.id}>
              <button
                id={`command-${command.id}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className="ui-palette-option"
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => execute(command)}
              >
                <span>{command.label}</span>
                {command.hint && <span className="ui-field-hint">{command.hint}</span>}
              </button>
            </li>
          ))
        )}
      </ul>
    </Modal>
  );
}
