import { AlertTriangle, Check, ChevronDown, Inbox, Loader2, X } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

// ------------------------------------------------------------------ Button

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-brand-gradient text-ink-950 font-semibold shadow-glow hover:brightness-110 hover:shadow-[0_10px_32px_-8px_rgba(34,211,238,0.7)] active:brightness-95',
  secondary: 'bg-white/[0.04] text-fg border border-line-strong hover:bg-white/[0.08] hover:border-fg-subtle/40',
  ghost: 'text-fg-muted hover:text-fg hover:bg-white/[0.06]',
  danger: 'bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20',
};

const SIZES: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5 rounded-md',
  md: 'h-9 px-4 text-sm gap-2 rounded-lg',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cx(
        'inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 active:scale-[0.98]',
        'disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

export function IconButton({ label, className, ...rest }: ButtonProps & { label: string }) {
  return (
    <Tooltip text={label}>
      <Button variant="ghost" size="sm" aria-label={label} className={cx('!px-1.5', className)} {...rest} />
    </Tooltip>
  );
}

// ------------------------------------------------------------------ Inputs

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode }>(
  function Input({ className, icon, ...rest }, ref) {
    return (
      <div className={cx('relative flex items-center', className)}>
        {icon && <span className="pointer-events-none absolute left-2.5 text-fg-subtle">{icon}</span>}
        <input
          ref={ref}
          className={cx(
            'h-9 w-full rounded-lg border border-line-strong bg-ink-950/60 px-3 text-sm text-fg placeholder:text-fg-subtle',
            'transition-colors hover:border-fg-subtle/40 focus:border-accent/60 focus:bg-ink-950/80',
            icon ? 'pl-8' : undefined,
          )}
          {...rest}
        />
      </div>
    );
  },
);

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cx('relative', className)}>
      <select
        className="h-9 w-full cursor-pointer appearance-none rounded-lg border border-line-strong bg-ink-950/60 pl-3 pr-8 text-sm text-fg transition-colors hover:border-fg-subtle/40 focus:border-accent/60"
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-fg-subtle" />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-all duration-200 disabled:opacity-50',
        checked ? 'bg-brand-gradient shadow-glow-sm' : 'bg-ink-600 hover:bg-ink-600/80',
      )}
    >
      <span
        className={cx(
          'inline-block h-4 w-4 rounded-full bg-white shadow-md transition-transform duration-200',
          checked ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cx(
        'flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors',
        checked || indeterminate ? 'border-transparent bg-brand-gradient text-ink-950' : 'border-fg-subtle/40 bg-ink-950/60 hover:border-accent/60',
      )}
    >
      {checked && <Check className="h-3 w-3" strokeWidth={3} />}
      {!checked && indeterminate && <span className="h-0.5 w-2 rounded bg-ink-950" />}
    </button>
  );
}

// ------------------------------------------------------------------ Layout

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx('surface min-w-0 rounded-2xl', className)}>{children}</section>;
}

export function CardHeader({
  title,
  subtitle,
  icon,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3.5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/10 text-accent">{icon}</span>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold tracking-tight text-fg">{title}</h2>
          {subtitle && <p className="line-clamp-2 text-xs text-fg-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </header>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'accent' | 'ok' | 'warn' | 'danger';
}) {
  const color = { default: 'text-fg', accent: 'text-accent', ok: 'text-ok', warn: 'text-warn', danger: 'text-danger' }[tone];
  return (
    <div className="min-w-0">
      <div className="label truncate">{label}</div>
      <div className={cx('num mt-1 text-2xl font-semibold tracking-tight', color)}>{value}</div>
      {hint && <div className="mt-0.5 truncate text-xs text-fg-subtle">{hint}</div>}
    </div>
  );
}

export function Badge({ tone = 'default', children, className }: { tone?: 'default' | 'accent' | 'ok' | 'warn' | 'danger' | 'blue'; children: ReactNode; className?: string }) {
  const styles = {
    default: 'bg-white/[0.04] text-fg-muted border-line-strong',
    accent: 'bg-accent/10 text-accent border-accent/25',
    ok: 'bg-ok/10 text-ok border-ok/25',
    warn: 'bg-warn/10 text-warn border-warn/25',
    danger: 'bg-danger/10 text-danger border-danger/25',
    blue: 'bg-accent-blue/10 text-accent-blue border-accent-blue/25',
  }[tone];
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-2xs font-medium', styles, className)}>
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ States

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-fg-muted" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-accent" />
      {label}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-line-strong bg-gradient-to-b from-white/[0.07] to-white/[0.01] text-accent shadow-card">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <p className="text-sm font-semibold text-fg">{title}</p>
      {body && <p className="mt-1 max-w-sm text-xs leading-relaxed text-fg-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger" role="alert">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function Notice({ tone = 'accent', icon, children }: { tone?: 'accent' | 'warn'; icon?: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cx(
        'flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed',
        tone === 'accent' ? 'border-accent/20 bg-accent/[0.06] text-fg-muted' : 'border-warn/30 bg-warn/10 text-warn',
      )}
    >
      {icon && <span className={cx('mt-0.5 shrink-0', tone === 'accent' && 'text-accent')}>{icon}</span>}
      <div className="flex-1">{children}</div>
    </div>
  );
}

// ------------------------------------------------------------------ Tooltip

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink-800 px-2 py-1 text-2xs text-fg opacity-0 shadow-pop transition-opacity delay-300 group-hover:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}

// ------------------------------------------------------------------ Dialog

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/75 p-4 backdrop-blur-sm animate-fade-in" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={cx('w-full animate-scale-in rounded-2xl border border-line-strong bg-ink-850 bg-card-sheen shadow-pop', wide ? 'max-w-2xl' : 'max-w-md')}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          <IconButton label="Close" icon={<X className="h-4 w-4" />} onClick={onClose} />
        </div>
        <div className="max-h-[65vh] overflow-y-auto px-5 py-4 text-sm text-fg-muted">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-line bg-ink-950/30 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
  loading,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body}
    </Dialog>
  );
}

// ------------------------------------------------------------------ Dropdown menu

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function Dropdown({ trigger, items, align = 'right' }: { trigger: ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-flex">
      <span onClick={() => setOpen((o) => !o)}>{trigger}</span>
      {open && (
        <div
          role="menu"
          className={cx(
            'absolute top-full z-40 mt-1.5 min-w-[210px] animate-scale-in rounded-xl bg-ink-850/95 p-1 shadow-pop backdrop-blur-xl',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={cx(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors disabled:opacity-40',
                item.danger ? 'text-danger hover:bg-danger/10' : 'text-fg hover:bg-white/[0.06]',
              )}
            >
              {item.icon && <span className="text-fg-subtle">{item.icon}</span>}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
