import { describe, expect, it } from 'vitest';
import { api, ApiError } from '../api';
import { personaApi } from './persona';
import { presenterApi } from './presenter';
import { trustApi } from './trust';
import { sharesApi } from './shares';
import { tasksApi } from './tasks';
import { mcpApi } from './mcp';
import { channelsApi } from './channels';
import { knowledgeApi } from './knowledge';
import { memoryApi } from './memory';
import { voiceApi } from './voice';
import { conversationApi } from './conversation';
import { coreApi } from './core';
import { coachApi } from './coach';

describe('API domain modules (P1-17)', () => {
  it('exposes every domain method through the api facade', () => {
    const sources = [
      personaApi,
      presenterApi,
      trustApi,
      sharesApi,
      tasksApi,
      mcpApi,
      channelsApi,
      knowledgeApi,
      memoryApi,
      voiceApi,
      conversationApi,
      coreApi,
      coachApi,
    ];
    const facade = api as Record<string, unknown>;
    for (const source of sources) {
      for (const name of Object.keys(source)) {
        expect(typeof facade[name], name).toBe('function');
      }
    }
    expect(typeof ApiError).toBe('function');
  });

  it('keeps the coach plan helpers alongside the coach facade methods', async () => {
    const coach = await import('./coach');
    expect(typeof coach.listCoachPlans).toBe('function');
    expect(typeof coach.createCoachPlan).toBe('function');
    expect(typeof coach.recordPlanConfidence).toBe('function');
    expect(typeof api.startCoachSession).toBe('function');
  });
});
