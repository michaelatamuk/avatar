import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { DiagramPanel } from '../tools/DiagramPanel';
import { ErasePanel } from '../tools/ErasePanel';
import { ExpressPanel } from '../tools/ExpressPanel';
import { GazePanel } from '../tools/GazePanel';
import { GestureClipPanel } from '../tools/GestureClipPanel';
import { MirrorMotionPanel } from '../tools/MirrorMotionPanel';
import { MixMasterPanel } from '../tools/MixMasterPanel';
import { RelightPanel } from '../tools/RelightPanel';
import { ScanDocumentPanel } from '../tools/ScanDocumentPanel';
import { ScribeTextPanel } from '../tools/ScribeTextPanel';
import { SensePanel } from '../tools/SensePanel';
import { SketchPanel } from '../tools/SketchPanel';
import { VectorPanel } from '../tools/VectorPanel';
import { VoiceDesignPanel } from '../tools/VoiceDesignPanel';
import { VerifyMediaPanel } from '../tools/VerifyMediaPanel';

const WAVE3_TOOLS = [
  {
    id: 'diagram',
    anchor: 'tool-diagram',
    eyebrow: 'Wave 3 - Diagram',
    title: 'Turn an outline into a diagram',
    description:
      'Paste an outline with arrows or headings to render a clean local SVG flowchart or mind map. Deterministic, offline and ready to download as SVG or HTML.',
    actionKey: 'tools.openDiagram',
  },
  {
    id: 'vector',
    anchor: 'tool-vector',
    eyebrow: 'Wave 3 - Vector',
    title: 'Make a vector badge or icon',
    description:
      'Describe an icon and get an editable template SVG badge, flat icon or spot illustration with colour presets. No model or cloud call needed.',
    actionKey: 'tools.openVector',
  },
  {
    id: 'mix-master',
    anchor: 'tool-mix-master',
    eyebrow: 'Wave 3 - Mix / Master',
    title: 'Master audio locally',
    description:
      'Normalise an audio clip with local ffmpeg loudness or peak presets and download a WAV master. Says so honestly when ffmpeg is unavailable.',
    actionKey: 'tools.openMixMaster',
  },
];

const WAVE3_BATCH2_TOOLS = [
  {
    id: 'sketch',
    anchor: 'tool-sketch',
    eyebrow: 'Wave 3 - Sketch',
    title: 'Sketch to lineart preview',
    description:
      'Clean an uploaded sketch into a local lineart preview PNG. Generating a picture from the sketch is disabled honestly until a local sketch/ControlNet worker is available.',
  },
  {
    id: 'erase',
    anchor: 'tool-erase',
    eyebrow: 'Wave 3 - Erase',
    title: 'Remove objects',
    description:
      'Image and video object removal is gated behind a local inpaint/removal worker (LaMa/ProPainter). Disabled honestly with no fake erased output.',
  },
  {
    id: 'relight',
    anchor: 'tool-relight',
    eyebrow: 'Wave 3 - Relight',
    title: 'Relight a photo',
    description:
      'Apply a real local Pillow brightness and colour grade (warm, cool, golden, soft-studio, noir) and download a PNG. Real relighting needs a local IC-Light/SwitchLight worker.',
  },
  {
    id: 'voice-design',
    anchor: 'tool-voice-design',
    eyebrow: 'Wave 3 - Voice Design',
    title: 'Design a voice and direction',
    description:
      'Save described voice designs with delivery directions and render local TTS audio. Direction falls back to default TTS with an honest note.',
  },
  {
    id: 'sense',
    anchor: 'tool-sense',
    eyebrow: 'Wave 3 - Sense',
    title: 'Check transcript heuristics',
    description:
      'Basic transcript heuristics: word count, optional pace estimate, filler-word ratio, simple tone words and an engagement score. No audio/face model.',
  },
];

const WAVE3_BATCH3_TOOLS = [
  {
    id: 'express',
    anchor: 'tool-express',
    eyebrow: 'Wave 3 - Express',
    title: 'Add expression to a clip',
    description:
      'Audio-driven full-face expression and micro-expressions are gated behind a local expression/EMO-style worker. Disabled honestly with no fake output.',
  },
  {
    id: 'gaze',
    anchor: 'tool-gaze',
    eyebrow: 'Wave 3 - Gaze',
    title: 'Redirect gaze in a clip',
    description:
      'Eye-contact and gaze redirection are gated behind a local gaze/DeepVOG-style worker. Disabled honestly with no fake gaze-corrected clip.',
  },
];

const WAVE2_TOOLS = [
  {
    id: 'scan',
    anchor: 'tool-scan',
    eyebrow: 'Scan',
    title: 'Scan a document',
    description:
      'Extract text from TXT, Markdown, CSV or DOCX files locally. Images and PDF need a local OCR worker and say so instead of guessing.',
    actionKey: 'tools.openScan',
  },
  {
    id: 'verify',
    anchor: 'tool-verify',
    eyebrow: 'Verify',
    title: 'Verify media locally',
    description:
      'Check an image, audio or video file for SHA-256, format, embedded metadata and AI-generation markers on this machine.',
    actionKey: 'tools.openVerify',
  },
  {
    id: 'scribe',
    anchor: 'tool-scribe',
    eyebrow: 'Scribe',
    title: 'Scribe text',
    description:
      'Paste a transcript or notes to get local rule-based speaker labels and chapter breaks.',
    actionKey: 'tools.openScribe',
  },
];

const WAVE2_BATCH5_TOOLS = [
  {
    id: 'mirror',
    anchor: 'tool-mirror',
    eyebrow: 'Mirror',
    title: 'Mirror motion check',
    description:
      'Upload a video or image to sample frames locally and estimate simple frame-difference motion. Real-time face/hand tracking needs a local MediaPipe/worker.',
  },
  {
    id: 'gesture',
    anchor: 'tool-gesture',
    eyebrow: 'Gesture',
    title: 'Gesture clips',
    description:
      'Worker-gated gesture clip generation. Shows an honest disabled state and produces no fake body motion without a local gesture worker.',
  },
];

const OTHER_TOOLS = [
  {
    id: 'ask',
    to: '/ask',
    eyebrow: 'Ask',
    title: 'Ask your own documents',
    description:
      'Upload TXT, Markdown, PDF or PPTX files and get grounded answers with clickable citations, sources, notes and reminders.',
    actionKey: 'tools.openAsk',
  },
  {
    id: 'library',
    to: '/library',
    eyebrow: 'Library',
    title: 'Everything you made, in one archive',
    description:
      'Browse clips, chats, notes, reminders, shares and receipts to replay, reuse, share, revoke or back up.',
    actionKey: 'tools.openLibrary',
  },
  {
    id: 'settings',
    to: '/settings',
    eyebrow: 'Settings & Labs',
    title: 'Tune the studio and its connections',
    description:
      'Adjust models, privacy, compliance, channels and security; connect MCP tools, webhooks, embeds and streaming helpers.',
    actionKey: 'tools.openSettings',
    secondaryTo: '/labs',
    secondaryKey: 'tools.openLabs',
  },
];

const TOOL_GROUPS = [
  { id: 'everyday', label: 'Everyday', hint: 'Food, documents, checks', anchor: 'tool-kitchen' },
  { id: 'create', label: 'Photo & video', hint: 'Mirror, gesture, erase, relight, sketch…', anchor: 'tool-mirror' },
  { id: 'audio', label: 'Voice & sound', hint: 'Mix/master, voice design, sense, interpreter…', anchor: 'tool-mix-master' },
  { id: 'advanced', label: '3D & experiments', hint: 'Express, gaze, diagram, vector…', anchor: 'tool-diagram' },
];

export function OtherToolsView() {
  const { t } = useI18n();
  const [legacyOpen, setLegacyOpen] = useState(false);

  function openGroup(anchor: string) {
    setLegacyOpen(true);
    window.setTimeout(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('tools.eyebrow')}</p>
        <h1>{t('tools.title')}</h1>
        <p className="studios-shelf-sub">
          Everyday helpers first. Everything else — photo, voice, 3D and local experiments — is one click away.
        </p>
      </header>
      <div className="tools-clean-top">
        <article className="tools-everyday-card" id="tool-kitchen">
          <span className="tools-everyday-emoji" aria-hidden="true">🍳</span>
          <div>
            <p className="eyebrow">Everyday helper</p>
            <h2>What can I cook?</h2>
            <p className="field-hint">
              Show what you have at home or add a fridge photo — get three simple meals with
              pictures and short cooking steps.
            </p>
          </div>
          <Link className="primary-button" to="/kitchen">
            Open Fridge to dinner
          </Link>
        </article>
        <section className="tools-more-card" aria-label="All tools catalog">
          <div>
            <p className="eyebrow">All tools</p>
            <h2>More tools</h2>
            <p className="field-hint">
              Photo and video, voice and sound, documents, checks, 3D and advanced local
              experiments. Pick a group to open the full list.
            </p>
          </div>
          <div className="tools-group-grid">
            {TOOL_GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                className="tools-group-card"
                onClick={() => openGroup(group.anchor)}
              >
                <strong>{group.label}</strong>
                <span>{group.hint}</span>
              </button>
            ))}
          </div>
          <div className="tools-more-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => setLegacyOpen((value) => !value)}
            >
              {legacyOpen ? 'Hide full tool list' : 'Show all tools & experiments'}
            </button>
            <span className="field-hint">~30 local helpers, grouped for browsing.</span>
          </div>
        </section>
      </div>
      <div className={`tools-legacy${legacyOpen ? '' : ' is-collapsed'}`}>
      <div className="studios-card-grid">
        {OTHER_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <Link className="ui-button ui-button-primary" to={tool.to}>
                {t(tool.actionKey)}
              </Link>
              {'secondaryTo' in tool && tool.secondaryTo && (
                <Link className="text-button" to={tool.secondaryTo}>
                  {t(tool.secondaryKey as string)}
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
      <header className="studios-shelf-head">
        <p className="eyebrow">Wave 2 helpers</p>
        <h2>Scan, verify, revoice and scribe</h2>
        <p className="studios-shelf-sub">
          Local utility panels for documents, media checks, speech conversion and speaker/chapter
          labels.
        </p>
      </header>
      <div className="studios-card-grid">
        {WAVE2_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <a className="ui-button ui-button-primary" href={`#${tool.anchor}`}>
                {t(tool.actionKey)}
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="tools-utility-panels" id="tool-scan">
        <ScanDocumentPanel />
      </div>
      <div className="tools-utility-panels" id="tool-verify">
        <VerifyMediaPanel />
      </div>
      <div className="tools-utility-panels" id="tool-scribe">
        <ScribeTextPanel />
      </div>
      <header className="studios-shelf-head">
        <p className="eyebrow">Wave 2 batch 5</p>
        <h2>Motion, gesture, capture, restyle and dress</h2>
        <p className="studios-shelf-sub">
          Honest local checks and worker-gated helpers with no fake output when a worker or model
          is unavailable.
        </p>
      </header>
      <div className="studios-card-grid">
        {WAVE2_BATCH5_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <a className="ui-button ui-button-primary" href={`#${tool.anchor}`}>
                Open {tool.title}
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="tools-utility-panels" id="tool-mirror">
        <MirrorMotionPanel />
      </div>
      <div className="tools-utility-panels" id="tool-gesture">
        <GestureClipPanel />
      </div>
      <header className="studios-shelf-head">
        <p className="eyebrow">Wave 3 batch 1</p>
        <h2>Diagram, vector and audio mastering</h2>
        <p className="studios-shelf-sub">
          CPU-first local creation helpers with deterministic fallbacks and honest notes. No cloud
          service and no GPU worker required.
        </p>
      </header>
      <div className="studios-card-grid">
        {WAVE3_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <a className="ui-button ui-button-primary" href={`#${tool.anchor}`}>
                {t(tool.actionKey)}
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="tools-utility-panels" id="tool-diagram">
        <DiagramPanel />
      </div>
      <div className="tools-utility-panels" id="tool-vector">
        <VectorPanel />
      </div>
      <div className="tools-utility-panels" id="tool-mix-master">
        <MixMasterPanel />
      </div>
      <header className="studios-shelf-head">
        <p className="eyebrow">Wave 3 batch 2</p>
        <h2>Sketch, erase, relight, voice design and sense</h2>
        <p className="studios-shelf-sub">
          Local creation modes and transcript heuristics with honest worker gates and no fake
          output when a local model is missing.
        </p>
      </header>
      <div className="studios-card-grid">
        {WAVE3_BATCH2_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <a className="ui-button ui-button-primary" href={`#${tool.anchor}`}>
                Open {tool.title}
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="tools-utility-panels" id="tool-sketch">
        <SketchPanel />
      </div>
      <div className="tools-utility-panels" id="tool-erase">
        <ErasePanel />
      </div>
      <div className="tools-utility-panels" id="tool-relight">
        <RelightPanel />
      </div>
      <div className="tools-utility-panels" id="tool-voice-design">
        <VoiceDesignPanel />
      </div>
      <div className="tools-utility-panels" id="tool-sense">
        <SensePanel />
      </div>
      <header className="studios-shelf-head">
        <p className="eyebrow">Wave 3 batch 3</p>
        <h2>Express and gaze</h2>
        <p className="studios-shelf-sub">
          Presence abilities with honest local worker gates and no fake motion or gaze output.
          Duplex conversation lives in Talk & Play.
        </p>
      </header>
      <div className="studios-card-grid">
        {WAVE3_BATCH3_TOOLS.map((tool) => (
          <article key={tool.id} className="studios-card" data-tool={tool.id}>
            <span className="eyebrow">{tool.eyebrow}</span>
            <h3>{tool.title}</h3>
            <p>{tool.description}</p>
            <div className="persona-action-row">
              <a className="ui-button ui-button-primary" href={`#${tool.anchor}`}>
                Open {tool.title}
              </a>
            </div>
          </article>
        ))}
      </div>
      <div className="tools-utility-panels" id="tool-express">
        <ExpressPanel />
      </div>
      <div className="tools-utility-panels" id="tool-gaze">
        <GazePanel />
      </div>

      </div>
    </div>
  );
}
