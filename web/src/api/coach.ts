import type {
  CoachPlan,
  CoachPlanProgress,
  CoachScorecard,
  CoachScenario,
  CoachSession,
  CoachSessionStart,
} from '../types';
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
  planId?: string,
): Promise<CoachSessionStart> {
  return request<CoachSessionStart>('/api/coach/sessions', {
    method: 'POST',
    ...jsonBody({
      persona_id: personaId,
      scenario_id: scenarioId,
      ...(conversationId ? { conversation_id: conversationId } : {}),
      ...(planId ? { plan_id: planId } : {}),
    }),
  });
}

export function listCoachPlans(personaId?: string, status?: string): Promise<CoachPlan[]> {
  const params = new URLSearchParams();
  if (personaId) params.set('persona_id', personaId);
  if (status) params.set('status', status);
  const query = params.toString();
  return request<CoachPlan[]>(`/api/coach/plans${query ? `?${query}` : ''}`);
}

export function createCoachPlan(input: {
  persona_id: string;
  goal_id: string;
  label: string;
  scenario_id: string;
  topic?: string;
  focus_areas?: string[];
  total_sessions?: number;
  due_date?: string | null;
}): Promise<CoachPlan> {
  return request<CoachPlan>('/api/coach/plans', { method: 'POST', ...jsonBody(input) });
}

export function updateCoachPlan(
  planId: string,
  patch: Partial<{
    label: string;
    goal_id: string;
    scenario_id: string;
    topic: string;
    focus_areas: string[];
    total_sessions: number;
    status: string;
    due_date: string | null;
    confidence: number;
    reflection: string;
  }>,
): Promise<CoachPlan> {
  return request<CoachPlan>(`/api/coach/plans/${encodeURIComponent(planId)}`, {
    method: 'PATCH',
    ...jsonBody(patch),
  });
}

export function coachPlanProgress(planId: string): Promise<CoachPlanProgress> {
  return request<CoachPlanProgress>(`/api/coach/plans/${encodeURIComponent(planId)}/progress`);
}

export function recordPlanConfidence(planId: string, confidence: number): Promise<CoachPlanProgress> {
  return request<CoachPlanProgress>(`/api/coach/plans/${encodeURIComponent(planId)}/confidence`, {
    method: 'POST',
    ...jsonBody({ confidence }),
  });
}

export function deleteCoachPlan(planId: string): Promise<void> {
  return request<void>(`/api/coach/plans/${encodeURIComponent(planId)}`, { method: 'DELETE' });
}

export function scoreCoachConversation(conversationId: string): Promise<CoachScorecard> {
  return request<CoachScorecard>(
    `/api/coach/conversations/${encodeURIComponent(conversationId)}/feedback`,
    { method: 'POST' },
  );
}

export const coachApi = {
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
};
