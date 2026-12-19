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

const starPersona = {
  id: 'persona-new',
  name: 'My clip star',
  tagline: 'Made from my photo',
  mode: 'presenter',
  language: 'en',
  system_prompt: '',
  voice_id: 'default',
  photo_url: null,
  voice_ready: false,
  knowledge_enabled: false,
  is_preset: false,
  created_at: NOW,
  updated_at: NOW,
};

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
  const shares: Record<string, any>[] = [];
  const memoirSessions: Record<string, any>[] = [];
  const dubList: Record<string, any>[] = [];
  const lessonList: Record<string, any>[] = [];
  const podcastList: Record<string, any>[] = [];
  const memoirExportJob = {
    id: 'memoir-export-1',
    format: 'zip',
    status: 'ready',
    error: null,
    bytes: 900,
    filename: 'memoir-pack.zip',
    media_type: 'application/zip',
    created_at: NOW,
    updated_at: NOW,
    download_url: '/api/memoir/export/jobs/memoir-export-1/download',
  };
  let storybookVoice: Record<string, any> = { available: false, consent: false, voice_id: null };
  const storybookStories: Record<string, any>[] = [];
  const docentPack: Record<string, any> = {
    id: 'main',
    title: 'Old Town Docent',
    venue: 'Old Town Hall',
    curator_name: 'Dr Curator',
    fictional_label: 'Fictional AI docent - not real staff or a real person',
    ai_disclosure: 'Answers come only from a curator-approved corpus and always show their sources.',
    offline_lan: true,
  };
  const docentItems: Record<string, any>[] = [
    {
      id: 'docent-item-1',
      question: 'When was the tower built?',
      answer: 'The tower was built in 1890.',
      source_title: 'Curator guide',
      source_url: 'https://example.test/guide',
      curator_name: 'Dr Curator',
      approved: true,
      approved_by: 'Dr Curator',
      approved_at: NOW,
      created_at: NOW,
    },
    {
      id: 'docent-item-2',
      question: 'Who painted the ceiling?',
      answer: 'A local artist.',
      source_title: 'Unreviewed note',
      source_url: '',
      curator_name: 'Volunteer',
      approved: false,
      approved_by: null,
      approved_at: null,
      created_at: NOW,
    },
  ];
  const reminiscenceSettings: Record<string, any> = { transcript_retention: false, staff_name: '' };
  const reminiscenceStats: Record<string, any> = {
    sessions_total: 0,
    themes: {},
    transcripts_retained: 0,
    photos_processed: 0,
    music_sessions: 0,
    camera_recordings: 0,
  };
  const reminiscenceSessions: Record<string, any>[] = [];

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
    if (method === 'POST' && /^\/api\/personas\/[^/]+\/photo$/.test(path)) {
      const id = path.split('/')[3];
      return json(route, {
        ...starPersona,
        id,
        name: 'My clip star',
        photo_url: `/api/personas/${id}/photo`,
      });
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
      const nextIndex = state.presenterJobs.length + 1;
      const nextJobId = `job-${nextIndex}`;
      const job = {
        id: nextJobId,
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
        video_url: `/api/presenter/jobs/${nextJobId}/video`,
        thumbnail_url: `/api/presenter/jobs/${nextJobId}/thumbnail`,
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
    if (method === 'GET' && path === '/api/memoir/prompts') {
      return json(route, {
        week: '2026-W03',
        index: 1,
        total: 3,
        prompt: 'What is your earliest memory of home?',
        next_prompts: ['Who taught you something you still use?'],
        all_prompts: ['What is your earliest memory of home?'],
      });
    }
    if (method === 'GET' && path === '/api/memoir/settings' && !path.endsWith('/estate')) {
      return json(route, {
        synthetic_answers_consent: false,
        executor: { name: '', relationship: '', contact: '', authority_confirmed: false },
        next_of_kin: { name: '', relationship: '', contact: '' },
        retention_years: 10,
        family_default: 'real_recording',
      });
    }
    if (method === 'PUT' && path === '/api/memoir/settings') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(route, {
        synthetic_answers_consent: Boolean(body.synthetic_answers_consent),
        executor: { name: '', relationship: '', contact: '', authority_confirmed: false },
        next_of_kin: { name: '', relationship: '', contact: '' },
        retention_years: 10,
        family_default: 'real_recording',
      });
    }
    if (method === 'GET' && path === '/api/memoir/estate') {
      return json(route, {
        trigger: 'none',
        posthumous_playback_enabled: false,
        retention_years: 10,
        executor_name: '',
        executor_contact: '',
        trusted_contact_name: '',
        trusted_contact_contact: '',
        documented_instruction: '',
        labels: {
          real_recording: 'Real recording (original voice)',
          generated_in_style: 'Generated in style - synthetic, not the real recording',
        },
        consequences: {
          posthumous_off: 'Nothing plays after death unless you turn this on and record a verified executor.',
          posthumous_on: 'After the recorded trigger, your verified executor or next of kin can open your chapters.',
          real_recording: 'Family hears your own recorded voice.',
          generated_in_style: 'Family hears a synthetic voice generated in your style, always labelled as not the real recording.',
        },
      });
    }
    if (method === 'PUT' && path === '/api/memoir/estate') {
      const body = request.postDataJSON() as Record<string, unknown>;
      return json(route, {
        trigger: body.trigger || 'none',
        posthumous_playback_enabled: Boolean(body.posthumous_playback_enabled),
        retention_years: Number(body.retention_years || 10),
        executor_name: String(body.executor_name || ''),
        executor_contact: String(body.executor_contact || ''),
        trusted_contact_name: String(body.trusted_contact_name || ''),
        trusted_contact_contact: String(body.trusted_contact_contact || ''),
        documented_instruction: String(body.documented_instruction || ''),
        labels: {
          real_recording: 'Real recording (original voice)',
          generated_in_style: 'Generated in style - synthetic, not the real recording',
        },
        consequences: {},
      });
    }
    if (method === 'GET' && path === '/api/memoir/export/jobs') {
      return json(route, { jobs: [memoirExportJob] });
    }
    if (method === 'POST' && path === '/api/memoir/export/jobs') {
      return json(route, memoirExportJob, 201);
    }
    if (method === 'GET' && /^\/api\/memoir\/export\/jobs\/[^/]+\/download$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'application/zip', body: 'zip-bytes' });
    }
    if (method === 'GET' && /^\/api\/memoir\/export\/jobs\/[^/]+$/.test(path)) {
      return json(route, memoirExportJob);
    }
    if (method === 'GET' && path === '/api/memoir/sessions') {
      return json(route, { sessions: memoirSessions.map((item) => ({ ...item, photos: item.photos || [] })) });
    }
    if (method === 'POST' && path === '/api/memoir/sessions') {
      const buffer = request.postDataBuffer()?.toString('utf8') || '';
      const titleMatch = /name="title"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const promptMatch = /name="prompt"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const transcriptMatch = /name="transcript"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const chapter = {
        id: `chapter-${memoirSessions.length + 1}`,
        prompt: promptMatch?.[1] || 'What is a memory you want to keep?',
        title: titleMatch?.[1] || 'The river',
        order: memoirSessions.length,
        transcript: transcriptMatch?.[1] || 'We swam in the river every summer.',
        story: '',
        created_at: NOW,
        kind: 'real_recording',
        synthetic_answers: false,
        has_audio: false,
        duration_seconds: 0,
        transcript_status: 'typed',
        transcript_source: 'typed',
        photos: [],
      };
      memoirSessions.push(chapter);
      return json(route, chapter, 201);
    }
    if (method === 'PUT' && path === '/api/memoir/sessions/order') {
      const body = request.postDataJSON() as { ids: string[] };
      body.ids.forEach((id, index) => {
        const chapter = memoirSessions.find((item) => item.id === id);
        if (chapter) chapter.order = index;
      });
      return json(route, { sessions: [...memoirSessions].sort((a, b) => b.order - a.order) });
    }
    if (method === 'GET' && /^\/api\/memoir\/sessions\/[^/]+$/.test(path)) {
      const chapter = memoirSessions.find((item) => item.id === path.split('/').pop());
      return chapter ? json(route, chapter) : json(route, { detail: 'Memoir session not found' }, 404);
    }
    if (method === 'DELETE' && /^\/api\/memoir\/sessions\/[^/]+$/.test(path)) {
      const index = memoirSessions.findIndex((item) => item.id === path.split('/').pop());
      if (index >= 0) memoirSessions.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'GET' && path === '/api/storybook/themes') {
      return json(route, {
        themes: [
          { id: 'bedtime', title: 'Bedtime' },
          { id: 'courage', title: 'Courage' },
        ],
      });
    }
    if (method === 'GET' && path === '/api/storybook/settings') {
      return json(route, { banned_words: [], banned_values: [] });
    }
    if (method === 'GET' && path === '/api/storybook/voices') {
      return json(route, storybookVoice);
    }
    if (method === 'POST' && path === '/api/storybook/voices') {
      storybookVoice = {
        available: true,
        consent: true,
        voice_id: 'parent-1',
        bytes: 2048,
        created_at: NOW,
        attested: true,
      };
      return json(route, storybookVoice, 201);
    }
    if (method === 'DELETE' && /^\/api\/storybook\/voices\/[^/]+$/.test(path)) {
      storybookVoice = { available: false, consent: false, voice_id: null };
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'GET' && path === '/api/storybook/stories') {
      return json(route, { stories: storybookStories });
    }
    if (method === 'POST' && path === '/api/storybook/stories') {
      const body = request.postDataJSON() as { theme: string; child_name: string; lesson?: string };
      const story = {
        id: `story-${storybookStories.length + 1}`,
        title: `${body.child_name} and the Bedtime Story`,
        theme: body.theme,
        theme_title: body.theme === 'courage' ? 'Courage' : 'Bedtime',
        child_name: body.child_name,
        lesson: body.lesson || '',
        lines: [`Once upon a time, ${body.child_name} took one small step.`, `Goodnight, ${body.child_name}.`],
        created_at: NOW,
        illustration: {
          kind: 'illustrated_child_avatar',
          cloned_child_face: false,
          note: 'Abstract illustration generated locally; child photos are never accepted.',
        },
        narration: null,
      };
      storybookStories.unshift(story);
      return json(route, story, 201);
    }
    if (method === 'PUT' && /^\/api\/storybook\/stories\/[^/]+$/.test(path)) {
      const story = storybookStories.find((item) => item.id === path.split('/').pop());
      if (!story) return json(route, { detail: 'Story not found' }, 404);
      const patch = request.postDataJSON() as { title?: string; lines?: string[] };
      if (patch.title) story.title = patch.title;
      if (patch.lines) story.lines = patch.lines;
      story.narration = null;
      return json(route, story);
    }
    if (method === 'POST' && /^\/api\/storybook\/stories\/[^/]+\/narrate$/.test(path)) {
      const story = storybookStories.find((item) => item.id === path.split('/')[4]);
      if (!story) return json(route, { detail: 'Story not found' }, 404);
      const first = story.lines[0] || 'Once upon a time.';
      story.narration = {
        id: `narr-${story.id}`,
        duration_ms: 1800,
        lines: [
          {
            text: first,
            start_ms: 0,
            end_ms: 1800,
            words: first.split(' ').map((word, index, words) => ({
              word,
              start_ms: Math.round((1800 * index) / words.length),
              end_ms: Math.round((1800 * (index + 1)) / words.length),
            })),
          },
        ],
        label: 'AI-generated narration in the consented parent voice',
        audio_url: `/api/storybook/narrations/narr-${story.id}/audio`,
      };
      return json(route, story.narration);
    }
    if (method === 'GET' && /^\/api\/storybook\/narrations\/[^/]+\/audio$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'audio/wav', body: 'RIFF' });
    }
    if (method === 'GET' && /^\/api\/storybook\/stories\/[^/]+\/illustration$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="132"><rect width="132" height="132" fill="#8fe3c8"/></svg>' });
    }
    if (method === 'GET' && /^\/api\/storybook\/stories\/[^/]+\/export$/.test(path)) {
      return route.fulfill({ status: 200, contentType: 'application/zip', body: 'story-pack' });
    }
    if (method === 'GET' && path === '/api/docent/pack') return json(route, docentPack);
    if (method === 'PUT' && path === '/api/docent/pack') {
      Object.assign(docentPack, request.postDataJSON() as Record<string, unknown>);
      return json(route, docentPack);
    }
    if (method === 'GET' && path === '/api/docent/corpus') return json(route, { items: docentItems });
    if (method === 'POST' && path === '/api/docent/corpus') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const item = {
        id: `docent-item-${docentItems.length + 1}`,
        question: String(body.question || ''),
        answer: String(body.answer || ''),
        source_title: String(body.source_title || ''),
        source_url: String(body.source_url || ''),
        curator_name: String(body.curator_name || 'Curator'),
        approved: Boolean(body.approved),
        approved_by: body.approved ? String(body.curator_name || 'Curator') : null,
        approved_at: body.approved ? NOW : null,
        created_at: NOW,
      };
      docentItems.unshift(item);
      return json(route, item, 201);
    }
    if (method === 'PUT' && /^\/api\/docent\/corpus\/[^/]+$/.test(path)) {
      const item = docentItems.find((entry) => entry.id === path.split('/').pop());
      if (!item) return json(route, { detail: 'Corpus item not found' }, 404);
      Object.assign(item, request.postDataJSON() as Record<string, unknown>, {
        approved: false,
        approved_by: null,
        approved_at: null,
      });
      return json(route, item);
    }
    if (method === 'POST' && /^\/api\/docent\/corpus\/[^/]+\/approve$/.test(path)) {
      const item = docentItems.find((entry) => entry.id === path.split('/')[4]);
      if (!item) return json(route, { detail: 'Corpus item not found' }, 404);
      const body = request.postDataJSON() as { curator_name: string };
      item.approved = true;
      item.approved_by = body.curator_name;
      item.approved_at = NOW;
      return json(route, item);
    }
    if (method === 'DELETE' && /^\/api\/docent\/corpus\/[^/]+$/.test(path)) {
      const index = docentItems.findIndex((entry) => entry.id === path.split('/').pop());
      if (index >= 0) docentItems.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'POST' && path === '/api/docent/ask') {
      const body = request.postDataJSON() as { question: string };
      const match = docentItems.find(
        (entry) => entry.approved && entry.question.toLowerCase().includes(body.question.toLowerCase().slice(0, 12)),
      );
      return json(route, {
        pack_id: 'main',
        question: body.question,
        answered: Boolean(match),
        answer: match ? match.answer : 'I do not have a curator-approved answer for that yet. Please ask a member of staff.',
        citations: match
          ? [{ item_id: match.id, source_title: match.source_title, source_url: match.source_url, approved_by: match.approved_by, question: match.question }]
          : [],
        fictional_character_label: docentPack.fictional_label,
        ai_disclosure: docentPack.ai_disclosure,
        ai_label: 'AI-generated',
      });
    }
    if (method === 'GET' && path === '/api/docent/report') {
      const approved = docentItems.filter((item) => item.approved).length;
      return json(route, {
        pack_id: 'main',
        total_questions: 4,
        unanswered: 1,
        answered: 3,
        coverage_percent: 75,
        approved_items: approved,
        total_items: docentItems.length,
        top_questions: [{ question: 'when was the tower built', count: 3, answered: 3 }],
        top_unanswered: [{ question: 'who painted the ceiling', count: 1 }],
      });
    }
    if (method === 'GET' && path === '/api/docent/transparency') {
      return json(route, { format: 'avatar-docent-transparency-v1', fictional_character: true, sources: [] });
    }
    if (method === 'GET' && path === '/api/docent/entry') {
      const studioUrl = url.searchParams.get('studio_url') || 'http://localhost:3000';
      const entryUrl = `${studioUrl.replace(/\/$/, '')}/docent/main`;
      return json(route, {
        pack_id: 'main',
        entry_path: '/docent/main',
        entry_url: entryUrl,
        qr_payload: entryUrl,
        nfc_ndef_record: { tnf: 1, type: 'U', payload: entryUrl },
        offline_lan: true,
        fictional_character_label: docentPack.fictional_label,
        ai_label: 'AI-generated',
      });
    }
    if (method === 'GET' && path === '/api/reminiscence/themes') {
      return json(route, {
        themes: [
          {
            id: 'childhood',
            title: 'Childhood',
            prompts: ['What games did you love as a child?', 'Who lived on your street growing up?'],
            music_hint: 'A song from their school years',
          },
          {
            id: 'family',
            title: 'Family',
            prompts: ['Who made you feel most at home?'],
            music_hint: 'A song played at family gatherings',
          },
        ],
      });
    }
    if (method === 'GET' && path === '/api/reminiscence/settings') return json(route, reminiscenceSettings);
    if (method === 'PUT' && path === '/api/reminiscence/settings') {
      Object.assign(reminiscenceSettings, request.postDataJSON() as Record<string, unknown>);
      return json(route, reminiscenceSettings);
    }
    if (method === 'GET' && path === '/api/reminiscence/stats') return json(route, reminiscenceStats);
    if (method === 'GET' && path === '/api/reminiscence/sessions') {
      return json(route, { sessions: reminiscenceSessions });
    }
    if (method === 'POST' && path === '/api/reminiscence/sessions') {
      const buffer = request.postDataBuffer()?.toString('utf8') || '';
      const themeMatch = /name="theme"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const staffMatch = /name="staff_name"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const notesMatch = /name="handoff_notes"\r?\n\r?\n([^\r\n]*)/.exec(buffer);
      const theme = themeMatch?.[1] || 'childhood';
      const themeTitle = theme === 'family' ? 'Family' : 'Childhood';
      const staff = staffMatch?.[1] || 'Nurse Lee';
      const session = {
        id: `reminiscence-${reminiscenceSessions.length + 1}`,
        theme,
        theme_title: themeTitle,
        created_at: NOW,
        staff_name: staff,
        prompts: ['What games did you love as a child?'],
        music_title: null,
        photo_present: false,
        photo_bytes: 0,
        transcript_retained: Boolean(reminiscenceSettings.transcript_retention),
        transcript_preview: null,
        usage: { words: 2, characters: 12 },
        handoff_notes: null,
        stats: reminiscenceStats,
        handoff: {
          to: staff,
          summary: `Reminiscence session on ${themeTitle} with 2 prompts.`,
          retention: reminiscenceSettings.transcript_retention
            ? 'transcript retained (staff opt-in)'
            : 'usage stats only; transcript not stored',
          camera_recording: false,
          follow_up: 'Offer a quiet break and ask what the resident would like to do next.',
          notes: notesMatch?.[1] || null,
          notes_stored: Boolean(reminiscenceSettings.transcript_retention),
        },
      };
      reminiscenceSessions.unshift(session);
      reminiscenceStats.sessions_total += 1;
      return json(route, session, 201);
    }
    if (method === 'POST' && path === '/api/tts') {
      return route.fulfill({ status: 200, contentType: 'audio/wav', body: 'RIFF' });
    }
    if (method === 'GET' && path === '/api/dub/languages') {
      return json(route, {
        languages: [
          { id: 'en', title: 'English' },
          { id: 'es', title: 'Spanish' },
          { id: 'fr', title: 'French' },
          { id: 'ru', title: 'Russian' },
        ],
      });
    }
    if (method === 'GET' && path === '/api/dub/jobs') return json(route, { jobs: dubList });
    if (method === 'POST' && path === '/api/dub/jobs') {
      const body = request.postDataJSON() as Record<string, any>;
      const job = {
        id: `dub-${dubList.length + 1}`,
        title: body.title || `Dub · ${String(body.target_language || 'es').toUpperCase()}`,
        source_language: body.source_language || 'en',
        source_language_title: body.source_language === 'ru' ? 'Russian' : 'English',
        target_language: body.target_language || 'es',
        target_language_title: body.target_language === 'fr' ? 'French' : 'Spanish',
        original_script: body.script || '',
        dub_script: `[Demo translation to Spanish — connect a language model for a real translation, or edit this dub script below]\n${body.script || ''}`,
        translation_mode: 'demo',
        note: 'Demo translation: connect a language model for real translation, or edit the dub script below.',
        voice_id: body.voice_id || 'default',
        status: 'ready',
        created_at: NOW,
        updated_at: NOW,
      };
      dubList.unshift(job);
      return json(route, job, 201);
    }
    if (method === 'PUT' && /^\/api\/dub\/jobs\/[^/]+$/.test(path)) {
      const job = dubList.find((item) => item.id === path.split('/').pop());
      if (!job) return json(route, { detail: 'Dub job not found' }, 404);
      Object.assign(job, request.postDataJSON() as Record<string, unknown>, { updated_at: NOW });
      return json(route, job);
    }
    if (method === 'DELETE' && /^\/api\/dub\/jobs\/[^/]+$/.test(path)) {
      const index = dubList.findIndex((item) => item.id === path.split('/').pop());
      if (index >= 0) dubList.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'GET' && path === '/api/lessons') return json(route, { lessons: lessonList });
    if (method === 'POST' && path === '/api/lessons') {
      const body = request.postDataJSON() as Record<string, any>;
      const topic = String(body.topic || 'Topic');
      const item = {
        id: `lesson-${lessonList.length + 1}`,
        topic,
        title: `${topic}: a quick lesson`,
        level: body.level || 'beginner',
        notes: body.notes || '',
        source: 'demo',
        summary: `A starter lesson on ${topic}.`,
        sections: [
          { heading: 'What it is', body: `${topic} is the subject of this short lesson.` },
          { heading: 'Why it matters', body: `Understanding ${topic} helps you explain it clearly.` },
        ],
        key_points: [`Define ${topic}.`, 'Find one real example.', 'Explain it in your own words.'],
        quiz: [
          { question: 'What is this lesson about?', options: [topic, 'Shopping', 'Weather', 'Sports'], answer_index: 0, explanation: `This lesson introduces ${topic}.` },
          { question: 'What should you do next?', options: ['Try a short practice task', 'Delete it', 'Skip it', 'Ignore it'], answer_index: 0, explanation: 'Practice helps you remember.' },
          { question: 'How many key points are listed?', options: ['Three', 'One', 'Ten', 'None'], answer_index: 0, explanation: 'There are three key points.' },
        ],
        practice_task: `Explain ${topic} in three sentences.`,
        narration_script: `Lesson on ${topic}.`,
        created_at: NOW,
        updated_at: NOW,
      };
      lessonList.unshift(item);
      return json(route, item, 201);
    }
    if (method === 'GET' && /^\/api\/lessons\/[^/]+$/.test(path)) {
      const item = lessonList.find((entry) => entry.id === path.split('/').pop());
      return item ? json(route, item) : json(route, { detail: 'Lesson not found' }, 404);
    }
    if (method === 'DELETE' && /^\/api\/lessons\/[^/]+$/.test(path)) {
      const index = lessonList.findIndex((item) => item.id === path.split('/').pop());
      if (index >= 0) lessonList.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'GET' && path === '/api/podcast/episodes') {
      return json(route, { episodes: podcastList });
    }
    if (method === 'POST' && path === '/api/podcast/episodes') {
      const body = request.postDataJSON() as Record<string, any>;
      const host = String(body.host_name || 'Nova');
      const topic = String(body.topic || 'Episode');
      const episode = {
        id: `episode-${podcastList.length + 1}`,
        title: topic,
        topic,
        host_name: host,
        guest_name: body.guest_name || 'Guest',
        persona_id: body.persona_id || '',
        status: 'in_progress',
        turns: [{ id: 'turn-1', role: 'host', text: `Welcome! Today we're talking about ${topic}. What got you interested in it?`, created_at: NOW }],
        summary: '',
        show_notes: [],
        clips: [],
        created_at: NOW,
        updated_at: NOW,
      };
      podcastList.unshift(episode);
      return json(route, episode, 201);
    }
    if (method === 'POST' && /^\/api\/podcast\/episodes\/[^/]+\/turns$/.test(path)) {
      const episode = podcastList.find((item) => item.id === path.split('/')[4]);
      if (!episode) return json(route, { detail: 'Episode not found' }, 404);
      const body = request.postDataJSON() as { text: string };
      const count = episode.turns.filter((turn: any) => turn.role === 'guest').length + 1;
      episode.turns.push(
        { id: `turn-g-${count}`, role: 'guest', text: body.text, created_at: NOW },
        { id: `turn-h-${count}`, role: 'host', text: 'That is interesting — can you give a concrete example?', created_at: NOW },
      );
      return json(route, episode);
    }
    if (method === 'POST' && /^\/api\/podcast\/episodes\/[^/]+\/finish$/.test(path)) {
      const episode = podcastList.find((item) => item.id === path.split('/')[4]);
      if (!episode) return json(route, { detail: 'Episode not found' }, 404);
      const answers = episode.turns.filter((turn: any) => turn.role === 'guest').map((turn: any) => turn.text);
      episode.status = 'ready';
      episode.summary = `${episode.host_name} and ${episode.guest_name} talk about ${episode.topic}.`;
      episode.show_notes = answers.length > 0 ? answers.slice(0, 4) : [`Topic: ${episode.topic}`];
      episode.clips = [{ quote: answers[0] || episode.topic, why: 'Strong answer from the episode' }];
      return json(route, episode);
    }
    if (method === 'GET' && /^\/api\/podcast\/episodes\/[^/]+$/.test(path)) {
      const episode = podcastList.find((item) => item.id === path.split('/').pop());
      return episode ? json(route, episode) : json(route, { detail: 'Episode not found' }, 404);
    }
    if (method === 'DELETE' && /^\/api\/podcast\/episodes\/[^/]+$/.test(path)) {
      const index = podcastList.findIndex((item) => item.id === path.split('/').pop());
      if (index >= 0) podcastList.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'POST' && path === '/api/shares') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const share = {
        id: `share-${Date.now()}`,
        token: 'shared-memoir',
        url: '/share/shared-memoir',
        resource_type: String(body.resource_type || 'memoir'),
        resource_id: String(body.resource_id || 'chapter-1'),
        label: String(body.label || 'Family chapter'),
        protected: Boolean(body.password),
        expires_at: null,
        max_views: null,
        views: 0,
        revoked: false,
        created_at: NOW,
      };
      shares.push(share);
      return json(route, share, 201);
    }
    if (method === 'GET' && /^\/api\/share\/[^/]+$/.test(path)) {
      return json(route, {
        kind: 'memoir',
        title: 'The river',
        prompt: 'What was your first job?',
        transcript: 'We swam in the river every summer.',
        story: '',
        created_at: NOW,
        duration_seconds: 12,
        has_audio: false,
        has_photos: false,
        photo_captions: [],
        audio_url: null,
        photos: [],
        mode: 'real_recording',
        label: 'Real recording (original voice)',
        synthetic: false,
        family_default: 'real_recording',
        note: "Shared read-only chapter. The recording is in the person's own voice.",
      });
    }
    if (method === 'GET' && /^\/api\/shares\/[^/]+$/.test(path)) {
      return json(route, { detail: 'Share link not found' }, 404);
    }
    if (method === 'DELETE' && /^\/api\/shares\/[^/]+$/.test(path)) {
      const id = path.split('/').pop();
      const index = shares.findIndex((item) => item.id === id);
      if (index >= 0) shares.splice(index, 1);
      return route.fulfill({ status: 204, body: '' });
    }
    if (method === 'GET' && path === '/api/shares') {
      const resourceType = url.searchParams.get('resource_type');
      const resourceId = url.searchParams.get('resource_id');
      return json(
        route,
        shares.filter(
          (item) => (!resourceType || item.resource_type === resourceType) && (!resourceId || item.resource_id === resourceId),
        ),
      );
    }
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
