export type PresenterAspect = 'original' | '16:9' | '9:16';
export type PresenterCaptions = 'none' | 'burned';

export interface PresenterTemplate {
  id: string;
  name: string;
  meta: string;
  aspect: PresenterAspect;
  captions: PresenterCaptions;
  starter: string;
}

export const PRESENTER_TEMPLATES: PresenterTemplate[] = [
  {
    id: 'course-intro',
    name: 'Course intro',
    meta: '45s · 16:9 · captions',
    aspect: '16:9',
    captions: 'burned',
    starter:
      'Welcome to the course. In this short introduction you will learn what the course covers, who it is for, and what to do next.',
  },
  {
    id: 'weekly-update',
    name: 'Weekly update',
    meta: '30–60s · 16:9 · captions',
    aspect: '16:9',
    captions: 'burned',
    starter: 'Here is what changed this week, what it means for you, and what is coming next.',
  },
  {
    id: 'product-explainer',
    name: 'Product explainer',
    meta: '60s · 16:9 · captions',
    aspect: '16:9',
    captions: 'burned',
    starter: 'Meet the product. It helps you solve one specific problem in three simple steps.',
  },
  {
    id: 'lesson-clip',
    name: 'Lesson clip',
    meta: '30–90s · 16:9 · captions',
    aspect: '16:9',
    captions: 'burned',
    starter: 'In this lesson we will cover one idea, one example, and one thing to try today.',
  },
  {
    id: 'custom',
    name: 'Custom',
    meta: 'Your own settings',
    aspect: 'original',
    captions: 'none',
    starter: '',
  },
];

export function findPresenterTemplate(templateId: string | null | undefined): PresenterTemplate | null {
  if (!templateId) return null;
  return PRESENTER_TEMPLATES.find((template) => template.id === templateId) ?? null;
}

/**
 * Pure template → presenter settings mapping used by the template row.
 * A non-empty user script is preserved; an empty script receives the template starter.
 */
export function applyPresenterTemplate(
  template: PresenterTemplate,
  currentScript = '',
): { aspect: PresenterAspect; captions: PresenterCaptions; styleId: string; script: string } {
  return {
    aspect: template.aspect,
    captions: template.captions,
    styleId: 'neutral',
    script: currentScript.trim() ? currentScript : template.starter,
  };
}
