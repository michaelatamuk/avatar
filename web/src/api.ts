import type {
  AnalyticsSummary,
  ApprovalResponse,
  AuditEntry,
  AuthStatus,
  AuthUser,
  BackgroundTask,
  Channel,
  ChannelAbility,
  ChatResponse,
  ComplianceStatus,
  CoachScenario,
  CoachScorecard,
  CoachSession,
  CoachSessionStart,
  Conversation,
  ConversationDetail,
  EgressPolicy,
  EgressSummary,
  ForgetReceipt,
  KnowledgeDocument,
  McpApproval,
  McpCallResult,
  McpConnector,
  McpToolPolicy,
  Memory,
  MemoryCandidate,
  Meta,
  Persona,
  PersonaCreateInput,
  PersonaDataSummary,
  PresenterBrand,
  PresenterScript,
  PresenterStyle,
  ProvenanceManifest,
  RenderJob,
  VerifyResult,
  VoiceDelivery,
  WellbeingStatus,
  SavedNote,
  ShareLink,
  SharedConversation,
  SharedRender,
  Transcription,
  VoicesResponse,
  VoiceStatus,
} from './types';

import { ensureOk, jsonBody, request } from './api/http';

export { ApiError } from './api/http';

export const api = {
  meta: () => request<Meta>('/api/meta'),
  personaTemplates: () =>
    request<Array<Record<string, unknown>>>('/api/persona-templates'),
  personas: () => request<Persona[]>('/api/personas'),
  createPersona: (input: PersonaCreateInput) =>
    request<Persona>('/api/personas', { method: 'POST', ...jsonBody(input) }),
  persona: (personaId: string) => request<Persona>(`/api/personas/${personaId}`),
  updatePersona: (personaId: string, patch: Partial<PersonaCreateInput>) =>
    request<Persona>(`/api/personas/${personaId}`, { method: 'PATCH', ...jsonBody(patch) }),
  voices: () => request<VoicesResponse>('/api/voices'),
  draftPresenter: (personaId: string, brief: string, style = 'neutral') =>
    request<{ script: string }>('/api/presenter/draft', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, brief, style }),
    }),
  memories: (personaId: string) => request<Memory[]>(`/api/personas/${personaId}/memories`),
  knowledgeDocuments: (personaId: string) =>
    request<KnowledgeDocument[]>(`/api/personas/${personaId}/knowledge`),
  knowledgeStatus: () =>
    request<{ configured: boolean; model: string; provider: string }>(
      '/api/knowledge/status',
    ),
  uploadKnowledgeDocument: (personaId: string, file: File, title = '') => {
    const form = new FormData();
    if (title.trim()) form.append('title', title.trim());
    form.append('file', file, file.name);
    return request<KnowledgeDocument>(`/api/personas/${personaId}/knowledge`, {
      method: 'POST',
      body: form,
    });
  },
  deleteKnowledgeDocument: (personaId: string, documentId: string) =>
    request<void>(`/api/personas/${personaId}/knowledge/${documentId}`, {
      method: 'DELETE',
    }),
  memoryCandidates: (personaId: string) =>
    request<MemoryCandidate[]>(`/api/personas/${personaId}/memory-candidates`),
  acceptMemoryCandidate: (personaId: string, candidateId: string, content?: string) =>
    request<Memory>(`/api/personas/${personaId}/memory-candidates/${candidateId}/accept`, {
      method: 'POST',
      ...jsonBody(content === undefined ? {} : { content }),
    }),
  dismissMemoryCandidate: (personaId: string, candidateId: string) =>
    request<void>(`/api/personas/${personaId}/memory-candidates/${candidateId}`, {
      method: 'DELETE',
    }),
  addMemory: (personaId: string, content: string, sourceQuote = '') =>
    request<Memory>(`/api/personas/${personaId}/memories`, {
      method: 'POST',
      ...jsonBody({ content, source_quote: sourceQuote }),
    }),
  updateMemory: (personaId: string, memoryId: string, content: string) =>
    request<Memory>(`/api/personas/${personaId}/memories/${memoryId}`, {
      method: 'PATCH',
      ...jsonBody({ content }),
    }),
  clearMemories: (personaId: string) =>
    request<void>(`/api/personas/${personaId}/memories`, { method: 'DELETE' }),
  deleteMemory: (personaId: string, memoryId: string) =>
    request<void>(`/api/personas/${personaId}/memories/${memoryId}`, { method: 'DELETE' }),
  rememberMessage: (conversationId: string, messageId: string) =>
    request<Memory>(
      `/api/conversations/${conversationId}/messages/${messageId}/remember`,
      { method: 'POST' },
    ),
  uploadPersonaPhoto: async (personaId: string, file: File | Blob, filename = 'photo.jpg') => {
    const form = new FormData();
    form.append('photo', file, filename);
    return request<Persona>(`/api/personas/${personaId}/photo`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersonaPhoto: (personaId: string) =>
    request<Persona>(`/api/personas/${personaId}/photo`, { method: 'DELETE' }),
  deletePersona: (personaId: string) =>
    request<void>(`/api/personas/${personaId}`, { method: 'DELETE' }),
  exportPersona: async (
    personaId: string,
    includeMemories = true,
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(
      `/api/personas/${personaId}/export?include_memories=${includeMemories ? 'true' : 'false'}`,
    );
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'persona.json' };
  },
  importPersona: (card: unknown) =>
    request<Persona>('/api/personas/import', { method: 'POST', ...jsonBody(card) }),
  personaDataSummary: (personaId: string) =>
    request<PersonaDataSummary>(`/api/personas/${personaId}/data-summary`),
  forgetPersonaData: (personaId: string, scopes: string[]) =>
    request<ForgetReceipt>(`/api/personas/${personaId}/forget`, {
      method: 'POST',
      ...jsonBody({ scopes }),
    }),
  uploadPersonaVoice: async (personaId: string, file: File | Blob, consent: boolean, filename = 'voice.webm') => {
    const form = new FormData();
    form.append('voice_sample', file, filename);
    form.append('consent', consent ? 'true' : 'false');
    return request<Persona>(`/api/personas/${personaId}/voice`, {
      method: 'POST',
      body: form,
    });
  },
  deletePersonaVoice: (personaId: string) =>
    request<void>(`/api/personas/${personaId}/voice`, { method: 'DELETE' }),
  conversations: () => request<Conversation[]>('/api/conversations'),
  conversation: (id: string) => request<ConversationDetail>(`/api/conversations/${id}`),
  createConversation: (personaId: string) =>
    request<Conversation>(
      '/api/conversations',
      { method: 'POST', ...jsonBody({ persona_id: personaId }) },
    ),
  sendMessage: (conversationId: string, content: string, outOfCharacter = false, workspace?: string) =>
    request<ChatResponse>(
      `/api/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        ...jsonBody({
          content,
          out_of_character: outOfCharacter,
          ...(workspace ? { workspace } : {}),
        }),
      },
    ),
  approveAction: (conversationId: string, approved: boolean, args?: Record<string, unknown>) =>
    request<ApprovalResponse>(
      `/api/conversations/${conversationId}/approvals`,
      {
        method: 'POST',
        ...jsonBody(args ? { approved, arguments: args } : { approved }),
      },
    ),
  renameConversation: (conversationId: string, title: string) =>
    request<Conversation>(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
      ...jsonBody({ title }),
    }),
  deleteConversation: (conversationId: string) =>
    request<void>(`/api/conversations/${conversationId}`, { method: 'DELETE' }),
  lookAtImage: (conversationId: string, image: File | Blob, prompt: string, consent: boolean) => {
    const form = new FormData();
    form.append('image', image, image instanceof File ? image.name : 'image.jpg');
    form.append('prompt', prompt);
    form.append('consent', consent ? 'true' : 'false');
    return request<ChatResponse>(`/api/conversations/${conversationId}/look`, {
      method: 'POST',
      body: form,
    });
  },
  audit: (limit = 100) => request<AuditEntry[]>(`/api/audit?limit=${limit}`),
  auditVerify: () =>
    request<{
      format?: string;
      verified?: boolean;
      entries?: number;
      tail_hash?: string | null;
      [key: string]: unknown;
    }>('/api/audit/verify'),
  auditExport: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/audit/export');
    await ensureOk(response);
    return { blob: await response.blob(), filename: 'avatar-audit.jsonl' };
  },
  doctor: () =>
    request<{
      status: string;
      generated_at?: string;
      checks: { id: string; label: string; status: string; detail: string }[];
      summary?: Record<string, number>;
      vram_guide?: Record<string, unknown>;
    }>('/api/doctor'),
  egressPolicy: () => request<EgressPolicy>('/api/egress/policy'),
  egressSummary: () => request<EgressSummary>('/api/egress/summary'),
  systemAvailability: () =>
    request<{ components: import('./types').SystemAvailabilityComponent[]; reasons: Record<string, string> }>(
      '/api/system/availability',
    ),
  notes: () => request<SavedNote[]>('/api/notes'),
  createNote: (content: string) =>
    request<SavedNote>('/api/notes', { method: 'POST', ...jsonBody({ content }) }),
  deleteNote: (noteId: string) =>
    request<void>(`/api/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
  voiceStatus: () => request<VoiceStatus>('/api/voice/status'),
  synthesize: async (
    text: string,
    language: string,
    personaId?: string,
    voiceId?: string,
    delivery?: VoiceDelivery,
  ): Promise<Blob> => {
    const response = await fetch('/api/tts', {
      method: 'POST',
      ...jsonBody({
        text,
        language,
        persona_id: personaId ?? null,
        voice_id: voiceId ?? 'default',
        emotion: delivery?.emotion ?? 'neutral',
        intensity: delivery?.intensity ?? 0.5,
      }),
    });
    await ensureOk(response);
    return response.blob();
  },
  transcribe: (audio: Blob, filename: string) => {
    const form = new FormData();
    form.append('audio', audio, filename);
    return request<Transcription>('/api/stt', { method: 'POST', body: form });
  },
  renderVideo: async (
    personaId: string,
    text: string,
    language: string,
    voiceId?: string,
    delivery?: VoiceDelivery,
    aspect?: string,
    captions?: string,
  ): Promise<Blob> => {
    const response = await fetch(`/api/personas/${personaId}/video`, {
      method: 'POST',
      ...jsonBody({
        text,
        language,
        voice_id: voiceId ?? 'default',
        emotion: delivery?.emotion ?? 'neutral',
        intensity: delivery?.intensity ?? 0.5,
        aspect: aspect ?? 'original',
        captions: captions ?? 'none',
      }),
    });
    await ensureOk(response);
    return response.blob();
  },
  presenterStyles: () => request<{ styles: PresenterStyle[] }>('/api/presenter/styles'),
  presenterBrand: () => request<PresenterBrand>('/api/presenter/brand'),
  updatePresenterBrand: (input: {
    enabled: boolean;
    brand_name: string;
    tagline: string;
    accent_color: string;
  }) =>
    request<PresenterBrand>('/api/presenter/brand', { method: 'PUT', ...jsonBody(input) }),
  presenterScripts: (personaId: string) =>
    request<PresenterScript[]>(
      `/api/presenter/scripts?persona_id=${encodeURIComponent(personaId)}`,
    ),
  savePresenterScript: (input: {
    persona_id: string;
    title?: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
  }) => request<PresenterScript>('/api/presenter/scripts', { method: 'POST', ...jsonBody(input) }),
  deletePresenterScript: (scriptId: string) =>
    request<void>(`/api/presenter/scripts/${scriptId}`, { method: 'DELETE' }),
  retryPresenterJob: (jobId: string) =>
    request<RenderJob>(`/api/presenter/jobs/${jobId}/retry`, { method: 'POST' }),
  presenterFromSource: (
    personaId: string,
    source: { url?: string; text?: string },
    style = 'neutral',
  ) =>
    request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-source', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, style, ...source }),
    }),
  presenterFromFile: (personaId: string, file: File, style = 'neutral') => {
    const form = new FormData();
    form.append('persona_id', personaId);
    form.append('style', style);
    form.append('file', file, file.name);
    return request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-file', { method: 'POST', body: form });
  },
  presenterFromAudio: (
    personaId: string,
    file: File,
    style = 'neutral',
    mode: 'transcript' | 'script' = 'transcript',
  ) => {
    const form = new FormData();
    form.append('persona_id', personaId);
    form.append('style', style);
    form.append('mode', mode);
    form.append('file', file, file.name);
    return request<{
      script: string;
      source_chars: number;
      title: string;
      language?: string;
      duration_seconds?: number | null;
    }>('/api/presenter/from-audio', { method: 'POST', body: form });
  },
  translatePresenter: (personaId: string, text: string, targetLanguage: string, glossary = '') =>
    request<{ text: string; target_language: string }>('/api/presenter/translate', {
      method: 'POST',
      ...jsonBody({
        persona_id: personaId,
        text,
        target_language: targetLanguage,
        glossary,
      }),
    }),
  presenterSubtitles: async (script: string, format: 'srt' | 'vtt'): Promise<string> => {
    const response = await fetch('/api/presenter/subtitles', {
      method: 'POST',
      ...jsonBody({ script, format }),
    });
    await ensureOk(response);
    return response.text();
  },
  presenterSegments: (script: string) =>
    request<{
      segments: { index: number; text: string; characters: number; est_seconds: number }[];
      total_seconds: number;
      words_per_minute: number;
    }>('/api/presenter/segments', { method: 'POST', ...jsonBody({ script }) }),
  translatePresenterSegments: (
    personaId: string,
    segments: string[],
    targetLanguage: string,
    glossary = '',
  ) =>
    request<{ segments: string[]; target_language: string }>(
      '/api/presenter/segments/translate',
      {
        method: 'POST',
        ...jsonBody({
          persona_id: personaId,
          segments,
          target_language: targetLanguage,
          glossary,
        }),
      },
    ),
  previewPresenter: async (input: {
    persona_id: string;
    script: string;
    style?: string;
    language?: string;
    voice_id?: string;
    aspect?: string;
    captions?: string;
    full?: boolean;
  }): Promise<{ blob: Blob; previewText: string }> => {
    const response = await fetch('/api/presenter/preview', {
      method: 'POST',
      ...jsonBody(input),
    });
    await ensureOk(response);
    const encoded = response.headers.get('x-avatar-preview-text') ?? '';
    let previewText = '';
    try {
      previewText = encoded ? decodeURIComponent(encoded) : '';
    } catch {
      previewText = '';
    }
    return { blob: await response.blob(), previewText };
  },
  presenterJobs: (personaId?: string) =>
    request<RenderJob[]>(
      personaId
        ? `/api/presenter/jobs?persona_id=${encodeURIComponent(personaId)}`
        : '/api/presenter/jobs',
    ),
  presenterJob: (jobId: string) =>
    request<RenderJob>(`/api/presenter/jobs/${encodeURIComponent(jobId)}`),
  createPresenterJob: (input: {
    persona_id: string;
    title: string;
    script: string;
    language?: string;
    voice_id?: string;
    style?: string;
    aspect?: string;
    captions?: string;
  }) => request<RenderJob>('/api/presenter/jobs', { method: 'POST', ...jsonBody(input) }),
  createPresenterBatch: (
    personaId: string,
    items: {
      title: string;
      script: string;
      language?: string;
      voice_id?: string;
      aspect?: string;
      captions?: string;
    }[],
  ) =>
    request<RenderJob[]>('/api/presenter/jobs/batch', {
      method: 'POST',
      ...jsonBody({ persona_id: personaId, items }),
    }),
  deletePresenterJob: (jobId: string) =>
    request<void>(`/api/presenter/jobs/${jobId}`, { method: 'DELETE' }),
  presenterJobSubtitles: async (
    jobId: string,
    format: 'srt' | 'vtt',
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/presenter/jobs/${jobId}/subtitles?format=${format}`);
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? `clip-subtitles.${format}`,
    };
  },
  exportPresenterPack: async (
    jobIds: string[],
    includeVideo = true,
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/presenter/export', {
      method: 'POST',
      ...jsonBody({ job_ids: jobIds, include_video: includeVideo }),
    });
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? 'presenter-export.zip',
    };
  },
  shares: (resourceType?: string, resourceId?: string) => {
    const params = new URLSearchParams();
    if (resourceType) params.set('resource_type', resourceType);
    if (resourceId) params.set('resource_id', resourceId);
    const query = params.toString();
    return request<ShareLink[]>(`/api/shares${query ? `?${query}` : ''}`);
  },
  createShare: (input: {
    resource_type: 'conversation' | 'render';
    resource_id: string;
    label?: string;
    password?: string;
    expires_hours?: number;
    max_views?: number;
  }) => request<ShareLink>('/api/shares', { method: 'POST', ...jsonBody(input) }),
  revokeShare: (shareId: string) =>
    request<void>(`/api/shares/${shareId}`, { method: 'DELETE' }),
  share: (token: string, password?: string) =>
    request<SharedConversation | SharedRender>(
      `/api/share/${encodeURIComponent(token)}${password ? `?password=${encodeURIComponent(password)}` : ''}`,
    ),
  exportConversation: async (
    conversationId: string,
    format: 'md' | 'json' | 'txt' | 'zip' | 'srt' | 'vtt',
  ): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/conversations/${conversationId}/export?format=${format}`);
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? `conversation.${format}` };
  },
  exportDataArchive: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/export');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'avatar-data-archive.zip' };
  },
  downloadDataBackup: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/backup');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return { blob: await response.blob(), filename: match?.[1] ?? 'avatar-backup.zip' };
  },
  restoreDataBackup: (file: File, force: boolean) => {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('force', force ? 'true' : 'false');
    return request<{ home: string; restored_files: number; previous_home: string | null }>(
      '/api/data/restore',
      { method: 'POST', body: form },
    );
  },
  deletionReport: async (): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch('/api/data/deletion-report');
    await ensureOk(response);
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    return {
      blob: await response.blob(),
      filename: match?.[1] ?? 'avatar-deletion-report.json',
    };
  },
  coachScenarios: () => request<CoachScenario[]>('/api/coach/scenarios'),
  coachSessions: (personaId?: string) =>
    request<CoachSession[]>(
      personaId ? `/api/coach/sessions?persona_id=${encodeURIComponent(personaId)}` : '/api/coach/sessions',
    ),
  startCoachSession: (personaId: string, scenarioId: string, conversationId?: string) =>
    request<CoachSessionStart>('/api/coach/sessions', {
      method: 'POST',
      ...jsonBody({
        persona_id: personaId,
        scenario_id: scenarioId,
        conversation_id: conversationId ?? null,
      }),
    }),
  coachFeedback: (conversationId: string) =>
    request<CoachScorecard>(`/api/coach/conversations/${conversationId}/feedback`, {
      method: 'POST',
    }),
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  authRegister: (username: string, password: string) =>
    request<AuthUser>('/api/auth/register', {
      method: 'POST',
      ...jsonBody({ username, password }),
    }),
  authLogin: (username: string, password: string) =>
    request<AuthUser>('/api/auth/login', { method: 'POST', ...jsonBody({ username, password }) }),
  authLogout: () => request<{ status: string }>('/api/auth/logout', { method: 'POST' }),
  tasks: (params?: { status?: string; personaId?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.personaId) query.set('persona_id', params.personaId);
    const suffix = query.toString();
    return request<BackgroundTask[]>(`/api/tasks${suffix ? `?${suffix}` : ''}`);
  },
  taskNotifications: () => request<BackgroundTask[]>('/api/tasks/notifications'),
  createTask: (input: { title: string; due_at: string; persona_id?: string; conversation_id?: string }) =>
    request<BackgroundTask>('/api/tasks', { method: 'POST', ...jsonBody(input) }),
  acknowledgeTask: (taskId: string) =>
    request<BackgroundTask>(`/api/tasks/${taskId}/acknowledge`, { method: 'POST' }),
  cancelTask: (taskId: string) => request<void>(`/api/tasks/${taskId}`, { method: 'DELETE' }),
  wellbeing: () => request<WellbeingStatus>('/api/wellbeing'),
  compliance: () => request<ComplianceStatus>('/api/compliance'),
  updateCompliance: (input: { profile: 'standard' | 'cn_gb45438' }) =>
    request<ComplianceStatus>('/api/compliance/settings', {
      method: 'PUT',
      ...jsonBody(input),
    }),
  updateWellbeing: (input: {
    minor_mode?: boolean;
    daily_minutes?: number;
    quiet_start?: string;
    quiet_end?: string;
    guardian_name?: string;
    guardian_contact?: string;
    emergency_contact?: string;
    guardian_consent?: boolean;
  }) =>
    request<WellbeingStatus>('/api/wellbeing/settings', {
      method: 'PUT',
      ...jsonBody(input),
    }),
  analyticsSummary: (days = 30) =>
    request<AnalyticsSummary>(`/api/analytics/summary?days=${days}`),
  setAnalyticsEnabled: (enabled: boolean) =>
    request<{ enabled: boolean }>('/api/analytics/settings', {
      method: 'PUT',
      ...jsonBody({ enabled }),
    }),
  clearAnalytics: () =>
    request<{ deleted: number }>('/api/analytics/events', { method: 'DELETE' }),
  analyticsCsv: async (days = 30): Promise<{ blob: Blob; filename: string }> => {
    const response = await fetch(`/api/analytics/export.csv?days=${days}`);
    await ensureOk(response);
    return { blob: await response.blob(), filename: 'avatar-analytics.csv' };
  },
  mcpConnectors: () => request<McpConnector[]>('/api/mcp/connectors'),
  createMcpConnector: (input: {
    name: string;
    url: string;
    enabled?: boolean;
    trusted?: boolean;
    allowed_tools?: string[];
    tool_policies?: Record<string, McpToolPolicy>;
  }) => request<McpConnector>('/api/mcp/connectors', { method: 'POST', ...jsonBody(input) }),
  updateMcpConnector: (
    connectorId: string,
    patch: Partial<{
      name: string;
      url: string;
      enabled: boolean;
      trusted: boolean;
      allowed_tools: string[];
      tool_policies: Record<string, McpToolPolicy>;
    }>,
  ) =>
    request<McpConnector>(`/api/mcp/connectors/${connectorId}`, {
      method: 'PATCH',
      ...jsonBody(patch),
    }),
  deleteMcpConnector: (connectorId: string) =>
    request<void>(`/api/mcp/connectors/${connectorId}`, { method: 'DELETE' }),
  checkMcpConnector: (connectorId: string) =>
    request<McpConnector>(`/api/mcp/connectors/${connectorId}/check`, { method: 'POST' }),
  callMcpTool: (connectorId: string, toolName: string, args: Record<string, unknown>) =>
    request<McpCallResult>(`/api/mcp/connectors/${connectorId}/call`, {
      method: 'POST',
      ...jsonBody({ tool_name: toolName, arguments: args }),
    }),
  mcpApprovals: () => request<McpApproval[]>('/api/mcp/approvals'),
  resolveMcpApproval: (approvalId: string, approved: boolean) =>
    request<McpCallResult>(`/api/mcp/approvals/${approvalId}/resolve`, {
      method: 'POST',
      ...jsonBody({ approved }),
    }),
  personaProvenance: (personaId: string) =>
    request<ProvenanceManifest>(`/api/personas/${personaId}/provenance`),
  presenterJobProvenance: (jobId: string) =>
    request<ProvenanceManifest>(`/api/presenter/jobs/${jobId}/provenance`),
  verifyArtifact: async (file: File): Promise<VerifyResult> => {
    const form = new FormData();
    form.append('file', file, file.name);
    const response = await fetch('/api/verify', { method: 'POST', body: form });
    await ensureOk(response);
    return (await response.json()) as VerifyResult;
  },
  channels: (personaId?: string) =>
    request<Channel[]>(
      personaId ? `/api/channels?persona_id=${encodeURIComponent(personaId)}` : '/api/channels',
    ),
  createChannel: (input: {
    persona_id: string;
    name: string;
    title?: string;
    welcome?: string;
    allowed_origins?: string;
    allowed_cidrs?: string;
    rate_limit_per_minute?: number;
    max_concurrent?: number;
    voice_enabled?: boolean;
    abilities?: ChannelAbility[];
  }) => request<Channel>('/api/channels', { method: 'POST', ...jsonBody(input) }),
  updateChannel: (
    channelId: string,
    patch: Partial<{
      name: string;
      title: string;
      welcome: string;
      allowed_origins: string;
      allowed_cidrs: string;
      rate_limit_per_minute: number;
      max_concurrent: number;
      active: boolean;
      voice_enabled: boolean;
      abilities: ChannelAbility[];
    }>,
  ) => request<Channel>(`/api/channels/${channelId}`, { method: 'PATCH', ...jsonBody(patch) }),
  rotateChannel: (channelId: string) =>
    request<Channel>(`/api/channels/${channelId}/rotate`, { method: 'POST' }),
  deleteChannel: (channelId: string) =>
    request<void>(`/api/channels/${channelId}`, { method: 'DELETE' }),
  jobProvenance: (jobId: string) =>
    request<ProvenanceManifest>(`/api/presenter/jobs/${jobId}/provenance`),
  liveSocketUrl: (conversationId: string) => {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${window.location.host}/api/conversations/${conversationId}/live`;
  },
  livePingUrl: () => {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${scheme}://${window.location.host}/api/live/ping`;
  },
  liveTransport: () =>
    request<{
      mode: string;
      sample_rate: number;
      format: string;
      channels: number;
      barge_in: boolean;
      vad: string;
      turn_server_configured: boolean;
      notes: string;
    }>('/api/live/transport'),
};
