export function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'A';
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function speechLanguage(text: string, personaLanguage: string): string {
  const explicit = personaLanguage.trim().toLowerCase();
  if (explicit && explicit !== 'auto') {
    return explicit.split(/[-_]/)[0] || 'en';
  }
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  return 'en';
}

function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_#>|~]/g, ' ')
    .replace(/\s+([.,!?;:，。！？；：])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split a reply into sentence-sized chunks so the first spoken words start quickly instead of
 * waiting for the entire answer to be synthesized. Chunks stay under maxLength characters.
 */
function splitLongSentence(sentence: string, maxLength: number): string[] {
  const clauses = sentence
    .split(/(?<=[,;:—–])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const clause of clauses) {
    if (clause.length > maxLength) {
      push();
      let piece = '';
      for (const word of clause.split(/\s+/)) {
        if (word.length > maxLength) {
          push();
          if (piece.trim()) chunks.push(piece.trim());
          piece = '';
          for (let index = 0; index < word.length; index += maxLength) {
            chunks.push(word.slice(index, index + maxLength));
          }
          continue;
        }
        const next = piece ? `${piece} ${word}` : word;
        if (next.length > maxLength) {
          chunks.push(piece.trim());
          piece = word;
        } else {
          piece = next;
        }
      }
      if (piece.trim()) chunks.push(piece.trim());
      continue;
    }
    const next = current ? `${current} ${clause}` : clause;
    if (next.length > maxLength) {
      push();
      current = clause;
    } else {
      current = next;
    }
  }
  push();
  return chunks;
}

export function splitSpeech(text: string, maxLength = 110): string[] {
  const cleaned = cleanForSpeech(text);
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[.!?。！？])\s+|(?<=[;；])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  for (const sentence of sentences) {
    const parts = sentence.length > maxLength ? splitLongSentence(sentence, maxLength) : [sentence];
    for (const part of parts) {
      const candidate = current ? `${current} ${part}` : part;
      if (candidate.length > maxLength) {
        pushCurrent();
        current = part;
      } else {
        current = candidate;
      }
    }
  }
  pushCurrent();
  return chunks;
}
