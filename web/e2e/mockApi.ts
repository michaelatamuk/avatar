import type { Page, Route } from '@playwright/test';

interface MockMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface StudioMockState {
  messages: MockMessage[];
  reply: string;
  presenterJobs: Record<string, unknown>[];
  coachSessions: {
    id: string;
    persona_id: string;
    conversation_id: string;
    scenario: (typeof coachScenarios)[number];
    created_at: string;
    completed_at: string | null;
    scorecard: Record<string, unknown> | null;
  }[];
}

const NOW = '2026-01-15T10:00:00Z';

const meta = {
  app: 'avatar',
  version: '0.1.0',
  modes: [
    { id: 'companion', label: 'Just talk', description: 'Casual conversation.' },
    { id: 'coach', label: 'Practice & feedback', description: 'Rehearse and get feedback.' },
    { id: 'assistant', label: 'Get a task done', description: 'Plan and draft.' },
    { id: 'presenter', label: 'Speak or present', description: 'Turn a brief into a video.' },
  ],
  provider: { llm_provider: 'mock', llm_model: 'mock', llm_configured: false, mock: true },
  capabilities: {
    photo_upload: true,
    text_chat: true,
    memory_notes: true,
    auto_memory: true,
    memory_proposals: true,
    voice: true,
    speech_to_text: true,
    lip_sync: true,
    vision: true,
    tools: true,
    presenter_export: true,
  },
};

const personas = [
  {
    id: 'persona-nova',
    name: 'Nova',
    tagline: 'Warm daily companion',
    mode: 'companion',
    language: 'en',
    system_prompt: '',
    voice_id: 'default',
    photo_url: null,
    voice_ready: false,
    knowledge_enabled: false,
    is_preset: true,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: 'persona-lyra',
    name: 'Lyra',
    tagline: 'Presenter and video scripts',
    mode: 'presenter',
    language: 'en',
    system_prompt: '',
    voice_id: 'default',
    photo_url: '/favicon.svg',
    voice_ready: false,
    knowledge_enabled: false,
    is_preset: true,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: 'persona-vera',
    name: 'Vera',
    tagline: 'Practice and honest feedback',
    mode: 'coach',
    language: 'en',
    system_prompt: '',
    voice_id: 'default',
    photo_url: null,
    voice_ready: false,
    knowledge_enabled: false,
    is_preset: true,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: 'persona-atlas',
    name: 'Atlas',
    tagline: 'Focused help with tasks and documents',
    mode: 'assistant',
    language: 'en',
    system_prompt: '',
    voice_id: 'default',
    photo_url: null,
    voice_ready: false,
    knowledge_enabled: false,
    is_preset: true,
    created_at: NOW,
    updated_at: NOW,
  },
];

const coachScenarios = [
  {
    id: 'job-interview',
    title: 'Job interview rehearsal',
    description: 'Practise answering common interview questions with specific feedback.',
    level: 'B1',
    role: 'Hiring manager',
    rubric: [
      { id: 'structure', label: 'Structure', description: 'Clear, organised answers.' },
      { id: 'examples', label: 'Examples', description: 'Concrete evidence.' },
    ],
    starters: ['Tell me about yourself.'],
  },
];

const baseConversation = {
  id: 'conv-1',
  persona_id: 'persona-nova',
  title: 'New conversation',
  mode: 'companion',
  created_at: NOW,
  updated_at: NOW,
};

const voiceStatus = {
  configured: true,
  available: true,
  device: 'local',
  stt: true,
  tts: true,
  lipsync: true,
  voice_clone: false,
  error: null,
};

const wellbeing = {
  minor_mode: false,
  daily_minutes: 0,
  quiet_hours_start: '',
  quiet_hours_end: '',
  quiet_hours_active: false,
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Installs a deterministic in-memory API for the Studio shell and records
 * nothing outside the browser page. Tests never reach a real backend.
 */
export interface StudioMockOptions {
  /** Defaults to true so existing tests start inside the studio. */
  welcomeDone?: boolean;
}

export async function installStudioApiMock(
  page: Page,
  options: StudioMockOptions = {},
): Promise<StudioMockState> {
  const state: StudioMockState = {
    messages: [],
    reply: 'Hello from the demo studio.',
    presenterJobs: [],
    coachSessions: [],
  };

  await page.addInitScript((welcomeDone: boolean) => {
    try {
      if (welcomeDone) window.localStorage.setItem('avatar.welcome.v1.done', '1');
      else window.localStorage.removeItem('avatar.welcome.v1.done');
    } catch {
      // Storage can be disabled; the welcome flag is a convenience only.
    }
  }, options.welcomeDone ?? true);

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (method === 'GET' && path === '/api/auth/status') {
      return json(route, {
        auth_mode: 'local',
        authenticated: true,
        user: null,
        registration_open: false,
      });
    }
    if (method === 'GET' && path === '/api/meta') return json(route, meta);
    if (method === 'GET' && path === '/api/personas') return json(route, personas);
    if (method === 'PATCH' && /^\/api\/personas\/[^/]+$/.test(path)) {
      const id = path.split('/').pop();
      const current = personas.find((persona) => persona.id === id) || personas[0];
      const patch = request.postDataJSON() as Record<string, unknown>;
      return json(route, { ...current, ...patch });
    }
    if (method === 'POST' && path === '/api/personas') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(
        route,
        {
          ...personas[0],
          id: 'persona-new',
          name: String(body.name || 'New persona'),
          mode: String(body.mode || 'companion'),
          ...body,
        },
        201,
      );
    }
    if (method === 'GET' && path === '/api/voice/status') return json(route, voiceStatus);
    if (method === 'GET' && path === '/api/voices') {
      return json(route, {
        voices: [{ id: 'default', name: 'Default voice', languages: ['en'], clone: false }],
        default_voice: 'default',
      });
    }
    if (method === 'GET' && path === '/api/coach/scenarios') return json(route, coachScenarios);
    if (method === 'GET' && path === '/api/coach/sessions') return json(route, state.coachSessions);
    if (method === 'POST' && path === '/api/coach/sessions') {
      const body = request.postDataJSON() as { persona_id: string; scenario_id: string };
      const session = {
        id: `session-${state.coachSessions.length + 1}`,
        persona_id: body.persona_id,
        conversation_id: 'conv-1',
        scenario: { ...coachScenarios[0], id: body.scenario_id },
        created_at: NOW,
        completed_at: null,
        scorecard: null,
      };
      state.coachSessions.unshift(session);
      state.messages = [
        {
          id: 'm-assistant-0',
          conversation_id: 'conv-1',
          role: 'assistant',
          content: 'Tell me about yourself.',
          created_at: NOW,
        },
      ];
      return json(route, {
        session,
        conversation: baseConversation,
        assistant_message: state.messages[0],
      });
    }
    if (
      method === 'POST' &&
      /^\/api\/coach\/conversations\/[^/]+\/feedback$/.test(path)
    ) {
      const scorecard = {
        scenario_id: 'interview',
        scenario_title: 'Job interview rehearsal',
        overall: 3.8,
        scores: [
          { criterion: 'Structure', score: 4, evidence: 'I led the migration.' },
          { criterion: 'Examples', score: 3, evidence: 'I described the rollout.' },
        ],
        strengths: ['Clear structure'],
        improvements: ['Lead with the result'],
        next_drill: 'Tell me about a time you failed.',
      };
      const session = state.coachSessions[0];
      if (session) {
        session.scorecard = scorecard;
        session.completed_at = NOW;
      }
      return json(route, scorecard);
    }
    if (method === 'GET' && /^\/api\/personas\/[^/]+\/memories$/.test(path)) return json(route, []);
    if (method === 'GET' && /^\/api\/personas\/[^/]+\/memory-candidates$/.test(path)) return json(route, []);
    if (method === 'POST' && /^\/api\/personas\/[^/]+\/video$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'video/mp4', body: 'mock-video' });
    }
    if (method === 'POST' && /^\/api\/conversations\/[^/]+\/messages\/[^/]+\/remember$/.test(path)) {
      return json(route, {
        id: 'mem-1',
        persona_id: 'persona-nova',
        content: 'Saved from chat',
        created_at: NOW,
      }, 201);
    }
    if (method === 'GET' && /^\/api\/personas\/[^/]+\/knowledge$/.test(path)) return json(route, []);
    if (method === 'GET' && path === '/api/knowledge/status') {
      return json(route, { configured: false, model: '', provider: '' });
    }
    if (method === 'GET' && path === '/api/tasks') return json(route, []);
    if (method === 'GET' && path === '/api/tasks/notifications') return json(route, []);
    if (method === 'GET' && path === '/api/live/transport') {
      return json(route, {
        mode: 'websocket',
        sample_rate: 16000,
        format: 'pcm16',
        channels: 1,
        barge_in: true,
        vad: 'local',
        turn_server_configured: false,
        notes: '',
      });
    }
    if (method === 'GET' && path === '/api/wellbeing') return json(route, wellbeing);
    if (method === 'GET' && path === '/api/notes') return json(route, []);
    if (method === 'POST' && path === '/api/notes') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(route, { id: 'note-1', content: body.content || '', created_at: NOW }, 201);
    }
    if (method === 'GET' && path === '/api/analytics/summary') {
      return json(route, {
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
        by_persona: [],
      });
    }
    if (method === 'PUT' && path === '/api/analytics/settings') {
      const body = request.postDataJSON() as { enabled?: boolean };
      return json(route, { enabled: Boolean(body.enabled) });
    }
    if (method === 'DELETE' && path === '/api/analytics/events') return json(route, { deleted: 0 });
    if (method === 'GET' && path === '/api/analytics/export.csv') {
      return route.fulfill({ status: 200, contentType: 'text/csv', body: 'question,count\n' });
    }
    if (method === 'GET' && path === '/api/egress/summary') {
      return json(route, {
        destinations: [
          { component: 'llm', configured: false, host: null, endpoint: null, provider: 'mock' },
          { component: 'worker', configured: false, host: null, endpoint: null, provider: 'avatar-worker' },
          { component: 'swarm', configured: false, host: null, endpoint: null, provider: 'jiuwenswarm' },
        ],
        configured: [],
        allowlist: [],
        enabled: false,
        redact_cloud: false,
        receipts: [],
        local_only: true,
        mock: true,
        provider: 'mock',
        vision: { configured: false, host: null, per_request: true },
        egress_receipts: 0,
      });
    }
    if (method === 'GET' && path === '/api/system/availability') {
      return json(route, {
        components: [
          { id: 'text_chat', label: 'Text chat', status: 'available', detail: 'Built-in demo model', setup: '/settings/models' },
          { id: 'voice', label: 'Voice worker (STT + TTS)', status: 'needs_setup', detail: 'Add the optional voice worker on port 8793.', setup: '/settings/models' },
          { id: 'mcp', label: 'MCP connectors', status: 'available', detail: 'Register remote MCP servers.', setup: '/labs' },
        ],
        reasons: { voice: 'Add the optional voice worker to hear replies aloud, use a microphone and take live calls.' },
      });
    }
    if (method === 'GET' && path === '/api/egress/policy') {
      return json(route, {
        destinations: [
          { component: 'llm', configured: false, host: null, endpoint: null, provider: 'mock' },
          { component: 'worker', configured: false, host: null, endpoint: null, provider: 'avatar-worker' },
          { component: 'swarm', configured: false, host: null, endpoint: null, provider: 'jiuwenswarm' },
        ],
        allowlist: [],
        enabled: false,
        redact_cloud: false,
        receipts: [],
      });
    }
    if (method === 'GET' && path === '/api/conversations') return json(route, [baseConversation]);
    if (method === 'GET' && path === '/api/conversations/conv-1') {
      return json(route, { ...baseConversation, messages: state.messages });
    }
    if (method === 'POST' && path === '/api/conversations/conv-1/messages') {
      const body = request.postDataJSON() as { content: string };
      const index = state.messages.length / 2 + 1;
      const userMessage: MockMessage = {
        id: `m-user-${index}`,
        conversation_id: 'conv-1',
        role: 'user',
        content: body.content,
        created_at: new Date().toISOString(),
      };
      const assistantMessage: MockMessage = {
        id: `m-assistant-${index}`,
        conversation_id: 'conv-1',
        role: 'assistant',
        content: state.reply,
        created_at: new Date().toISOString(),
      };
      state.messages.push(userMessage, assistantMessage);
      return json(route, {
        conversation: baseConversation,
        user_message: userMessage,
        assistant_message: assistantMessage,
        pending_action: null,
        safety: null,
      });
    }
    if (method === 'GET' && path === '/api/presenter/styles') {
      return json(route, {
        styles: [{ id: 'neutral', name: 'Neutral', description: 'Clear and natural.' }],
      });
    }
    if (method === 'GET' && path === '/api/presenter/brand') {
      return json(route, {
        enabled: false,
        brand_name: '',
        tagline: '',
        accent_color: '#8FE3C8',
        overlay_available: true,
      });
    }
    if (method === 'GET' && path === '/api/presenter/scripts') return json(route, []);
    if (method === 'GET' && path === '/api/presenter/shows') return json(route, []);
    if (method === 'GET' && path === '/api/presenter/projects') return json(route, []);
    if (method === 'GET' && path === '/api/coach/plans') return json(route, []);
    if (method === 'GET' && path === '/api/presenter/jobs') return json(route, state.presenterJobs);
    if (method === 'POST' && path === '/api/presenter/jobs') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const job = {
        id: `job-${state.presenterJobs.length + 1}`,
        persona_id: (body.persona_id as string) || 'persona-lyra',
        title: (body.title as string) || 'Course intro',
        script: (body.script as string) || '',
        style: (body.style as string) || 'neutral',
        language: (body.language as string) || 'en',
        voice_id: (body.voice_id as string) || 'default',
        aspect: (body.aspect as string) || 'original',
        captions: (body.captions as string) || 'none',
        status: 'ready',
        error: null,
        created_at: NOW,
        updated_at: NOW,
        video_url: `/api/presenter/jobs/${state.presenterJobs.length + 1}/video`,
        thumbnail_url: null,
      };
      state.presenterJobs.unshift(job);
      return json(route, job, 201);
    }
    if (method === 'GET' && /^\/api\/presenter\/jobs\/[^/]+$/.test(path)) {
      const job = state.presenterJobs.find((item) => item.id === path.split('/').pop());
      if (job) return json(route, job);
      return json(route, { detail: 'Clip not found' }, 404);
    }
    if (method === 'POST' && /^\/api\/presenter\/jobs\/[^/]+\/retry$/.test(path)) {
      const job = state.presenterJobs.find((item) => item.id === path.split('/')[5]);
      if (job) return json(route, { ...job, status: 'ready', error: null });
      return json(route, { detail: 'Clip not found' }, 404);
    }
    if (method === 'DELETE' && /^\/api\/presenter\/jobs\/[^/]+$/.test(path)) {
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'POST' && path === '/api/presenter/draft') {
      return json(route, { script: 'Welcome to the course. In this short introduction you will learn what the course covers.' });
    }
    if (method === 'POST' && path === '/api/presenter/preview') {
      return route.fulfill({ status: 200, contentType: 'video/mp4', body: 'preview' });
    }
    if (method === 'POST' && path === '/api/presenter/scripts') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(route, {
        id: 'script-1',
        persona_id: body.persona_id,
        title: body.title || 'Saved script',
        script: body.script || '',
        style: body.style || 'neutral',
        language: body.language || 'en',
        voice_id: body.voice_id || 'default',
        created_at: NOW,
      });
    }
    if (method === 'PUT' && path === '/api/presenter/brand') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(route, { ...body, overlay_available: true });
    }
    if (method === 'POST' && /^\/api\/presenter\/jobs\/[^/]+\/provenance$/.test(path)) {
      return json(route, { label: 'AI-generated', generated_at: NOW });
    }
    if (method === 'GET' && /^\/api\/presenter\/jobs\/[^/]+\/provenance$/.test(path)) {
      return json(route, {
        label: 'AI-generated',
        generated_at: NOW,
        app: { name: 'Avatar', version: '0.1.0' },
        persona: { id: 'persona-lyra', name: 'Lyra', mode: 'presenter', language: 'en' },
        photo: { present: true, sha256: 'abc' },
        voice: { type: 'preset', voice_id: 'default', consent: null },
        memory: { count: 0 },
        renders: { total: 1, ready: 1 },
        shares: { active_render_links: 0 },
        models: {},
        tools: {},
        audit: { tail_hash: null, verified: true },
        content_id: 'content-1',
        render: { job_id: path.split('/')[4], title: 'Clip', status: 'ready', style: 'neutral', language: 'en', script_sha256: 'hash', characters: 20, created_at: NOW, watermark_token: 'wm-1' },
      });
    }
    if (method === 'POST' && /^\/api\/presenter\/jobs\/[^/]+\/subtitles$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'text/plain', body: '1\n00:00:00,000 --> 00:00:02,000\nHello' });
    }
    if (method === 'GET' && /^\/api\/presenter\/jobs\/[^/]+\/subtitles$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'text/plain', body: '1\n00:00:00,000 --> 00:00:02,000\nHello' });
    }
    if (method === 'POST' && path === '/api/conversations') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const personaId = String(body.persona_id || 'persona-nova');
      return json(route, {
        id: 'conv-new',
        persona_id: personaId,
        title: 'New conversation',
        mode: personaId === 'persona-atlas' ? 'assistant' : 'companion',
        created_at: NOW,
        updated_at: NOW,
      });
    }
    if (method === 'GET' && path === '/api/conversations/conv-new') {
      return json(route, {
        id: 'conv-new',
        persona_id: 'persona-atlas',
        title: 'New conversation',
        mode: 'assistant',
        created_at: NOW,
        updated_at: NOW,
        messages: [],
      });
    }
    if (method === 'GET' && /^\/api\/personas\/[^/]+\/data-summary$/.test(path)) {
      return json(route, {
        persona_id: 'persona-nova',
        counts: { conversations: 1, messages: 2, memories: 0, memory_candidates: 0, knowledge_documents: 0, renders: 0, share_links: 0, channels: 0, coach_sessions: 0, pending_approvals: 0 },
        bytes: { photo: 0, voice_sample: 0, renders: 0 },
        voice: { custom: false, consented: false },
        scopes: { memories: 0, knowledge: 0, conversations: 1, renders: 0, voice: 0, shares: 0 },
      });
    }
    if (method === 'GET' && path === '/api/doctor') {
      return json(route, {
        status: 'warn',
        generated_at: NOW,
        summary: { ok: 2, warn: 1, fail: 0, skip: 0 },
        checks: [
          { id: 'llm', label: 'Language model', status: 'warn', detail: 'Using demo model' },
          { id: 'storage', label: 'Local storage', status: 'ok', detail: 'Writable' },
        ],
      });
    }
    if (method === 'GET' && path === '/api/compliance') {
      return json(route, { profile: 'standard', active: false, notice_text: '???????????', spoken_notice: { enabled: false, language: 'zh', text: '' }, opening_banner: { enabled: false, seconds: 2, label: 'AI-generated' } });
    }
    if (method === 'GET' && path === '/api/shares') return json(route, []);
    if (method === 'GET' && path === '/api/channels') return json(route, []);
    if (method === 'GET' && path === '/api/mcp/connectors') return json(route, []);
    if (method === 'GET' && path === '/api/mcp/approvals') return json(route, []);
    if (method === 'GET' && path === '/api/audit') return json(route, [{ ts: NOW, event: 'persona.created', persona: 'Nova' }]);
    if (method === 'GET' && path === '/api/audit/verify') return json(route, { verified: true, entries: 1, tail_hash: 'abcdef1234567890' });
    if (method === 'GET' && path === '/api/audit/export') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"event":"persona.created"}\n' });
    }
    if (method === 'GET' && path === '/api/data/export') {
      return route.fulfill({ status: 200, contentType: 'application/zip', body: 'zip' });
    }
    if (method === 'GET' && path === '/api/data/deletion-report') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }

    return json(route, { detail: `Unhandled mock API: ${method} ${path}` }, 404);
  });

  return state;
}
