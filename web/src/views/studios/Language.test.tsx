import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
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
    let updateBody: Record<string, unknown> | null = null;
    let deckBody: Record<string, unknown> | null = null;
    let csvBody: Record<string, unknown> | null = null;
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
      {
        method: 'PUT',
        path: '/api/language/decks/lng-1',
        body: (request: RecordedRequest) => {
          deckBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...deck,
            title: 'Evening Spanish',
            language: 'pt',
            language_title: 'Portuguese',
            level: 'advanced',
            phrases: [{ ...phrase, source: 'Good evening', target: 'Buenas tardes', note: 'evening' }],
          };
        },
      },
      {
        method: 'POST',
        path: '/api/language/decks/lng-1/phrases/import-csv',
        body: (request: RecordedRequest) => {
          csvBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...deck,
            title: 'Evening Spanish',
            language: 'pt',
            language_title: 'Portuguese',
            level: 'advanced',
            phrases: [
              { ...phrase, source: 'Good evening', target: 'Buenas tardes', note: 'evening' },
              {
                id: 'lnp-2',
                order: 2,
                source: 'Good night',
                target: 'Buenas noches',
                note: 'evening',
              },
            ],
          };
        },
      },
      {
        method: 'PUT',
        path: '/api/language/decks/lng-1/phrases/lnp-1',
        body: (request: RecordedRequest) => {
          updateBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return {
            ...phrase,
            source: 'Good evening',
            target: 'Buenas tardes',
            note: 'evening',
            narration_ready: false,
            narration_url: '',
          };
        },
      },
    ]);
    const { user } = renderWithProviders(<LanguageStudio />, {
      route: '/studios/language',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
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
    expect(within(board).getByRole('link', { name: 'Download phrasebook CSV' })).toHaveAttribute(
      'href',
      '/api/language/decks/lng-1/export?format=csv',
    );
    expect(within(board).getByRole('link', { name: 'Download phrasebook JSON' })).toHaveAttribute(
      'href',
      '/api/language/decks/lng-1/export?format=json',
    );
    await user.click(within(board).getByRole('button', { name: 'Copy phrases' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Travel Spanish - phrases'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('1. Good morning - '));
    expect(
      await within(board).findByRole('button', { name: 'Phrases copied' }),
    ).toBeInTheDocument();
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
    expect(
      within(board).getByRole('link', { name: 'Download pronunciation WAV' }),
    ).toHaveAttribute('href', '/api/language/decks/lng-1/phrases/lnp-1/narration');
    expect(within(board).getAllByText(/Synthetic speech \(local TTS\)/).length).toBeGreaterThan(0);
    expect(within(board).getByText(/generated locally with TTS/)).toBeInTheDocument();
    const narrationCall = fetchMock.calls.find(
      (call) =>
        call.method === 'POST' &&
        call.url === '/api/language/decks/lng-1/phrases/lnp-1/narration',
    );
    expect(JSON.parse(String(narrationCall?.body))).toMatchObject({ voice_id: 'voice-b' });

    await user.click(within(board).getByRole('button', { name: 'Edit phrase' }));
    const sourceInput = within(board).getByLabelText('Edit source phrase');
    const targetInput = within(board).getByLabelText('Edit target phrase');
    const noteInput = within(board).getByLabelText('Edit note');
    expect(sourceInput).toHaveValue('Good morning');
    await user.clear(sourceInput);
    await user.type(sourceInput, 'Good evening');
    await user.clear(targetInput);
    await user.type(targetInput, 'Buenas tardes');
    await user.clear(noteInput);
    await user.type(noteInput, 'evening');
    await user.click(within(board).getByRole('button', { name: 'Save phrase' }));
    expect(await within(board).findByText('Good evening')).toBeInTheDocument();
    expect(updateBody).toEqual({
      source: 'Good evening',
      target: 'Buenas tardes',
      note: 'evening',
    });
    expect(within(board).getByRole('button', { name: 'Buenas tardes' })).toBeInTheDocument();
    expect(within(board).queryByLabelText(/Pronunciation:/)).not.toBeInTheDocument();

    await user.click(within(board).getByRole('button', { name: 'Edit deck' }));
    expect(within(board).getByLabelText('Deck title')).toHaveValue('Travel Spanish');
    expect(within(board).getByLabelText('Language')).toHaveValue('es');
    expect(within(board).getByLabelText('Level')).toHaveValue('beginner');
    await user.clear(within(board).getByLabelText('Deck title'));
    await user.type(within(board).getByLabelText('Deck title'), 'Evening Spanish');
    await user.selectOptions(within(board).getByLabelText('Language'), 'pt');
    await user.selectOptions(within(board).getByLabelText('Level'), 'advanced');
    await user.click(within(board).getByRole('button', { name: 'Save deck' }));
    expect(
      await within(board).findByRole('heading', { name: 'Evening Spanish' }),
    ).toBeInTheDocument();
    expect(deckBody).toEqual({
      title: 'Evening Spanish',
      language: 'pt',
      level: 'advanced',
    });

    const quiz = within(board).getByRole('region', { name: 'Phrase quiz' });
    await user.click(within(quiz).getByRole('button', { name: 'Start quiz' }));
    expect(within(quiz).getByText('Question 1 of 1 · Score 0')).toBeInTheDocument();
    const answerInput = within(quiz).getByLabelText('Your answer');
    await user.type(answerInput, 'Hola');
    await user.click(within(quiz).getByRole('button', { name: 'Check answer' }));
    expect(within(quiz).getByText('Not quite. Answer: Buenas tardes')).toBeInTheDocument();
    await user.click(within(quiz).getByRole('button', { name: 'Finish quiz' }));
    expect(within(quiz).getByText('You scored 0 of 1.')).toBeInTheDocument();
    await user.click(within(quiz).getByRole('button', { name: 'Restart quiz' }));
    await user.type(within(quiz).getByLabelText('Your answer'), 'Buenas tardes');
    await user.click(within(quiz).getByRole('button', { name: 'Check answer' }));
    expect(within(quiz).getByText('Correct!')).toBeInTheDocument();
    await user.click(within(quiz).getByRole('button', { name: 'Finish quiz' }));
    expect(within(quiz).getByText('You scored 1 of 1.')).toBeInTheDocument();

    const csvField = screen.getByLabelText('CSV phrases');
    await user.upload(
      screen.getByLabelText(/Choose CSV file/),
      new File(['source,target,note\nGood night,Buenas noches,evening'], 'phrases.csv', {
        type: 'text/csv',
      }),
    );
    await waitFor(() =>
      expect(csvField).toHaveValue('source,target,note\nGood night,Buenas noches,evening'),
    );
    await user.click(screen.getByRole('button', { name: 'Import CSV phrases' }));
    expect(await within(board).findByText('Good night')).toBeInTheDocument();
    expect(csvBody).toEqual({
      csv_text: 'source,target,note\nGood night,Buenas noches,evening',
    });

    const phraseFilter = screen.getByLabelText('Filter phrases');
    await user.type(phraseFilter, 'no such phrase');
    expect(within(board).getByText('No phrases match this filter.')).toBeInTheDocument();
    await user.clear(phraseFilter);
    await user.type(phraseFilter, 'Buenas noches');
    expect(within(board).getByText('Good night')).toBeInTheDocument();
    expect(within(board).queryByText('Buenas tardes')).not.toBeInTheDocument();
  });
});
