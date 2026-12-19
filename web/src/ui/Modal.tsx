import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const modalStack: { token: symbol; order: number }[] = [];
let nextModalOrder = 0;

function focusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  const selectors = [
    'a[href]',
    'button:not(:disabled)',
    'input:not(:disabled)',
    'select:not(:disabled)',
    'textarea:not(:disabled)',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');
  return Array.from(container.querySelectorAll<HTMLElement>(selectors)).filter(
    (element) => element.getAttribute('aria-hidden') !== 'true' && !element.hasAttribute('hidden'),
  );
}

const hiddenState = new Map<HTMLElement, { inert: boolean; ariaHidden: string | null }>();

function restoreElement(element: HTMLElement): void {
  const previous = hiddenState.get(element);
  if (previous) {
    if (!previous.inert) element.removeAttribute('inert');
    if (previous.ariaHidden === null) element.removeAttribute('aria-hidden');
    else element.setAttribute('aria-hidden', previous.ariaHidden);
    hiddenState.delete(element);
  } else {
    element.removeAttribute('inert');
    element.removeAttribute('aria-hidden');
  }
}

function syncAriaHidden(): void {
  const layers = Array.from(
    document.querySelectorAll<HTMLElement>('[data-modal-layer="true"]'),
  ).sort(
    (a, b) => Number(a.dataset.modalOrder ?? '0') - Number(b.dataset.modalOrder ?? '0'),
  );
  if (layers.length === 0) {
    for (const element of Array.from(hiddenState.keys())) restoreElement(element);
    return;
  }
  const top = layers[layers.length - 1] ?? null;
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
    const isLayer = child.dataset.modalLayer === 'true';
    const shouldInert = isLayer ? child !== top : true;
    if (shouldInert) {
      if (!hiddenState.has(child)) {
        hiddenState.set(child, {
          inert: child.hasAttribute('inert'),
          ariaHidden: child.getAttribute('aria-hidden'),
        });
      }
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
    } else {
      restoreElement(child);
    }
  }
}

export interface ModalProps {
  open?: boolean;
  titleId: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  busy?: boolean;
  closeOnBackdrop?: boolean;
  as?: 'div' | 'form';
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  ariaDescribedBy?: string;
}

/**
 * Shared accessible dialog: portal, role=dialog, focus trap/restore, Escape (topmost only),
 * inert/aria-hidden background, nested-dialog stacking and optional form wrapper.
 */
export function Modal({
  open = true,
  titleId,
  onClose,
  children,
  className = '',
  busy = false,
  closeOnBackdrop = true,
  as = 'div',
  onSubmit,
  ariaDescribedBy,
}: ModalProps) {
  const [layer] = useState<HTMLElement>(() => {
    const element = document.createElement('div');
    element.className = 'modal-layer';
    element.dataset.modalLayer = 'true';
    return element;
  });
  const id = useId();
  const tokenRef = useRef<symbol>(Symbol('modal'));
  const orderRef = useRef(0);
  if (open && orderRef.current === 0) {
    nextModalOrder += 1;
    orderRef.current = nextModalOrder;
  }
  const dialogRef = useRef<HTMLDivElement & HTMLFormElement>(null);
  const previousFocusRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  onCloseRef.current = onClose;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    const order = orderRef.current || ++nextModalOrder;
    layer.dataset.modalId = id;
    layer.dataset.modalOrder = String(order);
    document.body.appendChild(layer);
    const token = tokenRef.current;
    modalStack.push({ token, order });
    modalStack.sort((a, b) => a.order - b.order);
    syncAriaHidden();

    const focusInitial = () => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const autofocus = dialog.querySelector<HTMLElement>('[autofocus]');
      const target = autofocus ?? focusableElements(dialog)[0] ?? dialog;
      target.focus();
    };
    const timer = window.setTimeout(focusInitial, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1]?.token !== token) return;
      if (event.key === 'Escape') {
        if (busyRef.current) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = focusableElements(dialog);
      if (items.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      const index = modalStack.findIndex((entry) => entry.token === token);
      if (index !== -1) modalStack.splice(index, 1);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      syncAriaHidden();
      const previous = previousFocusRef.current;
      if (previous instanceof HTMLElement && document.contains(previous)) {
        previous.focus();
      }
    };
  }, [open, layer, id]);

  if (!open) return null;

  const backdrop = (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (closeOnBackdrop && !busy && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {as === 'form' ? (
        <form
          ref={dialogRef}
          className={`modal ${className}`.trim()}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={ariaDescribedBy}
          tabIndex={-1}
          onSubmit={onSubmit}
        >
          {children}
        </form>
      ) : (
        <div
          ref={dialogRef}
          className={`modal ${className}`.trim()}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={ariaDescribedBy}
          tabIndex={-1}
        >
          {children}
        </div>
      )}
    </div>
  );

  return createPortal(backdrop, layer);
}
