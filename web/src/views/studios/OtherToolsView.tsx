import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { DiagramPanel } from '../tools/DiagramPanel';
import { GestureClipPanel } from '../tools/GestureClipPanel';
import { KitchenPanel } from '../tools/KitchenPanel';
import { MirrorMotionPanel } from '../tools/MirrorMotionPanel';
import { MixMasterPanel } from '../tools/MixMasterPanel';
import { ScanDocumentPanel } from '../tools/ScanDocumentPanel';
import { ScribeTextPanel } from '../tools/ScribeTextPanel';
import { SensePanel } from '../tools/SensePanel';
import { VectorPanel } from '../tools/VectorPanel';
import { VerifyMediaPanel } from '../tools/VerifyMediaPanel';

type ToolCategory = 'everyday' | 'documents' | 'create' | 'checks';

type ToolCard = {
  id: string;
  emoji: string;
  title: string;
  description: string;
  category: ToolCategory;
};

const CATEGORIES: Array<{ id: ToolCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All tools' },
  { id: 'everyday', label: 'Everyday' },
  { id: 'documents', label: 'Documents & text' },
  { id: 'create', label: 'Create' },
  { id: 'checks', label: 'Checks' },
];

const TOOLS: ToolCard[] = [
  {
    id: 'kitchen',
    emoji: '🍳',
    title: 'What can I cook?',
    description: 'Show what you have at home or add a fridge photo — get three simple meals with pictures and short steps.',
    category: 'everyday',
  },
  {
    id: 'scan',
    emoji: '📄',
    title: 'Scan a document',
    description: 'Extract text locally from TXT, Markdown, CSV, DOCX, images and PDFs.',
    category: 'documents',
  },
  {
    id: 'verify',
    emoji: '🔍',
    title: 'Verify media',
    description: 'Check an image, audio or video file for hash, metadata and AI-generation markers.',
    category: 'checks',
  },
  {
    id: 'scribe',
    emoji: '🎙️',
    title: 'Scribe text',
    description: 'Label speakers and split a transcript into chapters locally.',
    category: 'documents',
  },
  {
    id: 'mirror',
    emoji: '🪞',
    title: 'Mirror motion check',
    description: 'Sample frames from a video or image and estimate simple motion and changed regions.',
    category: 'checks',
  },
  {
    id: 'gesture',
    emoji: '🎭',
    title: 'Gesture clips',
    description: 'Worker-gated gesture animation with an honest disabled state when no local model is installed.',
    category: 'create',
  },
  {
    id: 'diagram',
    emoji: '🧭',
    title: 'Diagram',
    description: 'Turn an outline or arrows into a clean local SVG flowchart or mind map.',
    category: 'create',
  },
  {
    id: 'vector',
    emoji: '✦',
    title: 'Vector',
    description: 'Make an editable template SVG badge, icon or spot illustration from a short prompt.',
    category: 'create',
  },
  {
    id: 'mix-master',
    emoji: '🎚️',
    title: 'Mix / Master',
    description: 'Normalise an audio clip with local loudness or peak presets and download a WAV.',
    category: 'create',
  },
  {
    id: 'sense',
    emoji: '📊',
    title: 'Sense',
    description: 'Check transcript heuristics and optional local audio emotion or face signals.',
    category: 'checks',
  },
  {
    id: 'ask',
    emoji: '💬',
    title: 'Ask',
    description: 'Ask grounded questions about your own documents with clickable citations.',
    category: 'documents',
  },
  {
    id: 'library',
    emoji: '🗂️',
    title: 'Library',
    description: 'Browse everything you made — clips, notes, reminders, shares and receipts.',
    category: 'everyday',
  },
  {
    id: 'settings',
    emoji: '⚙️',
    title: 'Settings & Labs',
    description: 'Tune models, privacy, channels and local connections.',
    category: 'everyday',
  },
];

function LinkPanel({
  title,
  description,
  to,
  action,
}: {
  title: string;
  description: string;
  to: string;
  action: string;
}) {
  return (
    <article className="creator-card tools-link-panel">
      <h2>{title}</h2>
      <p className="field-hint">{description}</p>
      <Link className="primary-button" to={to}>
        {action}
      </Link>
    </article>
  );
}

const PANELS: Record<string, ReactNode> = {
  kitchen: <KitchenPanel />,
  scan: <ScanDocumentPanel />,
  verify: <VerifyMediaPanel />,
  scribe: <ScribeTextPanel />,
  mirror: <MirrorMotionPanel />,
  gesture: <GestureClipPanel />,
  diagram: <DiagramPanel />,
  vector: <VectorPanel />,
  'mix-master': <MixMasterPanel />,
  sense: <SensePanel />,
  ask: (
    <LinkPanel
      title="Ask"
      description="Upload TXT, Markdown, PDF or PPTX files and get grounded answers with clickable citations."
      to="/ask"
      action="Open Ask"
    />
  ),
  library: (
    <LinkPanel
      title="Library"
      description="Browse clips, chats, notes, reminders, shares and receipts to replay, reuse, share or back up."
      to="/library"
      action="Open Library"
    />
  ),
  settings: (
    <LinkPanel
      title="Settings & Labs"
      description="Adjust models, privacy, compliance, channels and security; connect local tools and streaming helpers."
      to="/settings"
      action="Open Settings"
    />
  ),
};

export function OtherToolsView() {
  const { t } = useI18n();
  const [category, setCategory] = useState<ToolCategory | 'all'>('all');
  const [activeId, setActiveId] = useState('kitchen');

  const visibleTools = useMemo(
    () => (category === 'all' ? TOOLS : TOOLS.filter((tool) => tool.category === category)),
    [category],
  );

  return (
    <div className="studios-shelf tools-hub">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('tools.eyebrow')}</p>
        <h1>{t('tools.title')}</h1>
        <p className="studios-shelf-sub">
          Everyday helpers and small local tools in one place. Pick a tool above — it opens right
          below.
        </p>
      </header>

      <div className="tools-filter-row" role="group" aria-label="Tool categories">
        {CATEGORIES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tools-filter-chip${category === item.id ? ' is-active' : ''}`}
            aria-pressed={category === item.id}
            onClick={() => setCategory(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="tools-unified-grid" aria-label="Tools">
        {visibleTools.map((tool) => (
          <button
            key={tool.id}
            type="button"
            className={`tools-unified-card${activeId === tool.id ? ' is-active' : ''}`}
            data-tool={tool.id}
            onClick={() => setActiveId(tool.id)}
          >
            <span className="tools-unified-icon" aria-hidden="true">
              {tool.emoji}
            </span>
            <span className="tools-unified-text">
              <strong>{tool.title}</strong>
              <span>{tool.description}</span>
            </span>
          </button>
        ))}
      </div>

      <section className="tools-stage" aria-label="Selected tool">
        {TOOLS.map((tool) => (
          <div
            key={tool.id}
            id={`tool-${tool.id}`}
            className={`tools-panel-wrap${activeId === tool.id ? '' : ' is-hidden'}`}
          >
            {PANELS[tool.id]}
          </div>
        ))}
      </section>
    </div>
  );
}
