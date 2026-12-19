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
    if (method === 'GET' && path === '/api/presenter/jobs') return json(route, []);

    return json(route, { detail: `Unhandled mock API: ${method} ${path}` }, 404);
  });

  return state;
}
