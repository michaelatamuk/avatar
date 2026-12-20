import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { installFetchMock, type FetchMock, type RecordedRequest } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { TabletopStudio } from './TabletopStudio';

let fetchMock: FetchMock | null = null;

afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
});

const NOW = '2026-01-15T10:00:00Z';

const npcs = [
  {
    id: 'innkeeper',
    name: 'Mara the Innkeeper',
    role: 'Innkeeper',
    traits: ['warm', 'gossipy'],
    hook: 'Knows every rumour in the village.',
    voice_hint: 'Chatty and practical.',
  },
  {
    id: 'guard-captain',
    name: 'Captain Orin',
    role: 'Guard captain',
    traits: ['stern', 'fair'],
    hook: ' Needs help with an unofficial problem.',
    voice_hint: 'Short sentences.',
  },
];

describe('Tabletop Studio', () => {
  it('creates a campaign and runs dice, inventory and notes locally', async () => {
    const state: Record<string, unknown> = {
      id: 'campaign-1',
      name: 'The Lantern Road',
      created_at: NOW,
      npcs: [{ id: 'innkeeper', name: 'Mara the Innkeeper', role: 'Innkeeper' }],
      inventory: [] as Record<string, unknown>[],
      notes: [] as Record<string, unknown>[],
      log: [] as Record<string, unknown>[],
      rules: 'local dice, shared inventory and campaign notes; no per-line cloud calls',
      illustrations: [] as Record<string, unknown>[],
      ambience: [] as Record<string, unknown>[],
    };
    let createBody: Record<string, unknown> | null = null;
    let rollBody: Record<string, unknown> | null = null;
    let invBody: Record<string, unknown> | null = null;
    let noteBody: Record<string, unknown> | null = null;
    let campaignEditBody: Record<string, unknown> | null = null;
    let gmBody: Record<string, unknown> | null = null;
    let artBody: Record<string, unknown> | null = null;
    let ambienceBody: Record<string, unknown> | null = null;

    fetchMock = installFetchMock([
      { path: '/api/tabletop/npcs', body: { npcs, rules: 'local-first' } },
      { path: '/api/tabletop/campaigns', body: { campaigns: [] } },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns',
        status: 201,
        body: (request: RecordedRequest) => {
          createBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return state;
        },
      },
      { path: '/api/tabletop/campaigns/campaign-1', body: () => state },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/roll',
        body: (request: RecordedRequest) => {
          rollBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          const entry = {
            type: 'roll',
            at: NOW,
            label: 'Stealth check',
            notation: '2d6+3',
            rolls: [4, 5],
            kept: [4, 5],
            total: 12,
          };
          (state.log as Record<string, unknown>[]).push(entry);
          return entry;
        },
      },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/inventory',
        body: (request: RecordedRequest) => {
          invBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          const inventory = [{ item: 'Rope', quantity: 1, note: '' }];
          state.inventory = inventory;
          (state.log as Record<string, unknown>[]).push({
            type: 'inventory',
            at: NOW,
            action: 'add',
            quantity: 1,
            item: 'Rope',
          });
          return { campaign_id: 'campaign-1', inventory, last: { type: 'inventory' } };
        },
      },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/notes',
        status: 201,
        body: (request: RecordedRequest) => {
          noteBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          const note = { id: 'note-1', title: 'Session 1', text: 'Met Mara.', at: NOW };
          (state.notes as Record<string, unknown>[]).push(note);
          return note;
        },
      },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/turn',
        status: 201,
        body: (request: RecordedRequest) => {
          gmBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          const entry = {
            type: 'gm',
            at: NOW,
            npc_id: 'innkeeper',
            npc_name: 'Mara the Innkeeper',
            action: 'Ask about the lantern road',
            text: 'Mara lowers her voice and tells you about the lantern road.',
            source: 'demo',
          };
          (state.log as Record<string, unknown>[]).push(entry);
          return entry;
        },
      },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/illustrations',
        body: (request: RecordedRequest) => {
          artBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          (state.illustrations as Record<string, unknown>[]).unshift({
            id: 'tti-1',
            kind: 'portrait',
            npc_id: 'Mara the Innkeeper',
            prompt: 'Tavern at dusk',
            image_id: 'img-1',
            image_url: '/api/tabletop/campaigns/campaign-1/illustrations/tti-1',
            generator: 'local-demo',
            label: 'AI-generated',
            note: 'Made locally with Imagine.',
            created_at: NOW,
          });
          return state;
        },
      },
      {
        method: 'POST',
        path: '/api/tabletop/campaigns/campaign-1/ambience',
        body: (request: RecordedRequest) => {
          ambienceBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          (state.ambience as Record<string, unknown>[]).unshift({
            id: 'tta-1',
            clip_id: 'clip-1',
            title: 'The Lantern Road ambience',
            prompt: 'Rain on a tavern roof',
            preset: '',
            duration: 10,
            audio_url: '/api/sound/clips/clip-1/audio',
            generator: 'local-demo',
            label: 'AI-generated',
            note: '',
            created_at: NOW,
          });
          return state;
        },
      },
      {
        method: 'DELETE',
        path: '/api/tabletop/campaigns/campaign-1/notes/note-1',
        status: 204,
      },
      {
        method: 'PUT',
        path: '/api/tabletop/campaigns/campaign-1',
        body: (request: RecordedRequest) => {
          campaignEditBody = JSON.parse(String(request.body)) as Record<string, unknown>;
          return { ...state, name: 'The Lantern Road Night' };
        },
      },
    ]);

    const { user } = renderWithProviders(<TabletopStudio />, {
      route: '/studios/tabletop',
    });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    await screen.findByRole('heading', { name: 'Run a local tabletop campaign' });
    await screen.findByText('Captain Orin');

    await user.type(screen.getByLabelText('Campaign name'), 'The Lantern Road');
    await user.click(screen.getByLabelText(/Captain Orin/));
    await user.click(screen.getByRole('button', { name: 'Create campaign' }));

    const sheet = await screen.findByRole('region', { name: 'Campaign sheet' });
    expect(within(sheet).getByRole('heading', { name: 'The Lantern Road' })).toBeInTheDocument();
    expect(within(sheet).getByText('Mara the Innkeeper')).toBeInTheDocument();
    expect(within(sheet).getByText('Knows every rumour in the village.')).toBeInTheDocument();
    expect(
      within(sheet).getByRole('button', { name: 'Download recap (Markdown)' }),
    ).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Copy recap (Markdown)' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('# The Lantern Road — session recap'),
    );
    expect(await within(sheet).findByRole('button', { name: 'Recap copied' })).toBeInTheDocument();
    expect(within(sheet).getByRole('link', { name: 'Download recap PDF' })).toHaveAttribute(
      'href',
      '/api/tabletop/campaigns/campaign-1/export?format=pdf',
    );
    expect(within(sheet).getByRole('link', { name: 'Download recap JSON' })).toHaveAttribute(
      'href',
      '/api/tabletop/campaigns/campaign-1/export?format=json',
    );
    expect(createBody).toEqual({ name: 'The Lantern Road', npcs: ['innkeeper', 'guard-captain'] });

    const art = await within(sheet).findByRole('region', { name: 'Campaign art & ambience' });
    await user.type(within(art).getByLabelText('Illustration prompt'), 'Tavern at dusk');
    await user.selectOptions(within(art).getByLabelText('Illustration kind'), 'portrait');
    await user.type(
      within(art).getByLabelText('Portrait NPC (optional)'),
      'Mara the Innkeeper',
    );
    await user.click(within(art).getByRole('button', { name: 'Illustrate portrait' }));
    expect(
      await within(art).findByRole('img', { name: /Tavern at dusk/ }),
    ).toHaveAttribute('src', '/api/tabletop/campaigns/campaign-1/illustrations/tti-1');
    expect(within(art).getByText('AI-generated')).toBeInTheDocument();
    expect(artBody).toEqual({
      prompt: 'Tavern at dusk',
      kind: 'portrait',
      npc_id: 'Mara the Innkeeper',
    });

    await user.type(within(art).getByLabelText('Ambience prompt'), 'Rain on a tavern roof');
    await user.selectOptions(within(art).getByLabelText('Ambience duration'), '10');
    await user.click(within(art).getByRole('button', { name: 'Add ambience' }));
    const audio = await within(art).findByLabelText('Ambience: The Lantern Road ambience');
    expect(audio).toHaveAttribute('src', '/api/sound/clips/clip-1/audio');
    expect(ambienceBody).toEqual({ prompt: 'Rain on a tavern roof', duration: 10 });

    const gm = screen.getByRole('region', { name: 'Game master turn' });
    await user.type(within(gm).getByLabelText('Player action'), 'Ask about the lantern road');
    await user.click(within(gm).getByRole('button', { name: 'Send action' }));
    expect(await within(gm).findByRole('status')).toHaveTextContent(
      'Mara the Innkeeper: Mara lowers her voice',
    );
    expect(gmBody).toEqual({ action: 'Ask about the lantern road', npc_id: 'innkeeper' });

    const dice = screen.getByRole('region', { name: 'Dice roller' });
    const notation = within(dice).getByLabelText(/Dice notation/);
    await user.clear(notation);
    await user.type(notation, '2d6+3');
    await user.type(within(dice).getByLabelText(/What is this roll for/), 'Stealth check');
    await user.click(within(dice).getByRole('button', { name: 'Roll dice' }));
    expect(await within(dice).findByRole('status')).toHaveTextContent('2d6+3: 12 (rolled 4, 5)');
    expect(rollBody).toEqual({ notation: '2d6+3', label: 'Stealth check' });
    expect(await within(dice).findByText(/Stealth check: 2d6\+3 → 12/)).toBeInTheDocument();

    const inventory = screen.getByRole('region', { name: 'Inventory' });
    await user.type(within(inventory).getByLabelText('Item'), 'Rope');
    await user.click(within(inventory).getByRole('button', { name: 'Update inventory' }));
    expect(await within(inventory).findByText('Rope')).toBeInTheDocument();
    expect(invBody).toEqual({ action: 'add', item: 'Rope', quantity: 1, note: '' });

    const notes = screen.getByRole('region', { name: 'Session notes' });
    await user.type(within(notes).getByLabelText(/Note title/), 'Session 1');
    await user.type(within(notes).getByLabelText('Note text'), 'Met Mara.');
    await user.click(within(notes).getByRole('button', { name: 'Add note' }));
    expect(await within(notes).findByText('Met Mara.')).toBeInTheDocument();
    expect(noteBody).toEqual({ title: 'Session 1', text: 'Met Mara.' });
    await user.click(within(notes).getByRole('button', { name: 'Remove note' }));
    await waitFor(() => expect(within(notes).queryByText('Met Mara.')).not.toBeInTheDocument());
    expect(
      fetchMock.calls.some(
        (call) =>
          call.method === 'DELETE' &&
          call.url === '/api/tabletop/campaigns/campaign-1/notes/note-1',
      ),
    ).toBe(true);

    await user.click(within(sheet).getByRole('button', { name: 'Edit campaign' }));
    expect(within(sheet).getByLabelText('Campaign name')).toHaveValue('The Lantern Road');
    await user.clear(within(sheet).getByLabelText('Campaign name'));
    await user.type(within(sheet).getByLabelText('Campaign name'), 'The Lantern Road Night');
    await user.click(within(sheet).getByRole('button', { name: 'Save campaign name' }));
    expect(
      await within(sheet).findByRole('heading', { name: 'The Lantern Road Night' }),
    ).toBeInTheDocument();
    expect(campaignEditBody).toEqual({ name: 'The Lantern Road Night' });
  });
});
