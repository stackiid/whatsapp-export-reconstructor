import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { registry } from "@/core/resources";
import { formatBytes } from "@/core/archive";
import { BROWSER_RENDERABLE } from "@/core/signatures";
import { findOriginalRanges } from "@/core/search";
import { Highlight } from "@/components/ui";
import type { ArchiveEntry, ChatAttachment, ChatMessage } from "@/core/types";
import {
  IconAlert,
  IconArrowRight,
  IconClose,
  IconDoc,
  IconDownload,
  IconFileWarning,
  IconImage,
  IconInfo,
  IconSticker,
  IconVideo,
  IconZoomIn,
  IconZoomOut,
} from "./icons";

export const ACCENTS = ["#0f766e", "#b45309", "#1d4ed8", "#be123c", "#15803d", "#0e7490", "#9a3412", "#4d7c0f"];

export function accentFor(participantId: string | undefined, participants: { id: string }[]): string {
  if (!participantId) return "var(--text-3)";
  const index = participants.findIndex((p) => p.id === participantId);
  return ACCENTS[(index < 0 ? 0 : index) % ACCENTS.length];
}

export function CategoryGlyph({ category, size = 18 }: { category: string; size?: number }) {
  if (category === "image") return <IconImage size={size} />;
  if (category === "video") return <IconVideo size={size} />;
  if (category === "audio") return <AudioGlyph size={size} />;
  if (category === "sticker") return <IconSticker size={size} />;
  if (category === "document") return <IconDoc size={size} />;
  return <IconDoc size={size} />;
}

function AudioGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M4 12v1.5M8 8.5v7M12 6v12M16 9.5v5M20 11.5v2" />
    </svg>
  );
}

/** Creates the object URL only once the block is actually near the viewport. */
export function useLazyObjectUrl(entry: ArchiveEntry | undefined, enabled = true) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!visible || !entry || url || failed) return;
    let alive = true;
    registry
      .getObjectUrl(entry)
      .then((result) => {
        if (!alive) return;
        if (result) setUrl(result);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [visible, entry, url, failed]);

  return { ref, url, failed, visible };
}

export function MediaBlock({
  attachment,
  entry,
  onOpenViewer,
  compact,
}: {
  attachment: ChatAttachment;
  entry?: ArchiveEntry;
  onOpenViewer?: () => void;
  compact?: boolean;
}) {
  const { ref, url, failed } = useLazyObjectUrl(entry, attachment.status !== "missing");

  if (attachment.status === "missing" || !entry) {
    return (
      <div className="mt-1 flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-dashed border-[var(--chat-meta)] px-2.5 py-2 text-[var(--chat-meta)]">
        <span className="mt-0.5 flex-none">
          <IconFileWarning size={16} />
        </span>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-semibold">{attachment.filename || `${attachment.category} referenced but not included`}</div>
          <div className="mt-0.5 text-[12px] leading-snug">{attachment.statusReason}</div>
        </div>
      </div>
    );
  }

  const mime = entry.mime ?? "";
  const renderable = BROWSER_RENDERABLE[mime];
  const activeContent = entry.flags.includes("active-content");

  if (url && !activeContent && renderable === "image") {
    const isSticker = attachment.category === "sticker";
    return (
      <div ref={ref} className={cn("mt-1", isSticker ? "w-fit" : "")}>
        <button
          type="button"
          onClick={onOpenViewer}
          className={cn(
            "block overflow-hidden rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--chat-meta)_12%,transparent)] transition-transform",
            onOpenViewer && "cursor-zoom-in hover:opacity-95",
            isSticker ? "max-w-[170px] bg-transparent" : "max-w-full",
          )}
          aria-label={`Open ${attachment.filename || "image"} in viewer`}
        >
          <img
            src={url}
            alt={attachment.filename ? `Attachment ${attachment.filename}` : "Image attachment"}
            className={cn("block h-auto max-h-[420px] w-full object-cover", isSticker && "max-h-[170px] w-auto object-contain")}
            loading="lazy"
            decoding="async"
          />
        </button>
        {attachment.status !== "matched" ? <StatusLine attachment={attachment} /> : null}
      </div>
    );
  }

  if (url && renderable === "video") {
    return (
      <div ref={ref} className="mt-1">
        <video
          src={url}
          controls
          preload="metadata"
          playsInline
          className="max-h-[420px] w-full max-w-[320px] rounded-[var(--radius-sm)] bg-black"
          aria-label={attachment.filename || "Video attachment"}
        />
        {attachment.status !== "matched" ? <StatusLine attachment={attachment} /> : null}
      </div>
    );
  }

  if (url && renderable === "audio") {
    return (
      <div ref={ref} className="mt-1.5 w-[240px] max-w-full">
        <audio src={url} controls preload="metadata" className="w-full" aria-label={attachment.filename || "Audio attachment"} />
        <div className="mt-1 flex items-center justify-between gap-2 text-[12px] text-[var(--chat-meta)]">
          <span className="truncate">{attachment.filename || "audio"}</span>
          {entry.uncompressedSize !== undefined ? <span className="flex-none tabular-nums">{formatBytes(entry.uncompressedSize)}</span> : null}
        </div>
        {attachment.status !== "matched" ? <StatusLine attachment={attachment} /> : null}
      </div>
    );
  }

  // Documents, unsupported codecs and active content: described, downloadable, never executed.
  return (
    <div ref={ref} className={cn("mt-1.5 flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-2", compact && "max-w-[260px]")}>
      <span className="mt-0.5 flex-none text-[var(--text-3)]">
        <CategoryGlyph category={attachment.category} size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-semibold text-[var(--text)]">{attachment.filename || entry.name}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--text-3)]">
          <span className="tabular-nums">{entry.uncompressedSize !== undefined ? formatBytes(entry.uncompressedSize) : "size unknown"}</span>
          <span>{mime || "type unknown"}</span>
          {entry.signatureVerified ? <span title="Confirmed by reading the file header">signature verified</span> : <span>extension only</span>}
        </div>
        {attachment.status !== "matched" ? <StatusLine attachment={attachment} /> : null}
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {url ? (
            <a className="btn btn-outline btn-sm" href={url} download={attachment.filename || entry.name}>
              <IconDownload size={16} /> Download original
            </a>
          ) : failed ? (
            <span className="text-[12px] text-[var(--danger)]">Could not be extracted from the archive</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function StatusLine({ attachment }: { attachment: ChatAttachment }) {
  const tone = attachment.status === "ambiguous" ? "text-[var(--warn)]" : attachment.status === "unsupported" ? "text-[var(--info)]" : "text-[var(--chat-meta)]";
  return (
    <div className={cn("mt-1 flex items-start gap-1.5 text-[12px] leading-snug", tone)}>
      <span className="mt-[2px] flex-none">
        {attachment.status === "unsupported" ? <IconInfo size={12} /> : <IconAlert size={12} />}
      </span>
      <span>
        <span className="font-semibold uppercase tracking-[0.04em]">{attachment.status}</span> — {attachment.statusReason}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ bubble */

export function MessageRow({
  message,
  isMine,
  showSender,
  accent,
  entriesById,
  flash,
  selectMode,
  selected,
  onToggleSelect,
  onOpenViewer,
  marks,
  onOpenActions,
  highlightTerms,
}: {
  message: ChatMessage;
  isMine: boolean;
  showSender: boolean;
  accent: string;
  entriesById: Map<string, ArchiveEntry>;
  flash?: boolean;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onOpenViewer?: (attachmentId: string) => void;
  /** Which local marks this message carries. */
  marks?: { bookmark: boolean; favorite: boolean; pin: boolean };
  onOpenActions?: () => void;
  /** Folded search terms to highlight in the body (search-result highlighting). */
  highlightTerms?: string[];
}) {
  const bodyRanges = useMemo(
    () => (highlightTerms && highlightTerms.length > 0 && message.body ? highlightTerms.flatMap((t) => findOriginalRanges(message.body, t)) : []),
    [highlightTerms, message.body],
  );
  if (message.isSystemEvent && !message.senderName) {
    return (
      <div id={`msg-${message.id}`} className="my-1.5 flex justify-center px-2">
        <div className={cn("system-chip", flash && "flash-target")}>
          <span className="whitespace-pre-wrap break-words" dir="auto">{message.body || "System event"}</span>
          {onOpenActions ? <button type="button" className="ml-2 min-h-[28px] min-w-[28px]" aria-label="System event details" aria-haspopup="dialog" onClick={onOpenActions}>···</button> : null}
        </div>
      </div>
    );
  }

  return (
    <div id={`msg-${message.id}`} className={cn("my-[3px] flex items-end gap-2 px-2", isMine ? "justify-end" : "justify-start")}>
      {selectMode ? (
        <button
          type="button"
          onClick={onToggleSelect}
          aria-pressed={Boolean(selected)}
          aria-label={selected ? "Deselect message" : "Select message"}
          className={cn(
            "mb-1 flex h-6 w-6 flex-none items-center justify-center rounded-[var(--radius-sm)] border transition-colors",
            selected ? "border-[var(--action)] bg-[var(--action)] text-[var(--on-action)]" : "border-[var(--line-strong)] bg-[var(--surface)]",
          )}
        >
          {selected ? <IconClose size={16} /> : null}
        </button>
      ) : null}
      <div className={cn("bubble content-visibility-auto", isMine ? "bubble-out" : "bubble-in", flash && "flash-target")}>
        {showSender && message.senderName ? (
          <div className="mb-[2px] truncate text-[12px] font-semibold" style={{ color: isMine ? undefined : accent }}>
            {message.senderName}
          </div>
        ) : null}
        {message.attachments.map((attachment) => (
          <MediaBlock
            key={attachment.id}
            attachment={attachment}
            entry={attachment.entryId ? entriesById.get(attachment.entryId) : undefined}
            onOpenViewer={onOpenViewer && attachment.status !== "missing" ? () => onOpenViewer(attachment.id) : undefined}
          />
        ))}
        {message.body ? (
          <div className="bubble-body" dir="auto">{bodyRanges.length > 0 ? <Highlight text={message.body} ranges={bodyRanges} /> : message.body}</div>
        ) : null}
        <div className="bubble-meta">
          {message.isSystemEvent ? <span className="mr-auto italic opacity-80">{message.body ? "event" : ""}</span> : null}
          {message.diagnostics.length > 0 ? (
            <span
              className="mr-auto inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--warn)]"
              title={message.diagnostics.join("\n")}
            >
              <IconInfo size={12} /> {message.diagnostics.length}
            </span>
          ) : null}
          {marks?.pin ? <span className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]" aria-label="Pinned message">Pinned</span> : null}
          {marks?.favorite ? <span className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]" aria-label="Favorite message">Favorite</span> : null}
          {marks?.bookmark ? <span className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]" aria-label="Bookmarked message">Saved</span> : null}
          {message.type !== "text" && message.type !== "system" && message.attachments.length === 0 ? (
            <span className="mr-1 text-[12px] uppercase tracking-[0.04em] opacity-80" title="Message type as detected from the export">{message.type}</span>
          ) : null}
          <span className="tabular-nums" title={message.rawTimestamp}>
            {message.timestampIso ? message.timestampIso.slice(11, 16) : message.rawTimestamp || "no timestamp"}
          </span>
          {onOpenActions ? (
            <button type="button" className="ml-1 inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-[var(--radius-sm)] text-[16px] leading-none opacity-80 hover:opacity-100 focus-visible:opacity-100" onClick={onOpenActions} aria-label="Message actions" aria-haspopup="dialog">
              ⋯
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ viewer */

export interface ViewerItem {
  attachment: ChatAttachment;
  entry?: ArchiveEntry;
  messageId: string;
}

export function MediaViewer({
  items,
  index,
  onIndex,
  onClose,
  onGoToMessage,
}: {
  items: ViewerItem[];
  index: number;
  onIndex: (next: number) => void;
  onClose: () => void;
  onGoToMessage?: (messageId: string) => void;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const item = items[index];

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [index]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
      if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (event.key === "+" || event.key === "=") setScale((s) => Math.min(6, s + 0.5));
      if (event.key === "-") setScale((s) => Math.max(0.5, s - 0.5));
      if (event.key === "0") {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    },
    [index, items.length, onClose, onIndex],
  );

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [onKeyDown]);

  if (!item) return null;
  const entry = item.entry;
  const mime = entry?.mime ?? "";
  const renderable = entry ? BROWSER_RENDERABLE[mime] : undefined;

  return (
    <div className="overlay-in fixed inset-0 z-[60] flex flex-col bg-[rgba(11,20,26,0.96)]" role="dialog" aria-modal="true" aria-label="Media viewer">
      <header className="flex flex-none items-center gap-3 px-3 py-2.5 text-[var(--band-ink)] safe-top">
        <button type="button" className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]" onClick={onClose} aria-label="Close viewer">
          <IconClose />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold">{item.attachment.filename || entry?.name || "Attachment"}</div>
          <div className="truncate text-[12px] text-[var(--band-ink-2)]">
            {mime || "unknown type"} · {item.attachment.status}
            {entry?.uncompressedSize !== undefined ? ` · ${formatBytes(entry.uncompressedSize)}` : ""} · {index + 1} of {items.length}
          </div>
        </div>
        <div className="flex flex-none items-center gap-1">
          <button type="button" className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]" onClick={() => setScale((s) => Math.max(0.5, s - 0.5))} aria-label="Zoom out">
            <IconZoomOut />
          </button>
          <span className="min-w-[46px] text-center text-[12px] tabular-nums text-[var(--band-ink-2)]">{Math.round(scale * 100)}%</span>
          <button type="button" className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]" onClick={() => setScale((s) => Math.min(6, s + 0.5))} aria-label="Zoom in">
            <IconZoomIn />
          </button>
        </div>
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3"
        onPointerDown={(event) => {
          if (scale <= 1) return;
          drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y };
          (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        style={{ cursor: scale > 1 ? (drag.current ? "grabbing" : "grab") : "default" }}
      >
        <ViewerBody item={item} renderable={renderable} scale={scale} offset={offset} activeContent={Boolean(entry?.flags.includes("active-content"))} />

        {index > 0 ? (
          <button
            type="button"
            className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] transition-colors hover:bg-[rgba(255,255,255,0.22)]"
            onClick={() => onIndex(index - 1)}
            aria-label="Previous attachment"
          >
            <IconClose className="rotate-45" size={20} />
          </button>
        ) : null}
        {index < items.length - 1 ? (
          <button
            type="button"
            className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] transition-colors hover:bg-[rgba(255,255,255,0.22)]"
            onClick={() => onIndex(index + 1)}
            aria-label="Next attachment"
          >
            <IconArrowRight size={20} />
          </button>
        ) : null}
      </div>

      <footer className="flex flex-none flex-wrap items-center gap-2 border-t border-[rgba(255,255,255,0.12)] px-3 py-2.5 text-[var(--band-ink)] safe-bottom">
        {onGoToMessage ? (
          <button type="button" className="btn btn-sm bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.2)]" onClick={() => onGoToMessage(item.messageId)}>
            <IconArrowRight size={16} /> Go to message
          </button>
        ) : null}
        <ViewerDownload item={item} />
        <span className="ml-auto max-w-[52%] truncate text-[12px] text-[var(--band-ink-2)]" title={item.attachment.statusReason}>
          {item.attachment.statusReason}
        </span>
      </footer>
    </div>
  );
}

function ViewerDownload({ item }: { item: ViewerItem }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (item.entry) {
      registry.getObjectUrl(item.entry).then((result) => alive && setUrl(result));
    }
    return () => {
      alive = false;
    };
  }, [item.entry]);
  if (!url || !item.entry) return null;
  return (
    <a className="btn btn-sm bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.2)]" href={url} download={item.attachment.filename || item.entry.name}>
      <IconDownload size={16} /> Download original
    </a>
  );
}

function ViewerBody({
  item,
  renderable,
  scale,
  offset,
  activeContent,
}: {
  item: ViewerItem;
  renderable?: "image" | "video" | "audio" | "none";
  scale: number;
  offset: { x: number; y: number };
  activeContent: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (item.entry) {
      registry
        .getObjectUrl(item.entry)
        .then((result) => {
          if (!alive) return;
          if (result) setUrl(result);
          else setFailed(true);
        })
        .catch(() => alive && setFailed(true));
    }
    return () => {
      alive = false;
    };
  }, [item.entry]);

  const style = { transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transition: scale === 1 ? "transform 180ms ease" : undefined };

  if (failed) {
    return <div className="rounded-[var(--radius)] border border-[rgba(255,255,255,0.2)] px-5 py-4 text-[14px] text-[var(--band-ink)]">This file could not be extracted from the archive.</div>;
  }
  if (!url) {
    return (
      <div className="flex items-center gap-2.5 text-[14px] text-[var(--band-ink-2)]">
        <span className="spinner" style={{ borderColor: "rgba(255,255,255,0.25)", borderTopColor: "#fff" }} /> Reading file from archive
      </div>
    );
  }
  if (activeContent) {
    return (
      <div className="max-w-md rounded-[var(--radius)] border border-[rgba(255,255,255,0.2)] px-5 py-4 text-center text-[14px] leading-relaxed text-[var(--band-ink)]">
        This file can carry scripts (SVG/HTML). It is never rendered here. The original bytes are available through Download.
      </div>
    );
  }
  if (renderable === "image") {
    return <img src={url} alt={item.attachment.filename || "attachment"} style={style} className="max-h-full max-w-full rounded-[var(--radius-sm)] object-contain" />;
  }
  if (renderable === "video") {
    return <video src={url} controls autoPlay playsInline style={style} className="max-h-full max-w-full rounded-[var(--radius-sm)] bg-black" />;
  }
  if (renderable === "audio") {
    return (
      <div className="w-full max-w-md rounded-[var(--radius)] border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.06)] p-4">
        <audio src={url} controls autoPlay className="w-full" />
        <p className="mt-2 truncate text-[12px] text-[var(--band-ink-2)]">{item.attachment.filename || item.entry?.name}</p>
      </div>
    );
  }
  return (
    <div className="max-w-md rounded-[var(--radius)] border border-[rgba(255,255,255,0.2)] px-5 py-4 text-center text-[14px] leading-relaxed text-[var(--band-ink)]">
      No browser-native preview exists for {item.entry?.mime || item.attachment.category} content. Download the original file to open it with an app on
      this device.
    </div>
  );
}
