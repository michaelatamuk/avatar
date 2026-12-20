import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { ScanDocumentPanel } from '../tools/ScanDocumentPanel';
import { ScribeTextPanel } from '../tools/ScribeTextPanel';
import { VerifyMediaPanel } from '../tools/VerifyMediaPanel';
import { RevoicePanel } from './RevoicePanel';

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
    id: 'revoice',
    anchor: 'tool-revoice',
    eyebrow: 'Revoice',
    title: 'Revoice speech',
    description:
      'Convert a speech recording locally with the voice-conversion worker and download a labelled WAV. No fake output without a worker.',
    actionKey: 'tools.openRevoice',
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

const OTHER_TOOLS = [
  {
    id: 'docent',
    to: '/studios/docent',
    eyebrow: 'Curator Docent',
    title: 'A venue guide that only answers from approved notes',
    description:
      'Approve every answer, print a QR poster and table tent, and run the visitor kiosk with visible sources and a permanent AI-docent label.',
    actionKey: 'studios.openDocent',
  },
  {
    id: 'care',
    to: '/studios/care',
    eyebrow: 'Care sessions',
    title: 'Staff-facilitated reminiscence sessions',
    description:
      'Pick a theme, bring photos or a song, skip the camera and keep usage stats only unless staff opt in to notes.',
    actionKey: 'studios.openCare',
  },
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
    id: 'enhance',
    to: '/enhance',
    eyebrow: 'Enhance',
    title: 'Upscale and sharpen photos',
    description:
      'Upscale a photo ×2 or ×4 or give it a gentle restore pass, with a before/after preview and PNG download — all on this machine.',
    actionKey: 'tools.openEnhance',
  },
  {
    id: 'cutout',
    to: '/cutout',
    eyebrow: 'Cutout',
    title: 'Remove a plain background',
    description:
      'Make the background transparent and download a PNG. The built-in cutout handles plain backdrops; a local worker handles complex photos.',
    actionKey: 'tools.openCutout',
  },
  {
    id: 'clean',
    to: '/clean',
    eyebrow: 'Clean',
    title: 'Denoise audio and try a basic vocal split',
    description:
      'Reduce background noise or run a basic stereo vocal/instrumental separation, compare before and after, and download a WAV — all on this machine.',
    actionKey: 'tools.openClean',
  },
  {
    id: 'sculpt',
    to: '/sculpt',
    eyebrow: 'Sculpt',
    title: 'Turn a photo into a turntable preview',
    description:
      'Make a local animated 2.5D turntable GIF offline, or generate a real GLB mesh when the local TripoSR worker is available - labelled honestly, no cloud 3D service.',
    actionKey: 'tools.openSculpt',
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

export function OtherToolsView() {
  const { t } = useI18n();
  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{t('tools.eyebrow')}</p>
        <h1>{t('tools.title')}</h1>
        <p className="studios-shelf-sub">{t('tools.subtitle')}</p>
      </header>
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
      <div className="tools-utility-panels" id="tool-revoice">
        <RevoicePanel />
      </div>
      <div className="tools-utility-panels" id="tool-scribe">
        <ScribeTextPanel />
      </div>
    </div>
  );
}
