import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { PresenterModal } from '../App';
import { installFetchMock, type FetchMock } from '../test/fetchMock';
import { makePersona } from '../test/fixtures';
import { renderWithProviders } from '../test/render';

const lyra = makePersona({
  id: 'persona-lyra',
  name: 'Lyra',
  tagline: 'Presenter and video scripts',
  mode: 'presenter',
  photo_url: '/favicon.svg',
});

function installPresenterMock(): FetchMock {
  return installFetchMock([
    {
      path: '/api/presenter/styles',
      body: { styles: [{ id: 'neutral', name: 'Clear & natural', description: '' }] },
    },
    { path: '/api/presenter/jobs', body: [] },
    {
      path: '/api/presenter/scripts',
      body: [
        {
          id: 'script-1',
          persona_id: 'persona-lyra',
          title: 'Weekly update script',
          script: 'Hello from a saved script.',
          style: 'neutral',
          language: 'en',
          voice_id: 'default',
          created_at: '2026-01-15T10:00:00Z',
        },
      ],
    },
    {
      method: 'POST',
      path: '/api/presenter/scripts',
      body: {
        id: 'script-2',
        persona_id: 'persona-lyra',
        title: 'Saved draft',
        script: 'Hello from a saved script.',
        style: 'neutral',
        language: 'en',
        voice_id: 'default',
        created_at: '2026-01-15T10:05:00Z',
      },
    },
    {
      path: '/api/presenter/brand',
      body: {
        enabled: false,
        brand_name: '',
        tagline: '',
        accent_color: '#8FE3C8',
        overlay_available: true,
      },
    },
  ]);
}

describe('PresenterModal', () => {
  it('loads persisted saved scripts and offers template defaults', async () => {
    const fetchMock = installPresenterMock();
    try {
      const { user } = renderWithProviders(
        <PresenterModal
          persona={lyra}
          voices={[]}
          initialVoiceId="default"
          initialText=""
          renderAvailable={false}
          setupHint="The video renderer is not connected."
          onClose={vi.fn()}
        />,
      );
      expect(await screen.findByText('Weekly update script')).toBeInTheDocument();
      expect(screen.getByText(/Video rendering isn't set up yet/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save script' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Generate video' })).not.toBeInTheDocument();

      await user.click(
        within(screen.getByRole('group', { name: 'Presenter templates' })).getByRole('button', {
          name: /Course intro/,
        }),
      );
      expect((screen.getByLabelText('Script or brief') as HTMLTextAreaElement).value).toContain(
        'Welcome to the course',
      );
      expect(screen.getByLabelText('Frame')).toHaveValue('16:9');
      expect(screen.getByLabelText('Captions')).toHaveValue('burned');

      await user.click(screen.getByRole('button', { name: 'Load' }));
      expect(screen.getByLabelText('Script or brief')).toHaveValue('Hello from a saved script.');
      await user.click(screen.getByRole('button', { name: 'Save script' }));
      expect(fetchMock.calls.some((call) => call.method === 'POST' && call.url === '/api/presenter/scripts')).toBe(
        true,
      );
    } finally {
      fetchMock.restore();
    }
  });
});
