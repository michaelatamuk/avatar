import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useConversations } from '../../state/ConversationsProvider';
import type { BackgroundTask, CoachSession, Conversation, RenderJob } from '../../types';

export type ResumeWorkspace = 'practice' | 'present' | 'ask' | 'chat' | 'reminder' | 'talk';

export interface ResumeItem {
  id: string;
  workspace: ResumeWorkspace;
  title: string;
  detail: string;
  actionLabel: string;
  to: string;
  timestamp: string;
}

export interface ResumeState {
  loading: boolean;
  item: ResumeItem | null;
  error: string | null;
}

export function pickResumeItem(input: {
  sessions: CoachSession[];
  jobs: RenderJob[];
  conversations: Conversation[];
  reminders: BackgroundTask[];
}): ResumeItem | null {
  const candidates: ResumeItem[] = [];
  for (const session of input.sessions) {
    if (!session.conversation_id) continue;
    const scored = Boolean(session.scorecard);
    candidates.push({
      id: `practice-${session.id}`,
      workspace: 'practice',
      title: `Practice · ${session.scenario.title}`,
      detail: scored
        ? `Overall ${session.scorecard?.overall ?? '–'}/5`
        : 'Continue your practice session',
      actionLabel: scored ? 'See last feedback' : 'Continue 5-min practice',
      to: scored
        ? `/practice/s/${session.conversation_id}/review`
        : `/practice/s/${session.conversation_id}`,
      timestamp: session.completed_at ?? session.created_at,
    });
  }
  for (const job of input.jobs) {
    candidates.push({
      id: `present-${job.id}`,
      workspace: 'present',
      title: `Present · ${job.title}`,
      detail: `Clip ${job.status}`,
      actionLabel: 'Open clip',
      to: `/present/${job.id}`,
      timestamp: job.updated_at || job.created_at,
    });
  }
  for (const conversation of input.conversations) {
    candidates.push({
      id: `chat-${conversation.id}`,
      workspace: conversation.mode === 'assistant' ? 'ask' : 'chat',
      title:
        conversation.mode === 'assistant'
          ? `Ask · ${conversation.title}`
          : `Chat · ${conversation.title}`,
      detail: conversation.mode === 'assistant' ? 'Documents & answers' : 'Continue the conversation',
      actionLabel: 'Continue',
      to: conversation.mode === 'assistant' ? '/ask' : '/chat',
      timestamp: conversation.updated_at,
    });
  }
  for (const reminder of input.reminders) {
    candidates.push({
      id: `reminder-${reminder.id}`,
      workspace: 'reminder',
      title: `Reminder · ${reminder.title}`,
      detail: `Due ${reminder.due_at}`,
      actionLabel: 'Open reminders',
      to: '/library?tab=reminders',
      timestamp: reminder.due_at || reminder.created_at,
    });
  }
  candidates.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  return candidates[0] ?? null;
}

export function useResumeItem(): ResumeState {
  const { conversations, loadConversations } = useConversations();
  const [state, setState] = useState<ResumeState>({ loading: true, item: null, error: null });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setState((current) => ({ ...current, loading: true, error: null }));
      try {
        const [sessions, jobs, reminders, loadedConversations] = await Promise.all([
          api.coachSessions().catch(() => []),
          api.presenterJobs().catch(() => []),
          api.tasks().catch(() => []),
          loadConversations(),
        ]);
        if (cancelled) return;
        const conversationsResult =
          loadedConversations.length > 0 ? loadedConversations : conversations;
        setState({
          loading: false,
          error: null,
          item: pickResumeItem({
            sessions,
            jobs,
            conversations: conversationsResult,
            reminders,
          }),
        });
      } catch (loadError) {
        if (!cancelled) {
          setState({
            loading: false,
            item: null,
            error: loadError instanceof Error ? loadError.message : 'Could not load recent work.',
          });
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // conversations is read only as a fallback when the refetch returns empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadConversations]);

  return state;
}
