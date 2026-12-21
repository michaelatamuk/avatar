import { useMemo } from 'react';
import { activeNarrationPosition, buildNarrationTimeline } from './narrationTimeline';

export interface NarrationCaptionProps {
  text: string;
  currentTime: number;
  duration: number;
}

export function NarrationCaption({ text, currentTime, duration }: NarrationCaptionProps) {
  const timeline = useMemo(() => buildNarrationTimeline(text, duration), [text, duration]);
  const { segmentIndex, wordIndex } = activeNarrationPosition(timeline, currentTime);
  const segment = timeline[segmentIndex];
  if (!segment) return null;
  const progress =
    duration > 0 && Number.isFinite(currentTime)
      ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
      : 0;
  return (
    <div className="talk-narration-caption" role="region" aria-label="Narration captions">
      <div className="talk-narration-head">
        <span className="talk-narration-pill">Narrating</span>
        <span className="field-hint">
          Sentence {segmentIndex + 1} of {timeline.length}
        </span>
      </div>
      <p className="talk-narration-text" aria-live="polite">
        {segment.words.map((word, index) => (
          <span
            key={`${index}-${word.start}`}
            className={`talk-narration-word${
              index === wordIndex ? ' is-current' : index < wordIndex ? ' is-spoken' : ''
            }`}
          >
            {word.text}
            {index < segment.words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </p>
      <div className="talk-narration-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
