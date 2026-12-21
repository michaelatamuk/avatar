import { useEffect, useMemo, useRef } from 'react';
import { activeNarrationWordIndex, buildNarrationTimeline } from './narrationTimeline';

export interface NarratedTextProps {
  text: string;
  currentTime: number;
  duration: number;
}

/**
 * Inline karaoke-style rendering of a message while its audio reply plays.
 * Keeps the original text layout and highlights the current / spoken words inside the bubble.
 */
export function NarratedText({ text, currentTime, duration }: NarratedTextProps) {
  const timeline = useMemo(() => buildNarrationTimeline(text, duration), [text, duration]);
  const activeWordIndex = activeNarrationWordIndex(timeline, currentTime);
  const tokens = useMemo(() => text.split(/(\s+)/).filter((part) => part.length > 0), [text]);
  const activeWordRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const element = activeWordRef.current;
    if (!element || activeWordIndex < 0) return;
    const container = element.closest('.talk-simple-transcript') as HTMLElement | null;
    if (!container || container.clientHeight <= 0) return;
    try {
      const elementRect = element.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      if (elementRect.top < containerRect.top + 24 || elementRect.bottom > containerRect.bottom - 24) {
        const target = Math.max(
          0,
          elementRect.top - containerRect.top + container.scrollTop - container.clientHeight * 0.35,
        );
        if (typeof container.scrollTo === 'function') {
          container.scrollTo({ top: target, behavior: 'smooth' });
        } else {
          container.scrollTop = target;
        }
      }
    } catch {
      // Scrolling is a progressive enhancement; keep highlighting even if layout APIs are unavailable.
    }
  }, [activeWordIndex]);

  let wordCounter = -1;
  return (
    <>
      {tokens.map((token, index) => {
        if (/^\s+$/.test(token)) {
          return <span key={`space-${index}`}>{token}</span>;
        }
        wordCounter += 1;
        const isCurrent = wordCounter === activeWordIndex;
        const isSpoken = wordCounter < activeWordIndex;
        return (
          <span
            key={`word-${index}`}
            ref={isCurrent ? activeWordRef : undefined}
            className={`narration-word${isCurrent ? ' is-current' : isSpoken ? ' is-spoken' : ''}`}
            data-word-index={wordCounter}
          >
            {token}
          </span>
        );
      })}
    </>
  );
}
