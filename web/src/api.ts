/** API facade: domain modules live in ./api/*.ts (P1-17). */
export { ApiError } from './api/http';
import { personaApi } from './api/persona';
import { conversationApi } from './api/conversation';
import { voiceApi } from './api/voice';
import { presenterApi } from './api/presenter';
import { knowledgeApi } from './api/knowledge';
import { memoryApi } from './api/memory';
import { trustApi } from './api/trust';
import { sharesApi } from './api/shares';
import { tasksApi } from './api/tasks';
import { mcpApi } from './api/mcp';
import { channelsApi } from './api/channels';
import { coachApi } from './api/coach';
import { coreApi } from './api/core';

export const api = {
  ...personaApi,
  ...conversationApi,
  ...voiceApi,
  ...presenterApi,
  ...knowledgeApi,
  ...memoryApi,
  ...trustApi,
  ...sharesApi,
  ...tasksApi,
  ...mcpApi,
  ...channelsApi,
  ...coachApi,
  ...coreApi,
};
