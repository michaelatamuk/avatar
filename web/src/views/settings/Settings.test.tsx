import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { installFetchMock, type FetchMock, type MockRoute, type RecordedRequest } from '../../test/fetchMock';
import {
  makeAuthStatus,
  makeEgressPolicy,
  makeMeta,
  makePersona,
  makeVoiceStatus,
} from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ToastProvider } from '../../ui/Toast';
import { CapabilitiesProvider } from '../../state/CapabilitiesProvider';
import { ConversationsProvider } from '../../state/ConversationsProvider';
import { LiveCallProvider } from '../../state/LiveCallProvider';
import { PersonasProvider } from '../../state/PersonasProvider';
import { VoiceProvider } from '../../state/VoiceProvider';
import { SettingsLayout } from './SettingsLayout';

let fetchMock: FetchMock | null = null;
afterEach(() => {
  fetchMock?.restore();
  fetchMock = null;
  window.localStorage.clear();
});

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <CapabilitiesProvider>
        <PersonasProvider>
          <ConversationsProvider>
            <VoiceProvider>
              <LiveCallProvider>{children}</LiveCallProvider>
            </VoiceProvider>
          </ConversationsProvider>
        </PersonasProvider>
      </CapabilitiesProvider>
    </ToastProvider>
  );
}

const atlas = makePersona({ id: 'persona-atlas', name: 'Atlas', mode: 'assistant', knowledge_enabled: true });
const wellbeing = {
  minor_mode: false,
  daily_minutes: 0,
  quiet_hours_start: '',
  quiet_hours_end: '',
  quiet_hours_active: false,
  guardian_name: '',
  guardian_contact: '',
  emergency_contact: '',
  guardian_consent: false,
};
const baseRoutes: MockRoute[] = [
  { path: '/api/auth/status', body: makeAuthStatus({ auth_mode: 'local', authenticated: true }) },
  { path: '/api/meta', body: makeMeta() },
  { path: '/api/personas', body: [atlas] },
  {
    path: '/api/voice/status',
    body: makeVoiceStatus({ configured: true, available: false, tts: false, stt: false, lipsync: false }),
  },
  { path: '/api/voices', body: { voices: [], default_voice: 'default' } },
  {
    path: '/api/live/transport',
    body: { mode: 'websocket', sample_rate: 16000, format: 'pcm16', channels: 1, turn_server_configured: false },
  },
  { path: '/api/conversations', body: [] },
];

function renderSettings(route: string, extra: MockRoute[] = []) {
  fetchMock = installFetchMock([...extra, ...baseRoutes]);
  return renderWithProviders(
    <Providers>
      <Routes>
        <Route path="/settings" element={<SettingsLayout />} />
        <Route path="/settings/:section" element={<SettingsLayout />} />
      </Routes>
    </Providers>,
    { route },
  );
}

describe('SettingsLayout', () => {
  it('shows all settings sections and navigates between them', async () => {
    const { user } = renderSettings('/settings', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        path: '/api/personas/persona-atlas/data-summary',
        body: {
          persona_id: 'persona-atlas',
          counts: { conversations: 0, messages: 0, memories: 0, renders: 0, share_links: 0, channels: 0, coach_sessions: 0, pending_approvals: 0 },
          bytes: { photo: 0, voice_sample: 0, renders: 0 },
          voice: { custom: false, consented: false },
          scopes: { memories: 0, conversations: 0, renders: 0, voice: 0, shares: 0, knowledge: 0 },
        },
      },
    ]);
    expect(await screen.findByRole('heading', { level: 1, name: /Your studio, your way/ })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    for (const label of [
      'Care',
      'Household',
      'Models & device',
      'Data & privacy',
      'Publishing & compliance',
      'Sharing',
      'Account',
      'Install app',
      'Security & audit',
      'About',
    ]) {
      expect(within(nav).getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(within(nav).getByRole('button', { name: 'Care' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(nav).getByRole('button', { name: 'Data & privacy' }));
    expect(await screen.findByRole('heading', { name: 'What is stored, and what to forget' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Data & privacy' })).toHaveAttribute('aria-current', 'page');
  });

  it('saves care settings and local room defaults', async () => {
    let savedBody: unknown = null;
    const { user } = renderSettings('/settings/care', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        method: 'PUT',
        path: '/api/wellbeing/settings',
        body: (request: RecordedRequest) => {
          savedBody = request.body;
          return { ...wellbeing, daily_minutes: 30, quiet_hours_start: '22:00', quiet_hours_end: '07:00' };
        },
      },
    ]);
    expect(await screen.findByRole('heading', { name: /Replies aloud, gentle breaks/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Gentle session time limit'), '30');
    await user.type(screen.getByLabelText('Quiet hours start'), '22:00');
    await user.type(screen.getByLabelText('Quiet hours end'), '07:00');
    await user.click(screen.getByLabelText(/Real talk default/));
    await user.click(screen.getByLabelText(/Calm mode default/));
    expect(window.localStorage.getItem('avatar.realTalkDefault')).toBe('1');
    expect(window.localStorage.getItem('avatar.calm')).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Save care settings' }));
    expect(await screen.findByText('Care settings saved.')).toBeInTheDocument();
    expect(String(savedBody)).toContain('22:00');
    expect(String(savedBody)).toContain('"daily_minutes":30');
  });

  it('saves household safeguards and the compliance profile', async () => {
    const household = renderSettings('/settings/household', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        method: 'PUT',
        path: '/api/wellbeing/settings',
        body: { ...wellbeing, minor_mode: true, guardian_name: 'Sam', guardian_contact: 'sam@example.com', guardian_consent: true },
      },
    ]);
    expect(await screen.findByRole('heading', { name: 'Minor mode, guardian and emergency contacts' })).toBeInTheDocument();
    await household.user.click(screen.getByLabelText(/Minor mode/));
    await household.user.type(screen.getByLabelText('Guardian name'), 'Sam');
    await household.user.type(screen.getByLabelText('Guardian contact'), 'sam@example.com');
    await household.user.click(screen.getByLabelText(/Guardian consent recorded/));
    await household.user.click(screen.getByRole('button', { name: 'Save household settings' }));
    expect(await screen.findByText('Household settings saved.')).toBeInTheDocument();
    expect(fetchMock!.calls.some((call) => call.method === 'PUT' && call.url === '/api/wellbeing/settings')).toBe(true);
    household.unmount();
    fetchMock?.restore();
    window.localStorage.clear();

    const compliance = renderSettings('/settings/publishing', [
      {
        path: '/api/compliance',
        body: {
          profile: 'standard',
          active: false,
          notice_text: '本内容由人工智能生成。',
          spoken_notice: { enabled: false, language: 'zh', text: '' },
          opening_banner: { enabled: false, seconds: 2, label: 'AI-generated' },
        },
      },
      {
        method: 'PUT',
        path: '/api/compliance/settings',
        body: {
          profile: 'cn_gb45438',
          active: true,
          notice_text: '本内容由人工智能生成。',
          spoken_notice: { enabled: true, language: 'zh', text: '' },
          opening_banner: { enabled: true, seconds: 2, label: 'AI-generated' },
        },
      },
    ]);
    expect(await screen.findByRole('heading', { name: 'Labels, provenance and regional profiles' })).toBeInTheDocument();
    await compliance.user.click(await screen.findByLabelText(/CN export profile/));
    await compliance.user.click(screen.getByRole('button', { name: 'Save compliance profile' }));
    expect(await screen.findByText('Compliance profile saved.')).toBeInTheDocument();
    expect(fetchMock!.calls.some((call) => call.method === 'PUT' && call.url === '/api/compliance/settings')).toBe(true);
  });

  it('forgets data by scope with confirmation and shows receipts and archive downloads', async () => {
    let summaryCalls = 0;
    const summary = {
      persona_id: 'persona-atlas',
      counts: { conversations: 2, messages: 14, memories: 3, memory_candidates: 1, knowledge_documents: 2, renders: 1, share_links: 1, channels: 0, coach_sessions: 0, pending_approvals: 0 },
      bytes: { photo: 1200, voice_sample: 0, renders: 2048 },
      voice: { custom: false, consented: false },
      scopes: { memories: 3, knowledge: 2, conversations: 2, renders: 1, voice: 0, shares: 1 },
    };
    const { user } = renderSettings('/settings/data-privacy', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        path: '/api/personas/persona-atlas/data-summary',
        body: () => {
          summaryCalls += 1;
          return summaryCalls === 1 ? summary : { ...summary, scopes: { ...summary.scopes, memories: 0 } };
        },
      },
      {
        method: 'POST',
        path: '/api/personas/persona-atlas/forget',
        body: { receipt_id: 'receipt-12345678', persona_id: 'persona-atlas', scopes: ['memories'], deleted: { memories: 3 }, created_at: '2026-01-15T10:00:00Z' },
      },
      { path: '/api/data/export', body: { ok: true } },
      { path: '/api/data/deletion-report', body: { ok: true } },
    ]);
    expect(await screen.findByRole('heading', { name: 'What is stored, and what to forget' })).toBeInTheDocument();
    expect(await screen.findByText('3 memory notes · 1 proposed')).toBeInTheDocument();
    expect(screen.getByText('2 documents')).toBeInTheDocument();
    expect(screen.getAllByText(/14 messages/).length).toBeGreaterThan(0);
    const memoriesCard = screen.getByText('3 memory notes · 1 proposed').closest('li')!;
    await user.click(within(memoriesCard).getByRole('button', { name: 'Forget memories' }));
    await user.click(within(memoriesCard).getByRole('button', { name: /Confirm: forget memories/ }));
    expect(await screen.findByText(/receipt-12345678|memories ·/)).toBeInTheDocument();
    await user.click(screen.getByText('Advanced: data archive & deletion report'));
    await user.click(screen.getByRole('button', { name: 'Download data archive (.zip)' }));
    await waitFor(() => expect(fetchMock!.calls.some((call) => call.url === '/api/data/export')).toBe(true));
  });

  it('shows models, destinations, helper status and doctor checks', async () => {
    renderSettings('/settings/models', [
      { path: '/api/wellbeing', body: wellbeing },
      { path: '/api/egress/policy', body: makeEgressPolicy() },
      {
        path: '/api/doctor',
        body: {
          status: 'warn',
          generated_at: '2026-01-15T10:00:00Z',
          summary: { ok: 2, warn: 1, fail: 0, skip: 0 },
          checks: [
            { id: 'llm', label: 'Language model', status: 'warn', detail: 'Using demo model' },
            { id: 'voice', label: 'Voice helper', status: 'ok', detail: 'helper ready' },
          ],
        },
      },
    ]);
    expect(await screen.findByRole('heading', { name: 'Model & connections' })).toBeInTheDocument();
    expect(await screen.findByText('Built-in demo model')).toBeInTheDocument();
    expect(await screen.findByText('Overall: warn')).toBeInTheDocument();
    expect(screen.getAllByText('Language model').length).toBeGreaterThan(0);
    expect(screen.getByText('Using demo model')).toBeInTheDocument();
    expect(screen.getByText(/2 ok · 1 warn/)).toBeInTheDocument();
  });

  it('creates a channel, shows its snippet immediately and lists active shares', async () => {
    const channel = {
      id: 'chan-1',
      persona_id: 'persona-atlas',
      name: 'Website chat',
      title: 'Course page',
      welcome: 'Hi!',
      allowed_origins: '',
      token: 'tok-abc123',
      active: true,
      created_at: '2026-01-15T10:00:00Z',
      embed_path: '/embed/tok-abc123',
    };
    const { user } = renderSettings('/settings/sharing', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        path: '/api/shares',
        body: [
          {
            id: 'share-1',
            token: 'tok-share',
            url: '/share/tok-share',
            resource_type: 'conversation',
            resource_id: 'conv-1',
            label: 'Atlas · conv-1',
            protected: false,
            expires_at: null,
            max_views: null,
            views: 1,
            revoked: false,
            created_at: '2026-01-15T10:00:00Z',
          },
        ],
      },
      { path: '/api/channels', body: [] },
      { method: 'POST', path: '/api/channels', body: channel },
    ]);
    expect(await screen.findByRole('heading', { name: 'Active share links and visitor channels' })).toBeInTheDocument();
    expect(await screen.findByText('Atlas · conv-1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toContain('/share/tok-share');
    await user.click(screen.getByText('Advanced: origins, network and abilities'));
    await user.type(screen.getByLabelText('Where it will live'), 'Course page');
    await user.type(screen.getByLabelText('Welcome message'), 'Hi!');
    await user.click(screen.getByRole('button', { name: 'Create channel' }));
    expect(await screen.findByText('Snippet for Website chat')).toBeInTheDocument();
    expect(screen.getAllByText(/tok-abc123/).length).toBeGreaterThan(0);
    const snippetCard = screen.getByText('Snippet for Website chat').closest('.channel-snippet-card')!;
    expect(within(snippetCard as HTMLElement).getByRole('button', { name: 'Copy snippet' })).toBeInTheDocument();
  });

  it('rotates a channel token and exposes its embed snippet', async () => {
    const existing = {
      id: 'chan-1',
      persona_id: 'persona-atlas',
      name: 'Site chat',
      title: 'Help page',
      welcome: 'Hi',
      allowed_origins: 'https://example.com',
      token: 'tok-old-123456',
      active: true,
      created_at: '2026-01-15T10:00:00Z',
      embed_path: '/embed/tok-old-123456',
    };
    const rotated = { ...existing, token: 'tok-new-999999' };
    const { user } = renderSettings('/settings/sharing', [
      { path: '/api/wellbeing', body: wellbeing },
      { path: '/api/shares', body: [] },
      { path: '/api/channels', body: [existing] },
      { method: 'POST', path: '/api/channels/chan-1/rotate', body: rotated },
    ]);
    const card = (await screen.findByText('Site chat')).closest('li')!;
    await user.click(within(card).getByText('Show embed snippet'));
    expect(within(card).getByText(/avatar-stage token="tok-old-123456"/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Copy snippet' }));
    expect(within(card).getByText(/embed\.js/)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Rotate token' }));
    await user.click(within(card).getByRole('button', { name: 'Confirm rotate' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.method === 'POST' && call.url === '/api/channels/chan-1/rotate')).toBe(true),
    );
    expect(await within(card).findByText(/tok-new-999999/)).toBeInTheDocument();
  });

  it('forgets voice and photos together through the voice scope', async () => {
    const summary = {
      persona_id: 'persona-atlas',
      counts: { conversations: 0, messages: 0, memories: 0, renders: 0, share_links: 0, channels: 0, coach_sessions: 0, pending_approvals: 0 },
      bytes: { photo: 1200, voice_sample: 400, renders: 0 },
      voice: { custom: true, consented: true },
      scopes: { memories: 0, knowledge: 0, conversations: 0, renders: 0, voice: 1, shares: 0 },
    };
    let forgetBody: unknown = null;
    const { user } = renderSettings('/settings/data-privacy', [
      { path: '/api/wellbeing', body: wellbeing },
      { path: '/api/personas/persona-atlas/data-summary', body: summary },
      {
        method: 'POST',
        path: '/api/personas/persona-atlas/forget',
        body: (request: RecordedRequest) => {
          forgetBody = request.body;
          return {
            receipt_id: 'receipt-voice',
            persona_id: 'persona-atlas',
            scopes: ['voice', 'photos'],
            deleted: { voice_samples: 1, consents_revoked: 1, renders: 0, photos: 1 },
            created_at: '2026-01-15T10:00:00Z',
          };
        },
      },
    ]);
    expect(await screen.findByText('What is stored, and what to forget')).toBeInTheDocument();
    expect(await screen.findByText(/400 B . consent recorded/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Forget voice & photos' }));
    await user.click(screen.getByRole('button', { name: /Confirm: forget voice & photos/ }));
    await waitFor(() => expect(String(forgetBody)).toContain('"photos"'));
    expect(String(forgetBody)).toContain('"voice"');
  });

  it('shows and controls local insights settings', async () => {
    let enabled = false;
    const analytics = {
      enabled: false,
      days: 30,
      total_events: 4,
      share_views: 2,
      embed_opens: 1,
      embed_messages: 1,
      live_calls: 1,
      call_seconds: 120,
      call_minutes: 2,
      top_questions: [{ question: 'What does the course cover?', count: 2 }],
      by_persona: [
        {
          persona_id: 'persona-atlas',
          persona_name: 'Atlas',
          share_views: 2,
          embed_opens: 1,
          embed_messages: 1,
          live_calls: 1,
          call_seconds: 120,
        },
      ],
    };
    const { user } = renderSettings('/settings/local-insights', [
      { path: '/api/wellbeing', body: wellbeing },
      { path: '/api/analytics/summary', body: () => ({ ...analytics, enabled }) },
      {
        method: 'PUT',
        path: '/api/analytics/settings',
        body: (request: RecordedRequest) => {
          enabled = String(request.body).includes('true');
          return { enabled };
        },
      },
      { method: 'DELETE', path: '/api/analytics/events', body: { deleted: 4 } },
      { path: '/api/analytics/export.csv', body: 'question,count\n' },
    ]);
    expect(await screen.findByRole('heading', { name: 'Private analytics for your own studio' })).toBeInTheDocument();
    expect(await screen.findByText('What does the course cover?')).toBeInTheDocument();
    expect(screen.getByText(/Atlas: 2 share views/)).toBeInTheDocument();
    const toggle = screen.getByRole('checkbox', { name: /Record local insights/ });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(await screen.findByText(/Local insights enabled/)).toBeInTheDocument();
    expect(fetchMock!.calls.some((call) => call.method === 'PUT' && call.url === '/api/analytics/settings')).toBe(true);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear local events' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Clear local events' }));
    expect(await screen.findByText(/Cleared 4 local events/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() =>
      expect(fetchMock!.calls.some((call) => call.url.startsWith('/api/analytics/export.csv'))).toBe(true),
    );
  });

  it('verifies and exports the audit chain, and shows about/account/install details', async () => {
    const audit = renderSettings('/settings/security-audit', [
      { path: '/api/wellbeing', body: wellbeing },
      {
        path: '/api/audit',
        body: [
          { ts: '2026-01-15T10:00:00Z', event: 'persona.created', persona: 'Atlas' },
          { ts: '2026-01-15T10:01:00Z', event: 'share.created', label: 'Demo' },
        ],
      },
      { path: '/api/audit/verify', body: { verified: true, entries: 2, tail_hash: 'abcdef1234567890' } },
      { path: '/api/audit/export', body: '{"event":"x"}' },
    ]);
    expect(await screen.findByRole('heading', { name: 'Local hash-chained activity log' })).toBeInTheDocument();
    expect(await screen.findByText('Persona created')).toBeInTheDocument();
    const auditUser = audit.user;
    await auditUser.type(screen.getByLabelText('Filter audit events'), 'share');
    expect(screen.queryByText('Persona created')).not.toBeInTheDocument();
    await auditUser.click(screen.getByRole('button', { name: 'Verify hash chain' }));
    expect(await screen.findByText(/Audit chain verified/)).toBeInTheDocument();
    expect(screen.getByText(/2 entries/)).toBeInTheDocument();
    await auditUser.click(screen.getByRole('button', { name: 'Export audit log' }));
    await waitFor(() => expect(fetchMock!.calls.some((call) => call.url === '/api/audit/export')).toBe(true));
    audit.unmount();
    fetchMock?.restore();
    window.localStorage.clear();

    const about = renderSettings('/settings/about', [{ path: '/api/wellbeing', body: wellbeing }]);
    expect(await screen.findByRole('heading', { name: 'Avatar · private persona studio' })).toBeInTheDocument();
    expect(screen.getByText('0.1.0')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Accessibility statement' })).toHaveAttribute('href', '/accessibility');
    const aboutPanel = screen.getByRole('region', { name: 'About settings' });
    expect(within(aboutPanel).getByRole('button', { name: 'Install app' })).toBeDisabled();
    about.unmount();
    fetchMock?.restore();
    window.localStorage.clear();

    renderSettings('/settings/account', [{ path: '/api/wellbeing', body: wellbeing }]);
    expect(await screen.findByRole('heading', { name: 'Who can open this studio' })).toBeInTheDocument();
    expect(await screen.findByText('Local mode')).toBeInTheDocument();
    expect(screen.getByText(/runs locally without an account/)).toBeInTheDocument();
  });
});
