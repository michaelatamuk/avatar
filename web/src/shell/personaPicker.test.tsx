import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { CastSheet } from '../components/MobileSheets';
import { makePersona } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { MobileTopBar } from './MobileTopBar';
import { PersonaPicker } from './PersonaPicker';
import { Sidebar } from './Sidebar';
import { personaDisplayName, personaEnabledJobs, personaRoleLabel } from './personaRole';
import {
  PURPOSE_TEMPLATES,
  STARTER_TEMPLATE_EXAMPLES,
  findPurposeTemplate,
} from './personaTemplates';

const personas = [
  makePersona({ id: 'persona-vera', name: 'Vera', mode: 'coach' }),
  makePersona({ id: 'persona-atlas', name: 'Atlas', mode: 'assistant' }),
];

describe('persona role labels and PersonaPicker', () => {
  it('always pairs a persona name with a role label', () => {
    expect(personaRoleLabel(personas[0])).toBe('Speaking coach');
    expect(personaDisplayName(personas[1])).toBe('Atlas · Document guide');
    expect(personaRoleLabel({ mode: 'coach', role_label: 'Career coach' })).toBe('Career coach');
    expect(personaEnabledJobs(personas[1])).toContain('tools');
  });

  it('switches persona in one click and shows name · role options', async () => {
    const onSelect = vi.fn();
    const { user } = renderWithProviders(
      <PersonaPicker personas={personas} activePersonaId="persona-vera" onSelect={onSelect} />,
    );
    const select = screen.getByLabelText("Who's helping?");
    expect(select).toHaveValue('persona-vera');
    expect(screen.getByRole('option', { name: 'Vera · Speaking coach' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Atlas · Document guide' })).toBeInTheDocument();
    await user.selectOptions(select, 'persona-atlas');
    expect(onSelect).toHaveBeenCalledWith('persona-atlas');
  });

  it('maps purpose templates to role labels, default jobs and starter prompts', () => {
    const coach = findPurposeTemplate('speaking-coach')!;
    expect(coach.roleLabel).toBe('Speaking coach');
    expect(coach.defaultMode).toBe('coach');
    expect(coach.defaultJobs).toEqual(['practice', 'talk']);
    expect(coach.starterPrompt).toContain('speaking coach');
    expect(coach.suggestedVoice).toBeTruthy();
    expect(coach.suggestedLook).toBeTruthy();
    expect(PURPOSE_TEMPLATES.map((template) => template.id)).toContain('course-presenter');
    expect(PURPOSE_TEMPLATES.map((template) => template.id)).toContain('document-guide');
    expect(PURPOSE_TEMPLATES.map((template) => template.id)).toContain('companion');
    expect(STARTER_TEMPLATE_EXAMPLES.map((item) => item.name)).toEqual([
      'Nova',
      'Vera',
      'Atlas',
      'Lyra',
    ]);
  });

  it('never shows a persona control as a bare name without its role label', async () => {
    const { unmount } = renderWithProviders(
      <Sidebar personas={personas} activePersonaId="persona-vera" />,
    );
    expect(
      screen.getByRole('button', { name: 'Vera · Speaking coach' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atlas · Document guide' })).toBeInTheDocument();
    unmount();

    const topbar = renderWithProviders(
      <MobileTopBar title="Home" personas={personas} activePersonaId="persona-vera" />,
    );
    expect(
      screen.getByRole('button', { name: 'Switch persona and chats, current Vera · Speaking coach' }),
    ).toBeInTheDocument();
    await topbar.user.click(
      screen.getByRole('button', { name: 'Switch persona and chats, current Vera · Speaking coach' }),
    );
    expect(screen.getByRole('button', { name: 'Vera · Speaking coach' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atlas · Document guide' })).toBeInTheDocument();
    topbar.unmount();

    renderWithProviders(
      <CastSheet
        open
        onClose={() => undefined}
        personas={personas}
        activePersonaId="persona-vera"
        busy={false}
        onSelect={() => undefined}
        onNewPersona={() => undefined}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: "Who's helping?" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vera · Speaking coach' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Atlas · Document guide' })).toBeInTheDocument();
  });
});
