import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from './Modal';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    if (media.addEventListener) {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, [query]);

  return matches;
}

export function useIsMobile(): boolean {
  return useMediaQuery('(max-width: 720px)');
}

export interface SheetProps {
  open?: boolean;
  titleId: string;
  onClose: () => void;
  side?: 'bottom' | 'right';
  children: ReactNode;
}

export function Sheet({ open = true, titleId, onClose, side = 'bottom', children }: SheetProps) {
  return (
    <Modal
      open={open}
      titleId={titleId}
      onClose={onClose}
      className={`ui-sheet ${side === 'right' ? 'ui-sheet-right' : ''}`.trim()}
    >
      {side === 'bottom' && <div className="ui-sheet-handle" aria-hidden="true" />}
      {children}
    </Modal>
  );
}
