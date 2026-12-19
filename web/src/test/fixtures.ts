import type {
  AuthStatus,
  CoachScenario,
  Conversation,
  ConversationDetail,
  EgressPolicy,
  Message,
  Meta,
  Persona,
  RenderJob,
  SavedNote,
  VoiceStatus,
  WellbeingStatus,
} from '../types';

const NOW = '2026-01-15T10:00:00Z';

export function makeMeta(overrides: Partial<Meta> = {}): Meta {
  return {
    app: 'avatar',
    version: '0.1.0',
    modes: [
      { id: 'companion', label: 'Just talk', description: 'Casual conversation.' },
      { id: 'coach', label: 'Practice & feedback', description: 'Rehearse and get feedback.' },
      { id: 'assistant', label: 'Get a task done', description: 'Plan and draft.' },
      { id: 'presenter', label: 'Speak or present', description: 'Turn a brief into a talking-head clip.' },
    ],
    provider: {
      llm_provider: 'mock',
      llm_model: 'mock',
      llm_configured: false,
      mock: true,
    },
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
    ...overrides,
  };
}

export function makePersona(overrides: Partial<Persona> = {}): Persona {
  return {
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
    ...overrides,
  };
}

export function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    id: 'conv-1',
    persona_id: 'persona-nova',
    title: 'New conversation',
    mode: 'companion',
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

export function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'msg-1',
    conversation_id: 'conv-1',
    role: 'assistant',
    content: 'Hello there.',
    created_at: NOW,
    ...overrides,
  };
}

export function makeConversationDetail(
  conversation: Conversation = makeConversation(),
  messages: Message[] = [],
): ConversationDetail {
  return { ...conversation, messages };
}

export function makeRenderJob(overrides: Partial<RenderJob> = {}): RenderJob {
  return {
    id: 'job-1',
    persona_id: 'persona-lyra',
    title: 'Course intro',
    script: 'Welcome to the course.',
    style: 'neutral',
    language: 'en',
    voice_id: 'default',
    aspect: '16:9',
    captions: 'burned',
    status: 'ready',
    error: null,
    created_at: NOW,
    updated_at: NOW,
    video_url: '/api/presenter/jobs/job-1/video',
    thumbnail_url: null,
    ...overrides,
  };
}

export function makeSavedNote(overrides: Partial<SavedNote> = {}): SavedNote {
  return {
    id: 'note-1',
    content: 'Call the client on Friday.',
    created_at: NOW,
    ...overrides,
  };
}

export function makeCoachScenario(overrides: Partial<CoachScenario> = {}): CoachScenario {
  return {
    id: 'job-interview',
    title: 'Job interview rehearsal',
    description: 'Practise answering common interview questions.',
    level: 'B1',
    role: 'Hiring manager',
    rubric: [
      { id: 'structure', label: 'Structure', description: 'Clear, organised answers.' },
      { id: 'examples', label: 'Examples', description: 'Concrete evidence.' },
    ],
    starters: ['Tell me about yourself.'],
    ...overrides,
  };
}

export function makeVoiceStatus(overrides: Partial<VoiceStatus> = {}): VoiceStatus {
  return {
    configured: false,
    available: false,
    device: null,
    stt: false,
    tts: false,
    lipsync: false,
    voice_clone: false,
    error: null,
    ...overrides,
  };
}

export function makeAuthStatus(overrides: Partial<AuthStatus> = {}): AuthStatus {
  return {
    auth_mode: 'local',
    authenticated: true,
    user: null,
    registration_open: false,
    ...overrides,
  };
}

export function makeWellbeingStatus(overrides: Partial<WellbeingStatus> = {}): WellbeingStatus {
  return {
    minor_mode: false,
    daily_minutes: 0,
    quiet_hours_start: '',
    quiet_hours_end: '',
    quiet_hours_active: false,
    ...overrides,
  };
}

export function makeEgressPolicy(overrides: Partial<EgressPolicy> = {}): EgressPolicy {
  return {
    destinations: [],
    allowlist: [],
    enabled: false,
    redact_cloud: false,
    receipts: [],
    ...overrides,
  };
}
