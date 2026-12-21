import { Link } from 'react-router-dom';
import { DiagramPanel } from './DiagramPanel';
import { GestureClipPanel } from './GestureClipPanel';
import { MirrorMotionPanel } from './MirrorMotionPanel';
import { MixMasterPanel } from './MixMasterPanel';
import { ScanDocumentPanel } from './ScanDocumentPanel';
import { ScribeTextPanel } from './ScribeTextPanel';
import { SensePanel } from './SensePanel';
import { VectorPanel } from './VectorPanel';
import { VerifyMediaPanel } from './VerifyMediaPanel';

function ToolPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">Tools / {title}</p>
        <div className="persona-action-row">
          <Link className="text-button" to="/tools">
            ‹ All tools
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}

export function ScanToolPage() {
  return (
    <ToolPage title="Scan a document">
      <ScanDocumentPanel />
    </ToolPage>
  );
}

export function VerifyToolPage() {
  return (
    <ToolPage title="Verify media">
      <VerifyMediaPanel />
    </ToolPage>
  );
}

export function ScribeToolPage() {
  return (
    <ToolPage title="Scribe text">
      <ScribeTextPanel />
    </ToolPage>
  );
}

export function MirrorToolPage() {
  return (
    <ToolPage title="Mirror motion check">
      <MirrorMotionPanel />
    </ToolPage>
  );
}

export function GestureToolPage() {
  return (
    <ToolPage title="Gesture clips">
      <GestureClipPanel />
    </ToolPage>
  );
}

export function DiagramToolPage() {
  return (
    <ToolPage title="Diagram">
      <DiagramPanel />
    </ToolPage>
  );
}

export function VectorToolPage() {
  return (
    <ToolPage title="Vector">
      <VectorPanel />
    </ToolPage>
  );
}

export function MixMasterToolPage() {
  return (
    <ToolPage title="Mix / Master">
      <MixMasterPanel />
    </ToolPage>
  );
}

export function SenseToolPage() {
  return (
    <ToolPage title="Sense">
      <SensePanel />
    </ToolPage>
  );
}
