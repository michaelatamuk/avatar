import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';

type ToolCategory = 'everyday' | 'documents' | 'create' | 'checks';

type ToolCard = {
  id: string;
  emoji: string;
  title: string;
  description: string;
  category: ToolCategory;
  to: string;
  action: string;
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
    to: '/kitchen',
    action: 'Open Fridge to dinner',
  },
  {
    id: 'scan',
    emoji: '📄',
    title: 'Scan a document',
    description: 'Extract text locally from TXT, Markdown, CSV, DOCX, images and PDFs.',
    category: 'documents',
    to: '/tools/scan',
    action: 'Open Scan document',
  },
  {
    id: 'verify',
    emoji: '🔍',
    title: 'Verify media',
    description: 'Check an image, audio or video file for hash, metadata and AI-generation markers.',
    category: 'checks',
    to: '/tools/verify',
    action: 'Open Verify media',
  },
  {
    id: 'scribe',
    emoji: '🎙️',
    title: 'Scribe text',
    description: 'Label speakers and split a transcript into chapters locally.',
    category: 'documents',
    to: '/tools/scribe',
    action: 'Open Scribe text',
  },
  {
    id: 'mirror',
    emoji: '🪞',
    title: 'Mirror motion check',
    description: 'Sample frames from a video or image and estimate simple motion and changed regions.',
    category: 'checks',
    to: '/tools/mirror',
    action: 'Open Mirror motion check',
  },
  {
    id: 'gesture',
    emoji: '🎭',
    title: 'Gesture clips',
    description: 'Worker-gated gesture animation with an honest disabled state when no local model is installed.',
    category: 'create',
    to: '/tools/gesture',
    action: 'Open Gesture clips',
  },
  {
    id: 'diagram',
    emoji: '🧭',
    title: 'Diagram',
    description: 'Turn an outline or arrows into a clean local SVG flowchart or mind map.',
    category: 'create',
    to: '/tools/diagram',
    action: 'Open Diagram',
  },
  {
    id: 'vector',
    emoji: '✦',
    title: 'Vector',
    description: 'Make an editable template SVG badge, icon or spot illustration from a short prompt.',
    category: 'create',
    to: '/tools/vector',
    action: 'Open Vector',
  },
  {
    id: 'mix-master',
    emoji: '🎚️',
    title: 'Mix / Master',
    description: 'Normalise an audio clip with local loudness or peak presets and download a WAV.',
    category: 'create',
    to: '/tools/mix-master',
    action: 'Open Mix / Master',
  },
  {
    id: 'sense',
    emoji: '📊',
    title: 'Sense',
    description: 'Check transcript heuristics and optional local audio emotion or face signals.',
    category: 'checks',
    to: '/tools/sense',
    action: 'Open Sense',
  },
  {
    id: 'ask',
    emoji: '💬',
    title: 'Ask',
    description: 'Ask grounded questions about your own documents with clickable citations.',
    category: 'documents',
    to: '/ask',
    action: 'Open Ask',
  },
  {
    id: 'library',
    emoji: '🗂️',
    title: 'Library',
    description: 'Browse everything you made — clips, notes, reminders, shares and receipts.',
    category: 'everyday',
    to: '/library',
    action: 'Open Library',
  },
  {
    id: 'settings',
    emoji: '⚙️',
    title: 'Settings',
    description: 'Tune models, privacy, channels and local connections.',
    category: 'everyday',
    to: '/settings',
    action: 'Open Settings',
  },
  {
    id: 'labs',
    emoji: '🧪',
    title: 'Labs & experiments',
    description: 'Connectors, streaming lanes, diagnostics and advanced local experiments.',
    category: 'everyday',
    to: '/labs',
    action: 'Open Labs',
  },
];

export function OtherToolsView() {
  const { t } = useI18n();
  const [category, setCategory] = useState<ToolCategory | 'all'>('all');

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
          Everyday helpers and small local tools. Each one opens on its own page.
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
          <Link
            key={tool.id}
            to={tool.to}
            className="tools-unified-card tools-unified-link"
            data-tool={tool.id}
          >
            <span className="tools-unified-icon" aria-hidden="true">
              {tool.emoji}
            </span>
            <span className="tools-unified-text">
              <strong>{tool.title}</strong>
              <span>{tool.description}</span>
              <em>{tool.action} →</em>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
