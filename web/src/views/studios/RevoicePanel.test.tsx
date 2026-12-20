import { afterEach, describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { RevoicePanel } from './RevoicePanel';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const clip = {
  id: 'rv-abc123',
  voice_id: 'narrator',
  audio_url: '/api/revoice/clips/rv-abc123',
  bytes: 12345,
  label: 'AI-generated revoice',
  note: 'Local speech-to-speech conversion through the local worker; labelled synthetic where presented.',
  created_at: '2026-01-15T10:00:00Z',
};

describe('Revoice panel', () => {
  it('requires consent, submits the clip and shows the audio player', async () => {
    let submitted: FormData | null = null;
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/revoice/clips',
        status: 201,
        body: (request: RecordedRequest) => {
          submitted = request.body as FormData;
          return clip;
        },
      },
    ]);
    const { user } = renderWithProviders(<RevoicePanel />, { route: '/studios/dub' });
    expect(screen.getByRole('heading', { name: 'Revoice a speech clip' })).toBeInTheDocument();
    const file = new File(['RIFFfake-wav'], 'speech.wav', { type: 'audio/wav' });
    await user.upload(screen.getByLabelText('Speech audio'), file);
    await user.type(screen.getByLabelText(/Target voice ID/), 'narrator');

    const submit = screen.getByRole('button', { name: 'Revoice speech' });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /consent to local voice conversion/i }));
    expect(submit).toBeEnabled();
    await user.click(submit);

    const player = await screen.findByLabelText('Revoiced speech');
    expect(player).toHaveAttribute('src', '/api/revoice/clips/rv-abc123');
    expect(screen.getByText('Voice: narrator')).toBeInTheDocument();
    expect(screen.getByText('AI-generated revoice')).toBeInTheDocument();
    expect(screen.getByText(clip.note)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download WAV' })).toHaveAttribute(
      'href',
      '/api/revoice/clips/rv-abc123',
    );
    expect(submitted).not.toBeNull();
    expect((submitted!.get('audio') as File).name).toBe('speech.wav');
    expect(submitted!.get('voice_id')).toBe('narrator');
    expect(submitted!.get('consent_confirmed')).toBe('true');
  });

  it('shows the worker-unavailable error inline', async () => {
    fetchMock = installFetchMock([
      {
        method: 'POST',
        path: '/api/revoice/clips',
        status: 503,
        body: {
          detail:
            'Speech voice conversion needs the local voice-conversion worker (Seed-VC/RVC); no fake output was created',
        },
      },
    ]);
    const { user } = renderWithProviders(<RevoicePanel />, { route: '/studios/dub' });
    const file = new File(['RIFFfake-wav'], 'speech.wav', { type: 'audio/wav' });
    await user.upload(screen.getByLabelText('Speech audio'), file);
    await user.click(screen.getByRole('checkbox', { name: /consent to local voice conversion/i }));
    await user.click(screen.getByRole('button', { name: 'Revoice speech' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /needs the local voice-conversion worker/,
    );
  });
});
