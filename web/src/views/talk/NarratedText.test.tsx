import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { NarratedText } from './NarratedText';
import {
  activeNarrationPosition,
  activeNarrationWordIndex,
  buildNarrationTimeline,
} from './narrationTimeline';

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
    expect(activeNarrationWordIndex(timeline, 0)).toBe(0);
    expect(activeNarrationWordIndex(timeline, 99)).toBe(5);
  });

  it('handles empty text and unknown duration safely', () => {
    expect(buildNarrationTimeline('   ', 5)).toEqual([]);
    const timeline = buildNarrationTimeline('Only one sentence here.', 0);
    expect(timeline).toHaveLength(1);
    expect(activeNarrationPosition(timeline, 0)).toEqual({ segmentIndex: 0, wordIndex: 0 });
    expect(activeNarrationWordIndex(timeline, 0)).toBe(0);
    expect(activeNarrationPosition([], 0)).toEqual({ segmentIndex: -1, wordIndex: -1 });
    expect(activeNarrationWordIndex([], 0)).toBe(-1);
  });
});

describe('NarratedText', () => {
  it('highlights the current word inline inside the original text layout', () => {
    const text = 'Alpha beta. Gamma delta.';
    const { container, rerender } = render(
      <p className="message-content is-narrating">
        <NarratedText text={text} currentTime={0} duration={4} />
      </p>,
    );
    const message = container.querySelector('.message-content.is-narrating') as HTMLElement;
    expect(message).toHaveTextContent('Alpha beta. Gamma delta.');
    expect(message).not.toHaveTextContent('Narrating');
    const current = message.querySelector('.narration-word.is-current');
    expect(current).toHaveTextContent('Alpha');
    expect(message.querySelectorAll('.narration-word.is-current')).toHaveLength(1);
    expect(message.querySelectorAll('.narration-word.is-spoken')).toHaveLength(0);

    rerender(
      <p className="message-content is-narrating">
        <NarratedText text={text} currentTime={3.5} duration={4} />
      </p>,
    );
    const lateCurrent = message.querySelector('.narration-word.is-current');
    expect(lateCurrent).toHaveTextContent('delta.');
    expect(message.querySelectorAll('.narration-word.is-spoken')).toHaveLength(3);
    expect(message).toHaveTextContent('Alpha beta. Gamma delta.');
  });

  it('preserves paragraph line breaks and highlights the first word while duration is unknown', () => {
    const text = 'Line one.\n\nLine two.';
    const { container } = render(
      <p className="message-content is-narrating">
        <NarratedText text={text} currentTime={0} duration={0} />
      </p>,
    );
    const message = container.querySelector('.message-content.is-narrating') as HTMLElement;
    expect(message.textContent).toBe(text);
    expect(message.querySelector('.narration-word.is-current')).toHaveTextContent('Line');
  });
});
