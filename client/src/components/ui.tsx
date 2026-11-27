import { useEffect, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { Activity, Loader2, X } from 'lucide-react';

export const cn = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

type CardProps = HTMLAttributes<HTMLDivElement> & { accent?: string; hover?: boolean };

/** Rounded glass card. `accent` tints it and colours the hover bar, like the reference tiles. */
export function Card({ accent, hover, className, style, ...rest }: CardProps) {
  return (
    <div
      className={cn('card', hover && 'card-hover', className)}
      style={{ ...(accent ? ({ '--accent': accent } as CSSProperties) : null), ...style }}
      {...rest}
    />
  );
}

export function IconTile({ children, accent }: { children: ReactNode; accent?: string }) {
  return (
    <div
      className="grid size-12 place-items-center rounded-2xl border border-line bg-surface-2 text-fg"
      style={accent ? { color: accent } : undefined}
    >
      {children}
    </div>
  );
}

/** Small uppercase label + bold value capsule (the "RATING 2185" element). */
export function Pill({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <span className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 text-sm">
      <Activity className="size-3.5 text-muted" aria-hidden />
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</span>
      {value !== undefined && <span className="font-bold text-fg">{value}</span>}
    </span>
  );
}

export function PageHeader({ icon, title, subtitle, action, accent }: { icon: ReactNode; title: string; subtitle: string; action?: ReactNode; accent: string }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-4">
        <span className="mt-1.5 [&>svg]:size-8" style={{ color: accent }}>
          {icon}
        </span>
        <div>
          <h1 className="title-gradient text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
          <p className="mt-2 text-base font-medium text-muted">{subtitle}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger'; loading?: boolean };

export function Button({ variant = 'primary', loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-fg text-bg hover:opacity-85',
        variant === 'ghost' && 'border border-line bg-surface-2 text-fg hover:border-fg/30',
        variant === 'danger' && 'border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20',
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const fieldClass =
  'w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-fg placeholder:text-muted outline-none transition focus:border-fg/40';

export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-rose-500">{error}</span>}
    </label>
  );
}

export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} className={cn(fieldClass, props.className)} />;
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} className={cn(fieldClass, props.className)} />;

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-500">
      {children}
    </p>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 aria-label="Loading" className={cn('size-6 animate-spin text-muted', className)} />;
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <p className="text-lg font-bold">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted">{hint}</p>}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label={title} className="card relative w-full max-w-md p-7">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-muted transition hover:bg-surface-2 hover:text-fg">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
