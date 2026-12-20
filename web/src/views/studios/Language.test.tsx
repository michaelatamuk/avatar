import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { LanguageStudio } from './LanguageStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const phrase = {
  id: 'lnp-1',
  order: 1,
  source: 'Good morning',
  target: 'Buenos días',
  note: 'greeting',
};

const deck = {
  id: 'lng-1',
  title: 'Travel Spanish',
  language: 'es',
  language_title: 'Spanish',
  level: 'beginner',
  phrases: [phrase],
  label: 'Local phrasebook',
  note: 'Local-only phrasebook: phrases are written by you.',
  created_at: NOW,
  updated_at: NOW,
  page_url: '/api/language/decks/lng-1/page',
  export_url: '/api/language/decks/lng-1/export?format=html',
};

describe('Language Studio', () => {
  it('creates a deck, reveals a phrase translation and links the phrasebook', async () => {
    const narratedPhrase = {
      ...phrase,
      narration_ready: true,
      narration_url: '/api/language/decks/lng-1/phrases/lnp-1/narration',
      narration_note: 'Synthetic speech generated locally with TTS for this translation.',
      narration_label: 'Synthetic speech',
    };
    fetchMock = installFetchMock([
      {
        path: '/api/voices',
        body: {
          voices: [
            { id: 'voice-a', name: 'Voice A', languages: ['en'], clone: false },
            { id: 'voice-b', name: 'Voice B', languages: ['es'], clone: false },
          ],
          default_voice: 'voice-a',
        },
      },
      { path: '/api/language/decks', body: { decks: [] } },
      { method: 'POST', path: '/api/language/decks', status: 201, body: deck },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/phrases/lnp-1/narration',
        body: narratedPhrase,
      },
    ]);
    const { user } = renderWithProviders(<LanguageStudio />, {
      route: '/studios/language',
    });
    await screen.findByRole('heading', { name: 'Build a local phrasebook and flashcards' });
    await user.type(screen.getByLabelText('Deck title'), 'Travel Spanish');
    await user.selectOptions(screen.getByLabelText('Language'), 'es');
    await user.click(screen.getByRole('button', { name: 'Create deck' }));

    const board = await screen.findByRole('region', { name: 'Phrasebook' });
    expect(within(board).getByText('Good morning')).toBeInTheDocument();
    expect(within(board).getByRole('link', { name: 'Download phrasebook HTML' })).toHaveAttribute(
      'href',
      '/api/language/decks/lng-1/export?format=html',
    );
    expect(within(board).getByRole('link', { name: 'Download phrasebook PDF' })).toHaveAttribute(
      'href',
      '/api/language/decks/lng-1/export?format=pdf',
    );
    expect(within(board).getByRole('link', { name: 'Open flashcards' })).toHaveAttribute(
      'href',
      '/api/language/decks/lng-1/page',
    );
    expect(within(board).queryByText('Buenos días')).not.toBeInTheDocument();
    await user.click(within(board).getByRole('button', { name: 'Reveal translation' }));
    expect(within(board).getByRole('button', { name: 'Buenos días' })).toBeInTheDocument();
    expect(within(board).getByText('greeting')).toBeInTheDocument();

    const voiceSelect = within(board).getByLabelText('Pronunciation voice (local TTS)');
    await waitFor(() =>
      expect(within(voiceSelect).getByRole('option', { name: 'Voice B' })).toBeInTheDocument(),
    );
    await user.selectOptions(voiceSelect, 'voice-b');
    await user.click(within(board).getByRole('button', { name: 'Hear pronunciation' }));
    const audio = await within(board).findByLabelText('Pronunciation: Buenos días');
    expect(audio).toHaveAttribute('src', '/api/language/decks/lng-1/phrases/lnp-1/narration');
    expect(within(board).getAllByText(/Synthetic speech \(local TTS\)/).length).toBeGreaterThan(0);
    expect(within(board).getByText(/generated locally with TTS/)).toBeInTheDocument();
    const narrationCall = fetchMock.calls.find(
      (call) =>
        call.method === 'POST' &&
        call.url === '/api/language/decks/lng-1/phrases/lnp-1/narration',
    );
    expect(JSON.parse(String(narrationCall?.body))).toMatchObject({ voice_id: 'voice-b' });
  });
});
