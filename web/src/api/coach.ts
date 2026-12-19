import type { CoachScorecard, CoachScenario, CoachSession, CoachSessionStart } from '../types';
import { jsonBody, request } from './http';

export function listCoachScenarios(): Promise<CoachScenario[]> {
  return request<CoachScenario[]>('/api/coach/scenarios');
}

export function listCoachSessions(personaId?: string): Promise<CoachSession[]> {
  const path = personaId
    ? `/api/coach/sessions?persona_id=${encodeURIComponent(personaId)}`
    : '/api/coach/sessions';
  return request<CoachSession[]>(path);
}

export function startCoachSession(
  personaId: string,
  scenarioId: string,
  conversationId?: string,
): Promise<CoachSessionStart> {
  return request<CoachSessionStart>('/api/coach/sessions', {
    method: 'POST',
    ...jsonBody({
      persona_id: personaId,
      scenario_id: scenarioId,
      ...(conversationId ? { conversation_id: conversationId } : {}),
    }),
  });
}

export function scoreCoachConversation(conversationId: string): Promise<CoachScorecard> {
  return request<CoachScorecard>(
    `/api/coach/conversations/${encodeURIComponent(conversationId)}/feedback`,
    { method: 'POST' },
  );
}
