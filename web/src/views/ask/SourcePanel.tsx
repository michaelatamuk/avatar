import type { CitationSource } from './citations';
import { Icon } from '../../ui/Icon';
import { Sheet, useIsMobile } from '../../ui/Sheet';

export function SourcePanel({
  source,
  onClose,
}: {
  source: CitationSource | null;
  onClose: () => void;
}) {
  const isMobile = useIsMobile();
  if (!source) return null;
  const detail = source.detail;
  return (
    <Sheet
      open
      titleId="ask-source-panel-title"
      side={isMobile ? 'bottom' : 'right'}
      onClose={onClose}
    >
      <div className="ask-source-panel">
        <div className="ask-docs-sheet-head">
          <div>
            <p className="eyebrow">Source [{source.index}]</p>
            <h2 id="ask-source-panel-title">{source.label}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close source" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        {detail ? (
          <>
            <dl className="ask-source-facts">
              <div>
                <dt>File</dt>
                <dd>{detail.filename || source.label}</dd>
              </div>
              {typeof detail.chunk_index === 'number' && (
                <div>
                  <dt>Section</dt>
                  <dd>Passage {detail.chunk_index + 1}</dd>
                </div>
              )}
              {typeof detail.page === 'number' && (
                <div>
                  <dt>Page</dt>
                  <dd>{detail.page}</dd>
                </div>
              )}
            </dl>
            <section className="ask-source-snippet" aria-label="Passage snippet">
              <span className="field-label">Passage</span>
              <p>{detail.snippet}</p>
            </section>
          </>
        ) : (
          <p className="field-hint">
            This citation could not be matched to a stored source in your documents.
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Sheet>
  );
}
