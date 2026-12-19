import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api';
import type { ChatResponse, Conversation, ConversationDetail, Message, PendingAction } from '../types';

export interface ConversationsContextValue {
  conversations: Conversation[];
  activeConversationId: string | null;
  activeConversation: Conversation | null;
  messages: Message[];
  pendingAction: PendingAction | null;
  busy: boolean;
  error: string | null;
  loadConversations: () => Promise<Conversation[]>;
  openConversation: (conversationId: string) => Promise<ConversationDetail>;
  startConversation: (personaId: string) => Promise<Conversation>;
  sendMessage: (
    conversationId: string,
    content: string,
    outOfCharacter?: boolean,
    workspace?: string,
    generalKnowledge?: boolean,
  ) => Promise<ChatResponse>;
  resolveApproval: (conversationId: string, approved: boolean, args?: Record<string, unknown>) => Promise<void>;
  renameConversation: (conversationId: string, title: string) => Promise<Conversation>;
  deleteConversation: (conversationId: string) => Promise<void>;
  resetConversation: () => void;
}

const ConversationsContext = createContext<ConversationsContextValue | null>(null);

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const items = await api.conversations();
      setConversations(items);
      return items;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load conversations.');
      return [];
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const openConversation = useCallback(async (conversationId: string) => {
    setError(null);
    setPendingAction(null);
    try {
      const detail = await api.conversation(conversationId);
      setActiveConversationId(conversationId);
      setMessages(detail.messages);
      return detail;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not open conversation.');
      throw loadError;
    }
  }, []);

  const startConversation = useCallback(async (personaId: string) => {
    setError(null);
    const created = await api.createConversation(personaId);
    setConversations((previous) => [created, ...previous.filter((item) => item.id !== created.id)]);
    setActiveConversationId(created.id);
    setMessages([]);
    setPendingAction(null);
    return created;
  }, []);

  const sendMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      outOfCharacter = false,
      workspace?: string,
      generalKnowledge = false,
    ) => {
      const text = content.trim();
      if (!text) throw new Error('Message cannot be empty');
      setBusy(true);
      setError(null);
      const optimisticId = `pending-${Date.now()}`;
      const optimistic: Message = {
        id: optimisticId,
        conversation_id: conversationId,
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((previous) => [...previous, optimistic]);
      try {
        const response = await api.sendMessage(
          conversationId,
          text,
          outOfCharacter,
          workspace,
          generalKnowledge,
        );
        setMessages((previous) => [
          ...previous.filter((message) => message.id !== optimisticId),
          response.user_message,
          response.assistant_message,
        ]);
        setConversations((previous) => [
          response.conversation,
          ...previous.filter((item) => item.id !== response.conversation.id),
        ]);
        setActiveConversationId(response.conversation.id);
        setPendingAction(response.pending_action ?? null);
        return response;
      } catch (sendError) {
        setMessages((previous) => previous.filter((message) => message.id !== optimisticId));
        setError(sendError instanceof Error ? sendError.message : 'Could not send message.');
        throw sendError;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const resolveApproval = useCallback(
    async (conversationId: string, approved: boolean, args?: Record<string, unknown>) => {
      setBusy(true);
      setError(null);
      try {
        const result = await api.approveAction(conversationId, approved, args);
        setMessages((previous) => [...previous, result.assistant_message]);
        setPendingAction(result.pending_action ?? null);
        setConversations((previous) => [
          result.conversation,
          ...previous.filter((item) => item.id !== result.conversation.id),
        ]);
      } catch (approvalError) {
        setError(approvalError instanceof Error ? approvalError.message : 'Could not resolve approval.');
        throw approvalError;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const renameConversation = useCallback(async (conversationId: string, title: string) => {
    const updated = await api.renameConversation(conversationId, title.trim());
    setConversations((previous) =>
      previous.map((item) => (item.id === conversationId ? updated : item)),
    );
    return updated;
  }, []);

  const deleteConversation = useCallback(async (conversationId: string) => {
    await api.deleteConversation(conversationId);
    setConversations((previous) => previous.filter((item) => item.id !== conversationId));
    setActiveConversationId((current) => {
      if (current !== conversationId) return current;
      setMessages([]);
      setPendingAction(null);
      return null;
    });
  }, []);

  const resetConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
    setPendingAction(null);
    setError(null);
  }, []);

  const value = useMemo<ConversationsContextValue>(
    () => ({
      conversations,
      activeConversationId,
      activeConversation:
        conversations.find((item) => item.id === activeConversationId) ?? null,
      messages,
      pendingAction,
      busy,
      error,
      loadConversations,
      openConversation,
      startConversation,
      sendMessage,
      resolveApproval,
      renameConversation,
      deleteConversation,
      resetConversation,
    }),
    [
      conversations,
      activeConversationId,
      messages,
      pendingAction,
      busy,
      error,
      loadConversations,
      openConversation,
      startConversation,
      sendMessage,
      resolveApproval,
      renameConversation,
      deleteConversation,
      resetConversation,
    ],
  );

  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>;
}

export function useConversations(): ConversationsContextValue {
  const context = useContext(ConversationsContext);
  if (!context) {
    throw new Error('useConversations must be used inside ConversationsProvider');
  }
  return context;
}
