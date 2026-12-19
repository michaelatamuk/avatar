import { describe, expect, it } from 'vitest';
import {
  PRESENTER_TEMPLATES,
  applyPresenterTemplate,
  findPresenterTemplate,
} from './presenterTemplates';

describe('presenterTemplates', () => {
  it('maps each template to frame, captions, style and starter copy', () => {
    const course = findPresenterTemplate('course-intro');
    expect(course).not.toBeNull();
    expect(PRESENTER_TEMPLATES.map((template) => template.id)).toEqual([
      'course-intro',
      'weekly-update',
      'product-explainer',
      'lesson-clip',
      'custom',
    ]);
    expect(applyPresenterTemplate(course!, '')).toEqual({
      aspect: '16:9',
      captions: 'burned',
      styleId: 'neutral',
      script: course!.starter,
    });
    expect(applyPresenterTemplate(course!, 'My own words')).toEqual({
      aspect: '16:9',
      captions: 'burned',
      styleId: 'neutral',
      script: 'My own words',
    });
    const custom = findPresenterTemplate('custom')!;
    expect(applyPresenterTemplate(custom, '')).toMatchObject({
      aspect: 'original',
      captions: 'none',
      script: '',
    });
    expect(findPresenterTemplate('missing')).toBeNull();
  });
});
