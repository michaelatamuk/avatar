import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ArchiveStudio } from './ArchiveStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const info = {
  modes: [
    { id: 'restore', title: 'Sharpen & restore', description: 'Soften noise and sharpen.' },
    { id: 'upscale2', title: 'Upscale ×2', description: 'Double the resolution.' },
  ],
  label: 'Real photo',
  restore_labels: ['Local restore', 'AI-assisted restore'],
  local_only: true,
  note: 'Family Archive keeps the original photo untouched.',
};

const entry = {
  id: 'arc-1',
  title: "Grandmother's garden",
  caption: "Grandmother's garden",
  date_label: 'Summer 1968',
  people: 'Grandmother, Uncle Tom',
  memory: 'We picked berries behind the old fence.',
  width: 80,
  height: 60,
  restored: false,
  restored_mode: '',
  restored_mode_title: '',
  restored_width: 0,
  restored_height: 0,
  restored_generator: '',
  restored_model: '',
  restored_label: '',
  restored_note: '',
  restored_at: '',
  created_at: NOW,
  original_url: '/api/archive/entries/arc-1/original',
  restored_url: '',
  label: 'Real photo',
  note: 'Original photo is preserved untouched.',
};

describe('Family Archive Studio', () => {
  it('adds a photo, restores it locally with labels and links slideshow exports', async () => {
    let createForm: FormData | null = null;
    let restoreBody: Record<string, unknown> | null = null;
    let editBody: Record<string, unknown> | null = null;
    let voiceBody: Record<string, unknown> | null = null;
    let livingCalled = false;
    const restoredEntry = {
      ...entry,
      restored: true,
      restored_mode: 'upscale2',
      restored_mode_title: 'Upscale ×2',
      restored_width: 160,
      restored_height: 120,
      restored_generator: 'local-demo',
      restored_model: 'local-demo',
      restored_label: 'Local restore',
      restored_note: 'Basic local enhance (Lanczos resampling and sharpening).',
      restored_at: NOW,
      restored_url: '/api/archive/entries/arc-1/restored',
    };
    let current: Record<string, unknown> = entry;
    fetchMock = installFetchMock([
      { path: '/api/archive/info', body: info },
      { path: '/api/archive/entries', body: { entries: [] } },
      {
        method: 'POST',
        path: '/api/archive/entries',
        status: 201,
        body: (request: RecordedRequest) => {
          createForm = request.body as FormData;
          current = entry;
          return current;
        },
      },
      {
        method: 'PUT',
        path: '/api/archive/entries/arc-1',
        body: (request: RecordedRequest) => {
          editBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          current = {
            ...restoredEntry,
            caption: 'Summer garden',
            title: 'Summer garden',
            date_label: 'Summer 1969',
            people: 'Grandmother',
            memory: 'We picked berries behind the new fence.',
          };
          return current;
        },
      },
      {
        method: 'POST',
        path: '/api/archive/entries/arc-1/restore',
        body: (request: RecordedRequest) => {
          restoreBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          current = restoredEntry;
          return current;
        },
      },
      {
        method: 'POST',
        path: '/api/archive/entries/arc-1/voice',
        body: (request: RecordedRequest) => {
          voiceBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          current = {
            ...current,
            voice_ready: true,
            voice_url: '/api/archive/entries/arc-1/voice',
            voice_label: 'Synthetic narration',
            voice_note:
              'Synthetic voice memory generated locally with TTS from this photo\'s memory text.',
            voice_text: voiceBody.text,
            voice_bytes: 2048,
          };
          return current;
        },
      },
      {
        method: 'POST',
        path: '/api/archive/entries/arc-1/living-portrait',
        body: () => {
          livingCalled = true;
          current = {
            ...current,
            living_ready: true,
            living_url: '/api/animate/videos/vid-1',
            living_generator: 'local-demo',
            living_label: 'AI-generated living portrait',
            living_note: 'Local living portrait made from the original photo.',
            living_video_id: 'vid-1',
          };
          return current;
        },
      },
    ]);
    const { user } = renderWithProviders(<ArchiveStudio />, {
      route: '/studios/archive',
    });
    await screen.findByRole('heading', { name: 'Keep family photos and restore them locally' });
    const file = new File(['fake-png'], 'garden.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Photo'), file);
    await user.type(screen.getByLabelText('Caption'), "Grandmother's garden");
    await user.type(screen.getByLabelText('Date'), 'Summer 1968');
    await user.type(screen.getByLabelText('People'), 'Grandmother, Uncle Tom');
    await user.type(screen.getByLabelText('Memory or story'), 'We picked berries behind the old fence.');
    await user.click(screen.getByRole('button', { name: 'Add to archive' }));

    const preview = await screen.findByRole('region', { name: 'Archive preview' });
    expect(within(preview).getByRole('heading', { name: "Grandmother's garden" })).toBeInTheDocument();
    expect(within(preview).getByRole('img', { name: "Original photo: Grandmother's garden" })).toHaveAttribute(
      'src',
      '/api/archive/entries/arc-1/original',
    );
    expect(createForm).not.toBeNull();
    expect(createForm!.get('caption')).toBe("Grandmother's garden");
    expect(createForm!.get('date_label')).toBe('Summer 1968');
    expect(createForm!.get('people')).toBe('Grandmother, Uncle Tom');
    expect((createForm!.get('image') as File).name).toBe('garden.png');

    expect(screen.getByRole('link', { name: 'Export slideshow HTML' })).toHaveAttribute(
      'href',
      '/api/archive/slideshow?format=html',
    );
    expect(screen.getByRole('link', { name: 'Export slideshow PDF' })).toHaveAttribute(
      'href',
      '/api/archive/slideshow?format=pdf',
    );
    expect(screen.getByRole('link', { name: 'Export archive JSON' })).toHaveAttribute(
      'href',
      '/api/archive/export?format=json',
    );
    expect(screen.getByRole('link', { name: 'Export archive CSV' })).toHaveAttribute(
      'href',
      '/api/archive/export?format=csv',
    );

    await user.selectOptions(screen.getByLabelText(/Restore mode/), 'upscale2');
    await user.click(screen.getByRole('button', { name: 'Restore photo' }));
    expect(await screen.findByRole('img', { name: "Restored photo: Grandmother's garden" })).toHaveAttribute(
      'src',
      '/api/archive/entries/arc-1/restored',
    );
    expect(restoreBody).toEqual({ mode: 'upscale2' });
    expect(screen.getAllByText('Local restore').length).toBeGreaterThan(0);
    expect(within(preview).getByText(/Upscale ×2/)).toBeInTheDocument();
    expect(screen.getByText(/Basic local enhance/)).toBeInTheDocument();

    const restoreRegion = screen.getByRole('region', { name: 'Restore and export' });
    const voiceArea = within(restoreRegion).getByRole('region', { name: 'Voice memory' });
    expect(within(voiceArea).getByLabelText('Voice memory text')).toHaveValue(
      'We picked berries behind the old fence.',
    );
    await user.clear(within(voiceArea).getByLabelText('Voice memory text'));
    await user.type(
      within(voiceArea).getByLabelText('Voice memory text'),
      'A summer memory in Grandma\'s garden.',
    );
    await user.click(
      within(voiceArea).getByRole('button', { name: 'Make synthetic voice memory' }),
    );
    const audio = await within(voiceArea).findByLabelText('Synthetic narration');
    expect(audio).toHaveAttribute('src', '/api/archive/entries/arc-1/voice');
    expect(audio.tagName).toBe('AUDIO');
    expect(voiceBody).toEqual({ text: 'A summer memory in Grandma\'s garden.' });
    expect(
      within(voiceArea).getByText(/Synthetic voice memory generated locally/),
    ).toBeInTheDocument();

    await user.click(within(voiceArea).getByRole('button', { name: 'Make living portrait' }));
    const video = await within(voiceArea).findByText('AI-generated living portrait');
    expect(video).toBeInTheDocument();
    expect(livingCalled).toBe(true);
    const livingVideo = restoreRegion.querySelector('video');
    expect(livingVideo).toHaveAttribute('src', '/api/animate/videos/vid-1');
    const livingLink = within(voiceArea).getByRole('link', {
      name: 'Download living portrait',
    });
    expect(livingLink).toHaveAttribute('href', '/api/animate/videos/vid-1');
    expect(livingLink).toHaveAttribute('download');
    expect(within(voiceArea).getByText(/Local living portrait made/)).toBeInTheDocument();
    await user.click(within(restoreRegion).getByRole('button', { name: 'Edit photo details' }));
    expect(within(restoreRegion).getByLabelText('Caption')).toHaveValue("Grandmother's garden");
    expect(within(restoreRegion).getByLabelText('Date')).toHaveValue('Summer 1968');
    expect(within(restoreRegion).getByLabelText('People')).toHaveValue('Grandmother, Uncle Tom');
    expect(within(restoreRegion).getByLabelText('Memory or story')).toHaveValue(
      'We picked berries behind the old fence.',
    );
    await user.clear(within(restoreRegion).getByLabelText('Caption'));
    await user.type(within(restoreRegion).getByLabelText('Caption'), 'Summer garden');
    await user.clear(within(restoreRegion).getByLabelText('Date'));
    await user.type(within(restoreRegion).getByLabelText('Date'), 'Summer 1969');
    await user.clear(within(restoreRegion).getByLabelText('People'));
    await user.type(within(restoreRegion).getByLabelText('People'), 'Grandmother');
    await user.clear(within(restoreRegion).getByLabelText('Memory or story'));
    await user.type(
      within(restoreRegion).getByLabelText('Memory or story'),
      'We picked berries behind the new fence.',
    );
    await user.click(within(restoreRegion).getByRole('button', { name: 'Save details' }));
    expect(
      await within(preview).findByRole('heading', { name: 'Summer garden' }),
    ).toBeInTheDocument();
    expect(editBody).toEqual({
      caption: 'Summer garden',
      date_label: 'Summer 1969',
      people: 'Grandmother',
      memory: 'We picked berries behind the new fence.',
    });

    const filterInput = screen.getByLabelText('Filter photos');
    await user.type(filterInput, 'no such photo');
    expect(screen.getByText('No photos match this filter.')).toBeInTheDocument();
    await user.clear(filterInput);
    await user.type(filterInput, 'new fence');
    expect(screen.getByRole('button', { name: /Summer garden/ })).toBeInTheDocument();
  });
});
