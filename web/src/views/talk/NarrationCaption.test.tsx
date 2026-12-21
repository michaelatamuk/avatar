import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NarrationCaption } from './NarrationCaption';
import { activeNarrationPosition, buildNarrationTimeline } from './narrationTimeline';

describe('narrationTimeline', () => {
  it('splits text into sentence segments and maps audio time to word positions', () => {
    const timeline = buildNarrationTimeline('First sentence. Second sentence!\nThird one?', 9);
    expect(timeline).toHaveLength(3);
    expect(timeline[0].text).toBe('First sentence.');
    expect(timeline[1].text).toBe('Second sentence!');
    expect(timeline[2].text).toBe('Third one?');
    expect(timeline[0].start).toBe(0);
    expect(timeline[timeline.length - 1].end).toBeCloseTo(9, 5);
    for (let index = 1; index < timeline.length; index += 1) {
      expect(timeline[index].start).toBeCloseTo(timeline[index - 1].end, 5);
      expect(timeline[index].start).toBeGreaterThanOrEqual(timeline[index - 1].start);
    }
    expect(timeline[0].words[0].text).toBe('First');
    expect(timeline[0].words[1].text).toBe('sentence.');
    expect(timeline[0].words[0].end).toBeGreaterThan(timeline[0].words[0].start);

    expect(activeNarrationPosition(timeline, 0)).toEqual({ segmentIndex: 0, wordIndex: 0 });
    const late = activeNarrationPosition(timeline, 8.8);
    expect(late.segmentIndex).toBe(2);
    expect(late.wordIndex).toBeGreaterThanOrEqual(0);
    const clamped = activeNarrationPosition(timeline, 99);
    expect(clamped.segmentIndex).toBe(2);
    expect(clamped.wordIndex).toBe(timeline[2].words.length - 1);
  });

  it('handles empty text and unknown duration safely', () => {
    expect(buildNarrationTimeline('   ', 5)).toEqual([]);
    const timeline = buildNarrationTimeline('Only one sentence here.', 0);
    expect(timeline).toHaveLength(1);
    expect(activeNarrationPosition(timeline, 0)).toEqual({ segmentIndex: 0, wordIndex: 0 });
    expect(activeNarrationPosition([], 0)).toEqual({ segmentIndex: -1, wordIndex: -1 });
  });
});

describe('NarrationCaption', () => {
  it('shows the currently narrated sentence with the active word highlighted', () => {
    const text = 'First sentence. Second sentence!';
    const { rerender } = render(
      <NarrationCaption text={text} currentTime={0} duration={4} />,
    );
    const region = screen.getByRole('region', { name: 'Narration captions' });
    expect(region).toHaveTextContent('Narrating');
    expect(region).toHaveTextContent('Sentence 1 of 2');
    expect(region).toHaveTextContent('First sentence.');
    expect(region).not.toHaveTextContent('Second sentence!');
    expect(region.querySelectorAll('.talk-narration-word.is-current')).toHaveLength(1);
    expect(region.querySelector('.talk-narration-word.is-current')).toHaveTextContent('First');

    rerender(<NarrationCaption text={text} currentTime={3.9} duration={4} />);
    expect(region).toHaveTextContent('Sentence 2 of 2');
    expect(region).toHaveTextContent('Second sentence!');
    expect(region).not.toHaveTextContent('First sentence.');
    const progress = region.querySelector('.talk-narration-progress span') as HTMLElement;
    expect(progress.style.width).toBe('97.5%');
  });
});
