import { clsx } from 'clsx';
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react';

export { clsx };

type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'bad';

const toneBadge: Record<Tone, string> = {
  neutral: 'bg-subtle text-ink-2 ring-line',
  accent: 'bg-accent-soft text-accent-ink ring-[#d9e0ff]',
  ok: 'bg-ok-soft text-ok ring-[#cdebd9]',
  warn: 'bg-warn-soft text-warn ring-[#f8e1bd]',
  bad: 'bg-bad-soft text-bad ring-[#f6cccc]',
};
const toneDot: Record<Tone, string> = { neutral: 'bg-faint', accent: 'bg-accent', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' };

export function Badge({ tone = 'neutral', children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-medium ring-1 ring-inset', toneBadge[tone], className)}>
      {dot && <span className={clsx('size-1.5 rounded-full', toneDot[tone])} />}
      {children}
    </span>
  );
}

export function StatusBadge({ map, value }: { map: Record<string, { label: string; tone: Tone }>; value: string | null | undefined }) {
  const m = value ? map[value] : undefined;
  return <Badge tone={m?.tone ?? 'neutral'} dot>{m?.label ?? value ?? '—'}</Badge>;
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const btnVariant: Record<BtnVariant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover shadow-[inset_0_1px_0_rgba(255,255,255,.15)] disabled:bg-accent/50',
  secondary: 'bg-surface text-ink ring-1 ring-inset ring-line-strong hover:bg-subtle disabled:text-faint',
  ghost: 'text-ink-2 hover:bg-subtle disabled:text-faint',
  danger: 'bg-bad text-white hover:bg-[#b82626] disabled:bg-bad/50',
};

export function Button({
  variant = 'secondary', size = 'md', loading, icon, children, className, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        'inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:cursor-not-allowed',
        size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-8.5 px-3 text-[13px]',
        btnVariant[variant],
        className,
      )}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <div className={clsx('rounded-xl border border-line bg-surface shadow-card', pad && 'p-5', className)}>{children}</div>;
}

export function CardHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
      <div className="min-w-0">
        <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
        {description && <p className="mt-0.5 text-[12.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12px] font-medium text-muted">{eyebrow}</div>}
        <h1 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12.5px] font-medium text-ink-2">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12px] text-bad">{error}</span> : hint ? <span className="mt-1 block text-[12px] text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-[13.5px] text-ink placeholder:text-faint outline-none transition focus:border-accent focus:ring-3 focus:ring-accent/15 disabled:bg-subtle',
        props.className,
      )}
    />
  );
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'h-8.5 rounded-lg border border-line-strong bg-surface pl-2.5 pr-7 text-[13px] text-ink outline-none focus:border-accent focus:ring-3 focus:ring-accent/15',
        props.className,
      )}
    >
      {children}
    </select>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('size-4 animate-spin text-muted', className)} />;
}

export function Loading({ label = 'Yükleniyor…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted">
      <Spinner /> {label}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {icon && <div className="mb-3 grid size-10 place-items-center rounded-xl bg-subtle text-muted ring-1 ring-line">{icon}</div>}
      <div className="text-[14px] font-semibold text-ink">{title}</div>
      {children && <div className="mt-1 max-w-md text-[13px] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

const calloutTone = {
  info: { cls: 'border-[#d9e0ff] bg-accent-soft/60 text-ink-2', icon: Info, ic: 'text-accent' },
  warn: { cls: 'border-[#f3dcb6] bg-warn-soft text-ink-2', icon: AlertTriangle, ic: 'text-warn' },
  bad: { cls: 'border-[#f3c7c7] bg-bad-soft text-ink-2', icon: XCircle, ic: 'text-bad' },
  ok: { cls: 'border-[#c9e7d5] bg-ok-soft text-ink-2', icon: CheckCircle2, ic: 'text-ok' },
};

export function Callout({ tone = 'info', title, children, action }: { tone?: keyof typeof calloutTone; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const t = calloutTone[tone];
  const I = t.icon;
  return (
    <div className={clsx('flex gap-3 rounded-xl border px-4 py-3 text-[13px] leading-relaxed', t.cls)}>
      <I className={clsx('mt-0.5 size-4 shrink-0', t.ic)} />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-ink">{title}</div>}
        {children && <div className={clsx(title && 'mt-0.5')}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[12.5px] font-medium text-muted">{label}</div>
      <div className={clsx('tnum mt-1.5 text-[24px] font-semibold leading-none tracking-[-0.02em]', tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : 'text-ink')}>
        {value}
      </div>
      {hint && <div className="mt-1.5 truncate text-[12px] text-muted">{hint}</div>}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-left text-[13px]">{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={clsx('h-9 whitespace-nowrap border-b border-line bg-[#fafbfc] px-4 text-[12px] font-medium text-muted first:pl-5 last:pr-5', className)}>{children}</th>;
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={clsx('border-b border-line px-4 py-2.5 align-middle first:pl-5 last:pr-5 group-last:border-0', className)}>{children}</td>;
}

export function Modal({ open, onClose, title, description, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 p-4 pt-[10vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className={clsx('w-full rounded-2xl border border-line bg-surface shadow-pop', wide ? 'max-w-2xl' : 'max-w-md')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 text-[13px] leading-relaxed text-muted">{description}</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-subtle" aria-label="Kapat">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 rounded-b-2xl border-t border-line bg-[#fafbfc] px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ value: T; label: string; count?: number }> }) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <button
          key={i.value}
          onClick={() => onChange(i.value)}
          className={clsx(
            '-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-[13px] font-medium transition-colors',
            value === i.value ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink-2',
          )}
        >
          {i.label}
          {i.count !== undefined && <span className="tnum rounded bg-subtle px-1 text-[11px] text-muted">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function KV({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-[minmax(90px,auto)_1fr]">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="border-b border-line py-2 text-[12.5px] text-muted">{k}</dt>
          <dd className="min-w-0 break-words border-b border-line py-2 text-[13px] text-ink">{v ?? <span className="text-faint">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[12px] text-ink-2">{children}</span>;
}

export function Missing({ children = 'Mağaza verisinde yok' }: { children?: ReactNode }) {
  return <span className="text-[12.5px] italic text-faint">{children}</span>;
}

export function ProgressBar({ value, max, tone = 'accent' }: { value: number; max: number; tone?: Tone }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
      <div className={clsx('h-full rounded-full transition-[width]', toneDot[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}
