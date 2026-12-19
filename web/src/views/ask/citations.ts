import type { AnswerSource, KnowledgeDocument } from '../../types';

export type DocumentRef = Pick<KnowledgeDocument, 'id' | 'title' | 'filename'>;

export interface CitationSource {
  index: number;
  document: DocumentRef | null;
  label: string;
  missing: boolean;
  detail?: AnswerSource;
}

export type AnswerSegment =
  | { type: 'text'; text: string }
  | { type: 'cite'; index: number; source: CitationSource };

export interface ParsedAnswer {
  segments: AnswerSegment[];
  sources: CitationSource[];
  hasMarkers: boolean;
  provisional: boolean;
}

/**
 * Parses [1]-style citation markers in a grounded answer and maps each to an uploaded document
 * by order. Missing documents stay explicitly missing; sources are never fabricated.
 */
export function parseGroundedAnswer(
  text: string,
  documents: DocumentRef[],
): ParsedAnswer {
  const regex = /\[(\d+)\]/g;
  const segments: AnswerSegment[] = [];
  const sourcesByIndex = new Map<number, CitationSource>();
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let hasMarkers = false;

  while ((match = regex.exec(text)) !== null) {
    hasMarkers = true;
    const index = Number(match[1]);
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const document = documents[index - 1] ?? null;
    const source =
      sourcesByIndex.get(index) ??
      ({
        index,
        document,
        label: document ? document.title || document.filename : `Source [${index}] not found`,
        missing: !document,
      } satisfies CitationSource);
    sourcesByIndex.set(index, source);
    segments.push({ type: 'cite', index, source });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }
  if (!hasMarkers) {
    return { segments: [{ type: 'text', text }], sources: [], hasMarkers: false, provisional: false };
  }
  const sources = Array.from(sourcesByIndex.values()).sort((a, b) => a.index - b.index);
  return { segments, sources, hasMarkers: true, provisional: true };
}

export function citationSummary(answer: string, documents: DocumentRef[]): string {
  const parsed = parseGroundedAnswer(answer, documents);
  if (!parsed.hasMarkers) return 'No citations';
  const found = parsed.sources.filter((source) => !source.missing).length;
  return `${found} of ${parsed.sources.length} cited source${parsed.sources.length === 1 ? '' : 's'} linked`;
}


/**
 * Structured sources path: citation markers [1] map to the persisted retrieval sources
 * (document id, title, filename, passage snippet and chunk/page) instead of guessing by order.
 */
export function parseStructuredAnswer(
  text: string,
  structured: AnswerSource[],
): ParsedAnswer {
  const byIndex = new Map(structured.map((source) => [source.index, source]));
  const regex = /\[(\d+)\]/g;
  const segments: AnswerSegment[] = [];
  const cited = new Map<number, CitationSource>();
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let hasMarkers = false;
  while ((match = regex.exec(text)) !== null) {
    hasMarkers = true;
    const index = Number(match[1]);
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }
    const detail = byIndex.get(index);
    const source: CitationSource =
      cited.get(index) ??
      (detail
        ? {
            index,
            document: {
              id: detail.document_id ?? detail.filename,
              title: detail.title,
              filename: detail.filename,
            },
            label: detail.title || detail.filename,
            missing: false,
            detail,
          }
        : {
            index,
            document: null,
            label: `Source [${index}] not found`,
            missing: true,
          });
    cited.set(index, source);
    segments.push({ type: 'cite', index, source });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }
  const sources = structured
    .map((detail) => ({
      index: detail.index,
      document: {
        id: detail.document_id ?? detail.filename,
        title: detail.title,
        filename: detail.filename,
      },
      label: detail.title || detail.filename,
      missing: false,
      detail,
    }))
    .sort((a, b) => a.index - b.index);
  return {
    segments: segments.length > 0 ? segments : [{ type: 'text', text }],
    sources,
    hasMarkers,
    provisional: false,
  };
}
