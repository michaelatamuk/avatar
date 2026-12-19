import type { ModeName } from '../types';
import type { JobId } from './personaRole';

export interface PurposeTemplate {
  id: string;
  title: string;
  roleLabel: string;
  purpose: string;
  defaultMode: ModeName;
  defaultJobs: JobId[];
  starterPrompt: string;
  firstFlow: '/practice' | '/present' | '/ask' | '/chat';
  description: string;
  suggestedVoice: string;
  suggestedLook: string;
}

/** The four built-in personas are starter examples of these templates, never a fixed four-way choice. */
export const STARTER_TEMPLATE_EXAMPLES: {
  name: string;
  templateId: string;
  roleLabel: string;
}[] = [
  { name: 'Nova', templateId: 'companion', roleLabel: 'Companion' },
  { name: 'Vera', templateId: 'speaking-coach', roleLabel: 'Speaking coach' },
  { name: 'Atlas', templateId: 'document-guide', roleLabel: 'Document guide' },
  { name: 'Lyra', templateId: 'course-presenter', roleLabel: 'Presenter' },
];

/** Starter templates shown in the purpose gallery; Nova/Vera/Atlas/Lyra are examples of these roles. */
export const PURPOSE_TEMPLATES: PurposeTemplate[] = [
  {
    id: 'speaking-coach',
    title: 'Speaking coach',
    roleLabel: 'Speaking coach',
    purpose: 'Help me rehearse real conversations and get specific feedback.',
    defaultMode: 'coach',
    defaultJobs: ['practice', 'talk'],
    starterPrompt:
      'You are a warm, direct speaking coach. Rehearse realistic conversations and give short, specific feedback.',
    firstFlow: '/practice',
    description: 'Practice interviews, pitches and hard conversations with feedback.',
    suggestedVoice: 'Warm, clear studio voice',
    suggestedLook: 'Head-and-shoulders portrait on a plain background',
  },
  {
    id: 'course-presenter',
    title: 'Course presenter',
    roleLabel: 'Presenter',
    purpose: 'Turn scripts into labelled, captioned talking-head clips.',
    defaultMode: 'presenter',
    defaultJobs: ['present', 'talk'],
    starterPrompt:
      'You write clear, natural spoken scripts for short presenter videos and speak them on camera.',
    firstFlow: '/present',
    description: 'Create talking-head clips, course intros and weekly updates.',
    suggestedVoice: 'Bright, crisp presenter voice',
    suggestedLook: 'Front-facing portrait in good light',
  },
  {
    id: 'document-guide',
    title: 'Document guide',
    roleLabel: 'Document guide',
    purpose: 'Answer from my own documents, with sources, and use approved local tools.',
    defaultMode: 'assistant',
    defaultJobs: ['ask', 'talk', 'tools'],
    starterPrompt:
      'You answer from the user’s documents with sources, and use local tools only when approved.',
    firstFlow: '/ask',
    description: 'Ask your files, save notes and set reminders with on-screen approval.',
    suggestedVoice: 'Calm, neutral guide voice',
    suggestedLook: 'Simple desk or study portrait',
  },
  {
    id: 'companion',
    title: 'Companion',
    roleLabel: 'Companion',
    purpose: 'Someone to think it through with, who remembers what matters.',
    defaultMode: 'companion',
    defaultJobs: ['talk', 'practice'],
    starterPrompt: 'You are a warm companion who listens, remembers what matters and never pressures.',
    firstFlow: '/chat',
    description: 'Talk, reflect and think out loud privately.',
    suggestedVoice: 'Soft, conversational voice',
    suggestedLook: 'Relaxed, friendly portrait',
  },
  {
    id: 'family-interviewer',
    title: 'Family interviewer',
    roleLabel: 'Family interviewer',
    purpose: 'Interview relatives and keep their stories in their own voice.',
    defaultMode: 'companion',
    defaultJobs: ['talk'],
    starterPrompt: 'You are a gentle interviewer who asks one clear question at a time and listens.',
    firstFlow: '/chat',
    description: 'Keep family stories, one prompt at a time.',
    suggestedVoice: 'Gentle, unhurried voice',
    suggestedLook: 'Natural portrait of the interviewer',
  },
  {
    id: 'venue-docent',
    title: 'Venue docent',
    roleLabel: 'Venue docent',
    purpose: 'Answer visitors only from a curator-approved collection.',
    defaultMode: 'assistant',
    defaultJobs: ['ask', 'talk'],
    starterPrompt: 'You answer visitors only from the approved collection and point them to staff otherwise.',
    firstFlow: '/ask',
    description: 'Guide visitors from curator-approved notes.',
    suggestedVoice: 'Clear, welcoming guide voice',
    suggestedLook: 'Portrait at the venue',
  },
  {
    id: 'storybook-narrator',
    title: 'Storybook narrator',
    roleLabel: 'Storybook narrator',
    purpose: 'Read bedtime stories in a parent’s consented voice.',
    defaultMode: 'companion',
    defaultJobs: ['talk'],
    starterPrompt: 'You narrate gentle children’s stories with warmth and simple language.',
    firstFlow: '/chat',
    description: 'Bedtime stories in a parent’s own voice.',
    suggestedVoice: 'Expressive storytelling voice',
    suggestedLook: 'Illustrated or cosy portrait',
  },
  {
    id: 'scratch',
    title: 'Start from scratch',
    roleLabel: 'Custom persona',
    purpose: 'Describe what your persona is for.',
    defaultMode: 'companion',
    defaultJobs: ['talk'],
    starterPrompt: '',
    firstFlow: '/chat',
    description: 'Configure everything yourself.',
    suggestedVoice: 'Choose any voice',
    suggestedLook: 'Add a photo whenever you like',
  },
];

export function findPurposeTemplate(id: string): PurposeTemplate | null {
  return PURPOSE_TEMPLATES.find((template) => template.id === id) ?? null;
}
