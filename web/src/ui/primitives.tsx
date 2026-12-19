import {
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { initials } from '../format';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`ui-button ui-button-${variant} ${size === 'sm' ? 'ui-button-sm' : ''} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName;
  label: string;
  size?: 'sm' | 'md';
}

export function IconButton({ icon, label, size = 'md', className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      className={`ui-icon-button ${size === 'sm' ? 'ui-icon-button-sm' : ''} ${className}`.trim()}
      aria-label={label}
      title={rest.title ?? label}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : 18} />
    </button>
  );
}

export interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
}

export function Card({ children, className = '', ...rest }: CardProps) {
  return (
    <section className={`ui-card ${className}`.trim()} {...rest}>
      {children}
    </section>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`ui-badge ${tone === 'neutral' ? '' : `ui-badge-${tone}`}`.trim()}>
      {children}
    </span>
  );
}

export interface TabItem {
  id: string;
  label: string;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  label: string;
}

export function Tabs({ items, activeId, onChange, label }: TabsProps) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = items.length - 1;
    const next = items[nextIndex];
    onChange(next.id);
    refs.current[next.id]?.focus();
  }
  return (
    <div className="ui-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          key={item.id}
          ref={(element) => {
            refs.current[item.id] = element;
          }}
          type="button"
          role="tab"
          id={`tab-${item.id}`}
          aria-selected={item.id === activeId}
          aria-controls={`panel-${item.id}`}
          tabIndex={item.id === activeId ? 0 : -1}
          className="ui-tab"
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export interface StepItem {
  id: string;
  label: string;
}

export function Stepper({
  steps,
  currentId,
  completedIds = [],
  label = 'Steps',
}: {
  steps: StepItem[];
  currentId: string;
  completedIds?: string[];
  label?: string;
}) {
  return (
    <ol className="ui-stepper" aria-label={label}>
      {steps.map((step, index) => {
        const current = step.id === currentId;
        const done = completedIds.includes(step.id);
        return (
          <li
            key={step.id}
            className={`ui-step ${current ? 'ui-step-is-current' : ''} ${done ? 'ui-step-is-done' : ''}`.trim()}
            aria-current={current ? 'step' : undefined}
          >
            <span className="ui-step-number" aria-hidden="true">
              {index + 1}
            </span>
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <span className="ui-spinner" role="status" aria-live="polite">
      <span className="ui-spinner-ring" aria-hidden="true" />
      {label}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  const describedBy = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={htmlFor}>
        {label}
      </label>
      <div aria-describedby={describedBy}>{children}</div>
      {hint && !error && (
        <p className="ui-field-hint" id={`${htmlFor}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="ui-field-error" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export type CalloutTone = 'info' | 'success' | 'warning' | 'danger';

export function Callout({
  tone = 'info',
  title,
  children,
}: {
  tone?: CalloutTone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`ui-callout ui-callout-${tone}`}
      role={tone === 'danger' ? 'alert' : 'note'}
    >
      {title && <strong className="ui-callout-title">{title}</strong>}
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <section className="ui-empty-state">
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </section>
  );
}

export function Avatar({
  name,
  src,
  size = 36,
  mode,
  className = '',
}: {
  name: string;
  src?: string | null;
  size?: number;
  mode?: string;
  className?: string;
}) {
  const dimension = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) };
  return (
    <span
      className={`ui-avatar ${mode ? `ui-avatar-mode-${mode}` : ''} ${className}`.trim()}
      style={dimension}
      aria-hidden={src ? undefined : 'true'}
    >
      {src ? <img src={src} alt={name} /> : initials(name)}
    </span>
  );
}

export function ProgressBar({
  value,
  max = 100,
  label,
}: {
  value: number;
  max?: number;
  label?: string;
}) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(safeMax, Math.max(0, value));
  const percent = Math.round((clamped / safeMax) * 100);
  return (
    <div className="ui-progress">
      <div
        className="ui-progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        aria-label={label ?? 'Progress'}
      >
        <div className="ui-progress-fill" style={{ width: `${percent}%` }} />
      </div>
      {label && (
        <span className="ui-progress-label">
          {label}: {clamped} / {safeMax}
        </span>
      )}
    </div>
  );
}
