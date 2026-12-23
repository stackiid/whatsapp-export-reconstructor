import { Presence } from "./motion";
import {useLayerBack} from "./navigation";
import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { cn } from "@/utils/cn";
import { IconSpinner, IconAlert, IconCheck, IconClose, IconInfo } from "./icons";

/* ------------------------------------------------------------------ reveal */

export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      node.classList.add("revealed");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            node.classList.add("revealed");
            observer.disconnect();
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className={cn("reveal", className)} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ escape */

export function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active, onEscape]);
}

/* -------------------------------------------------------------------- sheet */

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEscape(open, onClose);
  useLayerBack(open, onClose);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const trigger = document.activeElement;
    const controls = () => Array.from(panel.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]',
    )).filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.getClientRects().length);
    const contain = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const targets = controls();
      const first = targets[0] ?? panel;
      const last = targets[targets.length - 1] ?? panel;
      if (document.activeElement === (event.shiftKey ? first : last) || document.activeElement === panel) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    panel.addEventListener("keydown", contain);
    (panel.querySelector<HTMLElement>("[data-initial-focus]") ?? controls()[0] ?? panel).focus({preventScroll:true});
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      panel.removeEventListener("keydown", contain);
      document.body.style.overflow = previous;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);

  const width = size === "sm" ? "sm:max-w-sm" : size === "lg" ? "sm:max-w-3xl" : "sm:max-w-xl";

  return (
    <Presence>{open ? (
    <div className="sheet-layer fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="overlay-in absolute inset-0 bg-[var(--scrim)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "sheet-in relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[var(--radius-lg)] border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-3)] sm:rounded-[var(--radius-lg)]",
          width,
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
          <div>
            <h2 className="text-[20px]">{title}</h2>
            {description ? <p className="mt-1 text-[14px] text-[var(--text-3)]">{description}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <IconClose />
          </button>
        </header>
        <div className="thin-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <footer className="safe-bottom border-t border-[var(--line)] bg-[var(--surface-2)] px-5 py-3">{footer}</footer> : null}
      </div>
    </div>
    ) : null}</Presence>
  );
}

/* --------------------------------------------------------------- segmented */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  size?: "sm" | "md";
}) {
  return (
    <div>
      {label ? <span className="label">{label}</span> : null}
      <div
        role="radiogroup"
        aria-label={label}
        className="segmented"
        data-size={size}
      >
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              tabIndex={active || (!options.some((o) => o.value === value) && option === options[0]) ? 0 : -1}
              onKeyDown={(event) => {
                const group = event.currentTarget.parentElement;
                if (!group) return;
                const radios = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="radio"]:enabled'));
                const direction = getComputedStyle(group).direction === "rtl" ? -1 : 1;
                const step = {ArrowLeft:-direction, ArrowRight:direction, ArrowUp:-1, ArrowDown:1}[event.key];
                if (!step && event.key !== "Home" && event.key !== "End") return;
                event.preventDefault();
                event.stopPropagation();
                const index = event.key === "Home" ? 0 : event.key === "End" ? radios.length - 1 :
                    (radios.indexOf(event.currentTarget) + (step ?? 0) + radios.length) % radios.length;
                radios[index]?.focus();
                radios[index]?.click();
              }}
              aria-checked={active}
              onClick={() => onChange(option.value)}
              title={option.hint}
              className={cn(
                "transition-[background-color,color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-in-out)]",
                active
                  ? "bg-[var(--brand-soft)] text-[var(--brand-ink)] ring-1 ring-[var(--brand)]"
                  : "text-[var(--text-3)] hover:bg-[var(--surface)] hover:text-[var(--text)]",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- callout */

export function Callout({
  tone = "info",
  title,
  children,
  icon,
}: {
  tone?: "info" | "ok" | "warn" | "danger" | "brand";
  title?: string;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  const tones: Record<string, string> = {
    info: "border-[var(--info)]/35 bg-[var(--info-soft)] text-[var(--info)]",
    ok: "border-[var(--ok)]/35 bg-[var(--ok-soft)] text-[var(--ok)]",
    warn: "border-[var(--warn)]/35 bg-[var(--warn-soft)] text-[var(--warn)]",
    danger: "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)]",
    brand: "border-[var(--brand)]/35 bg-[var(--brand-soft)] text-[var(--brand-ink)]",
  };
  const Default = tone === "danger" || tone === "warn" ? IconAlert : tone === "ok" ? IconCheck : IconInfo;
  return (
    <div className={cn("flex gap-3 rounded-[var(--radius)] border px-4 py-3.5", tones[tone])}>
      <span className="mt-0.5 flex-none">{icon ?? <Default size={18} />}</span>
      <div className="min-w-0 text-[14px] leading-[1.45]">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "text-[var(--text-2)]")}>{children}</div> : null}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- progress */

export function Progress({ value, label }: { value: number | null; label?: string }) {
  return (
    <div>
      {label ? (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <span className="text-[12px] font-semibold text-[var(--text-2)]">{label}</span>
          {value !== null ? <span className="text-[12px] tabular-nums text-[var(--text-3)]">{Math.round(value * 100)}%</span> : null}
        </div>
      ) : null}
      <div className="progress-track" role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
        {value === null ? <div className="progress-indeterminate" /> : <div className="progress-fill" style={{ width: `${Math.max(2, value * 100)}%` }} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- stats */

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "ok" | "warn" | "danger" | "muted" }) {
  const toneClass =
    tone === "ok" ? "text-[var(--ok)]" : tone === "warn" ? "text-[var(--warn)]" : tone === "danger" ? "text-[var(--danger)]" : tone === "muted" ? "text-[var(--text-3)]" : "text-[var(--text)]";
  return (
    <div className="panel px-3.5 py-3">
      <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-3)]">{label}</div>
      <div className={cn("mt-0.5 text-[20px] font-semibold tabular-nums leading-tight", toneClass)} style={{ fontFamily: "var(--font-display)" }}>
        {value}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ switch */

export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (next: boolean) => void; label: string; description?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-[14px] font-semibold">{label}</div>
        {description ? <p className="mt-0.5 text-[12px] leading-snug text-[var(--text-3)]">{description}</p> : null}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch mt-0.5" onClick={() => onChange(!checked)} />
    </div>
  );
}

/* ------------------------------------------------------------------- misc */

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" role="status" aria-label="Working"><IconSpinner size={size} /></span>;
}

export function Divider({ label }: { label?: string }) {
  if (!label) return <hr className="my-4 border-0 border-t border-[var(--line)]" />;
  return (
    <div className="my-4 flex items-center gap-3">
      <hr className="flex-1 border-0 border-t border-[var(--line)]" />
      <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--text-3)]">{label}</span>
      <hr className="flex-1 border-0 border-t border-[var(--line)]" />
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-6 py-10 text-center">
      {icon ? <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-ink)]">{icon}</span> : null}
      <h3 className="text-[16px]">{title}</h3>
      {children ? <div className="max-w-md text-[14px] leading-relaxed text-[var(--text-3)]">{children}</div> : null}
    </div>
  );
}

export function KeyValue({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-[var(--line)] overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
      {items.map(([key, value]) => (
        <div key={key} className="flex items-start justify-between gap-4 bg-[var(--surface)] px-3.5 py-2.5">
          <dt className="flex-none text-[12px] font-semibold text-[var(--text-3)]">{key}</dt>
          <dd className="min-w-0 text-right text-[14px] break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Highlight({ text, ranges }: { text: string; ranges: [number, number][] }) {
  if (ranges.length === 0) return <>{text}</>;
  const nodes: ReactNode[] = [];
  let cursor = 0;
  const merged = [...ranges].sort((a, b) => a[0] - b[0]);
  merged.forEach(([start, end], i) => {
    const from = Math.max(cursor, start);
    const to = Math.min(text.length, end);
    if (from > cursor) nodes.push(text.slice(cursor, from));
    if (to > from) nodes.push(<mark key={`${i}-${from}`} className="hit">{text.slice(from, to)}</mark>);
    cursor = Math.max(cursor, to);
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}
