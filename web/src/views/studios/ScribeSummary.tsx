import type { ScribeResult } from '../../api/scribe';

export function ScribeSummary({ result, label }: { result: ScribeResult; label: string }) {
  return (
    <div className="clean-result" aria-label={label}>
      <div className="creator-result-head">
        <div>
          <strong>Speakers &amp; chapters</strong>
          <p className="field-hint">
            {result.speaker_count} speaker(s) - {result.label}
          </p>
        </div>
      </div>
      <div className="creator-actions">
        {result.speakers.map((speaker) => (
          <span key={speaker} className="imagine-badge">
            {speaker}
          </span>
        ))}
      </div>
      <ul className="tt-log">
        {result.chapters.map((chapter) => (
          <li key={chapter.order}>
            <strong>
              {chapter.order}. {chapter.title}
            </strong>{' '}
            - {chapter.summary}
          </li>
        ))}
      </ul>
      <p className="creator-note">{result.note}</p>
    </div>
  );
}
