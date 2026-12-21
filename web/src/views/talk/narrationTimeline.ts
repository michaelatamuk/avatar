export interface NarrationWord {
  text: string;
  start: number;
  end: number;
}

export interface NarrationSegment {
  text: string;
  words: NarrationWord[];
  start: number;
  end: number;
}

export interface NarrationPosition {
  segmentIndex: number;
  wordIndex: number;
}

/**
 * Estimate sentence and word timing for a reply from its audio duration.
 * The TTS worker returns WAV audio without word timestamps, so timings are proportional to
 * segment/word length with small pauses after punctuation.
 */
export function buildNarrationTimeline(text: string, duration: number): NarrationSegment[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const rawSegments = cleaned
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (rawSegments.length === 0) return [];
  const weights = rawSegments.map((part) => {
    const pause = /[.!?…]$/.test(part) ? 6 : 2;
    return Math.max(1, part.replace(/\s+/g, ' ').length + pause);
  });
  const totalWeight = weights.reduce((sum, value) => sum + value, 0) || 1;
  let cursor = 0;
  return rawSegments.map((segmentText, segmentIndex) => {
    const start = safeDuration * (cursor / totalWeight);
    cursor += weights[segmentIndex];
    const end = safeDuration * (cursor / totalWeight);
    const tokens = segmentText.split(/\s+/).filter(Boolean);
    const wordWeights = tokens.map((token) => Math.max(1, token.length));
    const wordTotal = wordWeights.reduce((sum, value) => sum + value, 0) || 1;
    const span = end - start;
    let wordCursor = start;
    const words = tokens.map((token, wordIndex) => {
      const wordStart = wordCursor;
      wordCursor += span * (wordWeights[wordIndex] / wordTotal);
      return { text: token, start: wordStart, end: wordCursor };
    });
    return { text: segmentText, words, start, end };
  });
}

export function activeNarrationPosition(
  timeline: NarrationSegment[],
  currentTime: number,
): NarrationPosition {
  if (timeline.length === 0) return { segmentIndex: -1, wordIndex: -1 };
  const lastEnd = timeline[timeline.length - 1]?.end ?? 0;
  if (lastEnd <= 0) {
    return { segmentIndex: 0, wordIndex: timeline[0]?.words.length ? 0 : -1 };
  }
  const safeTime = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
  let segmentIndex = timeline.findIndex((segment) => safeTime < segment.end);
  if (segmentIndex < 0) segmentIndex = timeline.length - 1;
  const segment = timeline[segmentIndex];
  if (segment.words.length === 0) return { segmentIndex, wordIndex: -1 };
  let wordIndex = segment.words.findIndex((word) => safeTime < word.end);
  if (wordIndex < 0) wordIndex = segment.words.length - 1;
  return { segmentIndex, wordIndex };
}

export function activeNarrationWordIndex(timeline: NarrationSegment[], currentTime: number): number {
  const { segmentIndex, wordIndex } = activeNarrationPosition(timeline, currentTime);
  if (segmentIndex < 0 || wordIndex < 0) return -1;
  let offset = 0;
  for (let index = 0; index < segmentIndex; index += 1) {
    offset += timeline[index]?.words.length ?? 0;
  }
  return offset + wordIndex;
}
