import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Icon } from '../ui/Icon';

export interface OverflowMenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  title?: string;
}

export interface OverflowMenuGroup {
  id: string;
  label?: string;
  items: OverflowMenuItem[];
}

interface OverflowMenuProps {
  /** Accessible name of the trigger button, e.g. "Studio menu". */
  label: string;
  groups: OverflowMenuGroup[];
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  disabled?: boolean;
  triggerContent?: ReactNode;
}

function enabledItems(menu: HTMLElement | null): HTMLButtonElement[] {
  if (!menu) return [];
  return Array.from(
    menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
  );
}

export function OverflowMenu({
  label,
  groups,
  className,
  triggerClassName,
  menuClassName,
  disabled = false,
  triggerContent,
}: OverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const visibleGroups = groups.filter((group) => group.items.length > 0);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const first = enabledItems(menuRef.current)[0];
    first?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !menuRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        close(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  const focusRelative = (direction: 1 | -1) => {
    const items = enabledItems(menuRef.current);
    if (items.length === 0) return;
    const currentIndex = items.findIndex((item) => item === document.activeElement);
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + direction + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen(true);
    }
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusRelative(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusRelative(-1);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      enabledItems(menuRef.current)[0]?.focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      const items = enabledItems(menuRef.current);
      items[items.length - 1]?.focus();
      return;
    }
    if (event.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div className={`overflow-menu ${className ?? ''}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className={`overflow-menu-trigger ${triggerClassName ?? ''}`.trim()}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onTriggerKeyDown}
      >
        {triggerContent ?? <Icon name="more" size={20} />}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          className={`overflow-menu-list ${menuClassName ?? ''}`.trim()}
          onKeyDown={onMenuKeyDown}
        >
          {visibleGroups.map((group, groupIndex) => (
            <div key={group.id} className="overflow-menu-group">
              {groupIndex > 0 && <div className="overflow-menu-separator" role="separator" />}
              {group.label && (
                <div className="overflow-menu-group-label" role="presentation">
                  {group.label}
                </div>
              )}
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="overflow-menu-item"
                  disabled={item.disabled}
                  title={item.title}
                  onClick={() => {
                    if (item.disabled) return;
                    close(false);
                    item.onSelect();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
