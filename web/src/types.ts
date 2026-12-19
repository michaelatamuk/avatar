export type ModeName = 'companion' | 'coach' | 'assistant' | 'presenter';

export interface ModeInfo {
  id: ModeName;
  label: string;
  description: string;
}

export interface Persona {
  id: string;
  name: string;
  tagline: string;
  mode: ModeName;
  language: string;
  system_prompt: string;
  voice_id: string;
  photo_url: string | null;
  voice_ready?: boolean;
  knowledge_enabled?: boolean;
  role_label?: string | null;
  purpose?: string | null;
  default_jobs?: string[];
  enabled_jobs?: string[];
  tools_enabled?: boolean;
  likeness_warning?: string | null;
  is_preset: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryCandidate {
  id: string;
  persona_id: string;
  content: string;
  source_quote: string;
  conversation_id?: string | null;
  message_id?: string | null;
  status: string;
  created_at: string;
}

export interface Memory {
  id: string;
  persona_id: string;
  content: string;
  created_at: string;
  source_type?: 'manual' | 'auto' | 'chat' | string;
  source_quote?: string;
  conversation_id?: string | null;
  message_id?: string | null;
}

export interface Conversation {
  id: string;
  persona_id: string;
  title: string;
  mode: ModeName;
  created_at: string;
  updated_at: string;
}

export interface VoiceDelivery {
  emotion?: string;
  intensity?: number;
}

export interface AnswerSource {
  index: number;
  document_id?: string | null;
  title: string;
  filename: string;
  snippet: string;
  chunk_index?: number | null;
  page?: number | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  emotion?: string;
  intensity?: number;
  gesture?: string;
  pause_ms?: number;
  sources?: AnswerSource[];
  grounding?: string | null;
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface SavedNote {
  id: string;
  content: string;
  created_at: string;
  conversation_id?: string | null;
}

export interface AuditEntry {
  ts: string;
  event: string;
  [key: string]: unknown;
}

export interface EgressDestination {
  component: string;
  configured: boolean;
  host: string | null;
  endpoint?: string | null;
  provider: string;
}

export interface EgressReceipt {
  ts: string;
  event: string;
  component: string;
  host: string;
  characters: number;
  purpose: string;
  redacted: boolean;
  hash?: string;
}

export interface EgressPolicy {
  destinations: EgressDestination[];
  allowlist: string[];
  enabled: boolean;
  redact_cloud: boolean;
  receipts: EgressReceipt[];
}

export interface PendingAction {
  tool_name: string;
  summary: string;
  interrupt_kind: string;
  expires_at?: string | null;
  arguments?: Record<string, unknown>;
  risk?: string;
  editable_fields?: string[];
}

export interface Helpline {
  region: string;
  name: string;
  contact: string;
}

export interface SafetyCard {
  kind: 'crisis';
  language: string;
  title: string;
  message: string;
  decline_label: string;
  helplines: Helpline[];
}

export interface ChatResponse {
  conversation: Conversation;
  user_message: Message;
  assistant_message: Message;
  pending_action?: PendingAction | null;
  safety?: SafetyCard | null;
}

export interface ApprovalResponse {
  conversation: Conversation;
  assistant_message: Message;
  pending_action?: PendingAction | null;
}

export interface Meta {
  app: string;
  version: string;
  modes: ModeInfo[];
  provider: {
    llm_provider: string;
    llm_model: string;
    llm_configured: boolean;
    mock: boolean;
  };
  capabilities: {
    photo_upload: boolean;
    text_chat: boolean;
    memory_notes: boolean;
    auto_memory?: boolean;
    memory_proposals?: boolean;
    voice: boolean;
    speech_to_text: boolean;
    lip_sync: boolean;
    vision?: boolean;
    tools: boolean;
    presenter_export: boolean;
    reasons?: Record<string, string>;
  };
}

export interface EgressSummary extends EgressPolicy {
  configured?: EgressDestination[];
  local_only?: boolean;
  mock?: boolean;
  provider?: string;
  vision?: { configured: boolean; host: string | null; per_request: boolean };
  egress_receipts?: number;
}

export interface SystemAvailabilityComponent {
  id: string;
  label: string;
  status: 'available' | 'needs_setup' | 'contract_only' | string;
  detail: string;
  setup: string;
}

export interface VoiceStatus {
  configured: boolean;
  available: boolean;
  device: string | null;
  stt: boolean;
  tts: boolean;
  lipsync: boolean;
  voice_clone: boolean;
  error: string | null;
}

export interface Transcription {
  text: string;
  language: string | null;
  duration_seconds: number | null;
}

export interface VoiceOption {
  id: string;
  name: string;
  languages: string[];
  clone: boolean;
}

export interface VoicesResponse {
  voices: VoiceOption[];
  default_voice: string;
}

export interface PersonaCreateInput {
  name: string;
  tagline: string;
  mode: ModeName;
  language: string;
  system_prompt: string;
  voice_id?: string;
  knowledge_enabled?: boolean;
  role_label?: string;
  purpose?: string;
  default_jobs?: string[];
  enabled_jobs?: string[];
  tools_enabled?: boolean;
}

export interface ComplianceStatus {
  profile: string;
  active: boolean;
  notice_text: string;
  spoken_notice: { enabled: boolean; language: string; text: string };
  opening_banner: { enabled: boolean; seconds: number; label: string };
  available?: boolean;
}

export interface WellbeingStatus {
  minor_mode: boolean;
  daily_minutes: number;
  quiet_hours_start: string;
  quiet_hours_end: string;
  quiet_hours_active: boolean;
  guardian_name?: string;
  guardian_contact?: string;
  emergency_contact?: string;
  guardian_consent?: boolean;
}

export interface AnalyticsTopQuestion {
  question: string;
  count: number;
}

export interface AnalyticsPersonaRow {
  persona_id: string;
  persona_name: string;
  share_views: number;
  embed_opens: number;
  embed_messages: number;
  live_calls: number;
  call_seconds: number;
}

export interface AnalyticsSummary {
  enabled: boolean;
  days: number;
  total_events: number;
  share_views: number;
  embed_opens: number;
  embed_messages: number;
  live_calls: number;
  call_seconds: number;
  call_minutes: number;
  top_questions: AnalyticsTopQuestion[];
  by_persona: AnalyticsPersonaRow[];
}

export interface KnowledgeDocument {
  id: string;
  persona_id: string;
  title: string;
  filename: string;
  kind: string;
  sha256: string;
  chars: number;
  chunk_count: number;
  created_at: string;
}

export interface PresenterBrand {
  enabled: boolean;
  brand_name: string;
  tagline: string;
  accent_color: string;
  overlay_available?: boolean;
}

export interface PresenterStyle {
  id: string;
  name: string;
  description: string;
}

export interface RenderJob {
  id: string;
  persona_id: string;
  title: string;
  script: string;
  style: string;
  language: string;
  voice_id: string;
  aspect?: string;
  captions?: string;
  status: 'queued' | 'rendering' | 'ready' | 'failed' | string;
  error: string | null;
  created_at: string;
  updated_at: string;
  video_url: string | null;
  thumbnail_url?: string | null;
}

export interface PresenterProjectClip {
  job_id: string;
  order_index: number;
  job: RenderJob | null;
}

export interface PresenterProject {
  id: string;
  persona_id: string;
  name: string;
  settings: Record<string, unknown>;
  clips: PresenterProjectClip[];
  created_at: string;
  updated_at: string;
}

export interface PresenterShow {
  id: string;
  persona_id: string;
  name: string;
  template_id: string;
  voice_id: string;
  aspect: string;
  captions: string;
  language: string;
  style: string;
  brand_enabled: boolean;
  cadence_days: number | null;
  created_at: string;
  updated_at: string;
}

export interface ShareLink {
  id: string;
  token: string;
  url: string;
  resource_type: 'conversation' | 'render' | 'memoir';
  resource_id: string;
  label: string;
  protected: boolean;
  expires_at: string | null;
  max_views: number | null;
  views: number;
  revoked: boolean;
  created_at: string;
}

export interface SharedConversation {
  kind: 'conversation';
  title: string;
  persona_name: string;
  persona_tagline: string;
  mode: ModeName;
  created_at: string;
  messages: Message[];
  label: string;
}

export interface SharedRender {
  kind: 'render';
  title: string;
  persona_name: string;
  persona_tagline: string;
  script: string;
  status: string;
  video_url: string | null;
  label: string;
}

export interface SharedMemoir {
  kind: 'memoir';
  title: string;
  prompt: string;
  transcript: string;
  story: string;
  created_at: string;
  duration_seconds: number;
  has_audio: boolean;
  has_photos: boolean;
  photo_captions: string[];
  audio_url: string | null;
  photos: { index: number; caption: string; url: string }[];
  mode: 'real_recording';
  label: string;
  synthetic: boolean;
  family_default: string;
  note: string;
}

export interface CoachRubricItem {
  id: string;
  label: string;
  description: string;
}

export interface CoachScenario {
  id: string;
  title: string;
  description: string;
  level: string;
  role: string;
  rubric: CoachRubricItem[];
  starters: string[];
}

export interface CoachScoreItem {
  criterion: string;
  score: number;
  evidence: string;
}

export interface CoachScorecard {
  scenario_id: string;
  scenario_title: string;
  overall: number;
  scores: CoachScoreItem[];
  strengths: string[];
  improvements: string[];
  next_drill: string;
  created_at?: string | null;
}

export interface CoachSession {
  id: string;
  persona_id: string;
  conversation_id: string;
  scenario: CoachScenario;
  created_at: string;
  completed_at: string | null;
  scorecard: CoachScorecard | null;
}

export interface CoachPlan {
  id: string;
  persona_id: string;
  goal_id: string;
  label: string;
  scenario_id: string;
  topic: string;
  focus_areas: string[];
  total_sessions: number;
  completed_session_ids: string[];
  completed_count: number;
  status: string;
  due_date?: string | null;
  confidence?: number | null;
  reflection?: string;
  next_drill?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoachPlanProgress {
  plan: CoachPlan;
  completed_sessions: number;
  completion_rate: number;
  criteria_trend: Record<string, { conversation_id: string; score: number; at: string }[]>;
  confidence?: number | null;
  next_drill?: string | null;
}

export interface CoachSessionStart {
  session: CoachSession;
  conversation: Conversation;
  assistant_message: Message;
}

export interface AuthUser {
  id: string;
  username: string;
  role: string;
}

export interface AuthStatus {
  auth_mode: 'local' | 'accounts' | string;
  authenticated: boolean;
  user?: AuthUser | null;
  registration_open: boolean;
}

export interface VoiceConsentInfo {
  id: string;
  subject_attestation: string;
  scopes: string[];
  sample_sha256: string;
  evidence_hash: string;
  created_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  active: boolean;
}

export interface BackgroundTask {
  id: string;
  persona_id?: string | null;
  conversation_id?: string | null;
  kind: string;
  title: string;
  status: 'scheduled' | 'done' | 'cancelled' | 'failed' | string;
  due_at: string;
  acknowledged: boolean;
  created_at: string;
  completed_at?: string | null;
}

export interface PersonaDataSummary {
  persona_id: string;
  counts: {
    conversations: number;
    messages: number;
    memories: number;
    memory_candidates?: number;
    knowledge_documents?: number;
    renders: number;
    share_links: number;
    channels: number;
    coach_sessions: number;
    pending_approvals: number;
  };
  bytes: { photo: number; voice_sample: number; renders: number };
  voice: { custom: boolean; consented: boolean };
  scopes: {
    memories: number;
    knowledge?: number;
    conversations: number;
    renders: number;
    voice: number;
    shares: number;
  };
}

export interface ForgetReceipt {
  receipt_id: string;
  persona_id: string;
  scopes: string[];
  deleted: Record<string, number>;
  created_at: string;
}

export interface ChannelAbility {
  name: string;
  description: string;
  approval_required: boolean;
}

export interface Channel {
  id: string;
  persona_id: string;
  name: string;
  title: string;
  welcome: string;
  allowed_origins: string;
  allowed_cidrs?: string;
  rate_limit_per_minute?: number;
  max_concurrent?: number;
  voice_enabled?: boolean;
  abilities?: ChannelAbility[];
  token: string;
  active: boolean;
  created_at: string;
  embed_path: string;
}

export interface ProvenanceManifest {
  format?: string;
  version?: number;
  label: string;
  content_id?: string;
  consent_id?: string | null;
  content?: {
    type: string;
    id: string;
    sha256?: string | null;
    aspect?: string;
    captions?: string;
  };
  signature?: { alg: string; key_id: string; value: string };
  layers?: {
    visible_mark?: { label: string; surfaces?: string[]; burned_in?: boolean };
    audio_watermark?: { scheme: string; token?: string | null; embedded?: boolean };
    manifest?: {
      format?: string;
      version?: number;
      embedded_in?: string;
      signature_alg?: string;
    };
    c2pa?: { status?: string; note?: string };
  };
  assertions?: { label: string; data: Record<string, unknown> }[];
  app: { name: string; version: string };
  generated_at: string;
  persona: { id: string; name: string; mode: string; language: string };
  photo: { present: boolean; sha256: string | null };
  voice: {
    type: 'cloned' | 'preset' | string;
    voice_id: string;
    consent: VoiceConsentInfo | null;
    consent_at?: string | null;
    expires_at?: string | null;
    evidence_hash?: string | null;
    sample_sha256?: string | null;
    scopes?: string[];
    consent_version?: string | null;
    consent_expired?: boolean;
  };
  memory: { count: number };
  renders: { total: number; ready: number };
  shares: { active_render_links: number };
  models: Record<string, string>;
  tools: Record<string, { risk: string; approval_required: boolean }>;
  audit: { tail_hash: string | null; verified: boolean };
  render?: {
    job_id: string;
    title: string;
    status: string;
    style: string;
    language: string;
    script_sha256: string;
    characters: number;
    created_at: string | null;
    video_sha256?: string | null;
    watermark_token?: string | null;
    aspect?: string;
    captions?: string;
  };
}

export interface PresenterScript {
  id: string;
  persona_id: string;
  title: string;
  script: string;
  style: string;
  language: string;
  voice_id: string;
  created_at: string;
}

export interface McpTool {
  name: string;
  description: string;
  allowed: boolean;
  approval_required: boolean;
  scope: 'read' | 'write' | 'external' | string;
}

export interface McpToolPolicy {
  scope: 'read' | 'write' | 'external';
  approval_required: boolean;
}

export interface McpConnector {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  trusted: boolean;
  allowed_tools: string[];
  tool_policies: Record<string, McpToolPolicy>;
  server_name: string;
  protocol_version: string;
  status: 'unknown' | 'ok' | 'error' | string;
  last_error: string;
  tools: McpTool[];
  last_checked_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface McpCallResult {
  status: 'completed' | 'approval_required' | 'declined' | 'failed' | string;
  tool_name: string;
  connector_id: string;
  connector_name?: string;
  approval_id?: string | null;
  summary?: string;
  expires_at?: string | null;
  result?: unknown;
  is_error?: boolean;
  detail?: string | null;
}

export interface McpApproval {
  id: string;
  connector_id: string;
  connector_name: string;
  tool_name: string;
  arguments: Record<string, unknown>;
  summary: string;
  status: string;
  expires_at: string;
  created_at: string;
}

export interface VerifyResult {
  verified: boolean;
  kind: 'video' | 'audio' | 'unknown' | string;
  label?: string;
  scheme?: string;
  content_type?: string;
  content_id?: string;
  watermark_token?: string;
  content_sha256?: string;
  created_at?: string | null;
  signature_valid?: boolean;
  hash_valid?: boolean;
  reasons?: string[];
  manifest?: ProvenanceManifest | null;
  aigc?: {
    Label?: string;
    ContentProducer?: string;
    ProduceID?: string;
    ReservedCode1?: string;
    ContentPropagator?: string;
    PropagateID?: string;
    ReservedCode2?: string;
  } | null;
  aigc_valid?: boolean;
  aigc_scheme?: string;
}
