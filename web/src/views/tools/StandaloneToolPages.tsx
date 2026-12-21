import { Link } from 'react-router-dom';
import { RevoicePanel } from '../studios/RevoicePanel';
import { RelightPanel } from './RelightPanel';
import { RestyleClipPanel } from './RestyleClipPanel';
import { DressTryOnPanel } from './DressTryOnPanel';

function ToolPageShell({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">{eyebrow}</p>
        <div className="persona-action-row">
          <Link className="text-button" to="/apps">
            ‹ All apps
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}

export function RevoicePage() {
  return (
    <ToolPageShell eyebrow="Apps / Revoice">
      <RevoicePanel />
    </ToolPageShell>
  );
}

export function RestylePage() {
  return (
    <ToolPageShell eyebrow="Apps / Restyle">
      <RestyleClipPanel />
    </ToolPageShell>
  );
}

export function DressPage() {
  return (
    <ToolPageShell eyebrow="Apps / Dress">
      <DressTryOnPanel />
    </ToolPageShell>
  );
}

export function RelightPage() {
  return (
    <ToolPageShell eyebrow="Apps / Relight">
      <RelightPanel />
    </ToolPageShell>
  );
}
