export interface PracticeGoal {
  id: string;
  label: string;
  scenarioId: string;
  description: string;
}

export const PRACTICE_GOALS: PracticeGoal[] = [
  {
    id: 'interview',
    label: 'Job interview',
    scenarioId: 'interview',
    description: 'Practise answering realistic interview questions with specific feedback.',
  },
  {
    id: 'presentation',
    label: 'Presentation or pitch',
    scenarioId: 'presentation',
    description: 'Rehearse a pitch or talk and tighten your structure.',
  },
  {
    id: 'hard-conversation',
    label: 'A hard conversation',
    scenarioId: 'hard-conversation',
    description: 'Prepare for a difficult conversation in a safe rehearsal.',
  },
  {
    id: 'language',
    label: 'Language practice',
    scenarioId: 'language-cafe',
    description: 'Warm up speaking a language in an everyday situation.',
  },
  {
    id: 'custom',
    label: 'Custom goal',
    scenarioId: 'interview',
    description: 'Start from the closest scenario and adapt it as you go.',
  },
];

export const HARDEST_PARTS = [
  'Thinking on the spot',
  'Giving examples',
  'Sounding confident',
  'Getting to the point',
];

export interface PracticePlan {
  id?: string;
  goalId: string;
  scenarioId: string;
  label: string;
  personaId: string;
  topic: string;
  hardest: string[];
  createdAt: string;
  sessions: number;
  completedSessionIds: string[];
}

export const PRACTICE_PLAN_KEY = 'avatar.practicePlan.v1';

export function loadPracticePlan(): PracticePlan | null {
  try {
    const raw = window.localStorage.getItem(PRACTICE_PLAN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PracticePlan;
    if (!parsed || typeof parsed.scenarioId !== 'string') return null;
    return {
      ...parsed,
      sessions: parsed.sessions ?? 7,
      completedSessionIds: parsed.completedSessionIds ?? [],
      topic: parsed.topic ?? '',
      hardest: parsed.hardest ?? [],
    };
  } catch {
    return null;
  }
}

export function savePracticePlan(plan: PracticePlan): void {
  try {
    window.localStorage.setItem(PRACTICE_PLAN_KEY, JSON.stringify(plan));
  } catch {
    // storage unavailable; plan still works for this session
  }
}

export function markPlanSessionDone(plan: PracticePlan, conversationId: string): PracticePlan {
  if (plan.completedSessionIds.includes(conversationId)) return plan;
  const next = {
    ...plan,
    completedSessionIds: [...plan.completedSessionIds, conversationId],
  };
  savePracticePlan(next);
  return next;
}

export function goalForId(goalId: string): PracticeGoal {
  return PRACTICE_GOALS.find((goal) => goal.id === goalId) ?? PRACTICE_GOALS[0];
}
