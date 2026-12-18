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
  is_preset: boolean;
  created_at: string;
  updated_at: string;
}

export interface Memory {
  id: string;
  persona_id: string;
  content: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  persona_id: string;
  title: string;
  mode: ModeName;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface ConversationDetail extends Conversation {
  messages: Message[];
}

export interface ChatResponse {
  conversation: Conversation;
  user_message: Message;
  assistant_message: Message;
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
    voice: boolean;
    lip_sync: boolean;
    tools: boolean;
    presenter_export: boolean;
  };
}

export interface PersonaCreateInput {
  name: string;
  tagline: string;
  mode: ModeName;
  language: string;
  system_prompt: string;
}
