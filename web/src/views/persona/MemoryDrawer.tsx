import { Sheet } from '../../ui/Sheet';
import { MemoryPanel } from './MemoryPanel';

export interface MemoryDrawerProps {
  open: boolean;
  onClose: () => void;
  personaId: string;
  personaName: string;
}

export function MemoryDrawer({ open, onClose, personaId, personaName }: MemoryDrawerProps) {
  return (
    <Sheet open={open} titleId="memory-drawer-title" side="right" onClose={onClose}>
      <p className="eyebrow">Memory</p>
      <h2 id="memory-drawer-title">{personaName} remembers</h2>
      <MemoryPanel personaId={personaId} personaName={personaName} />
    </Sheet>
  );
}
