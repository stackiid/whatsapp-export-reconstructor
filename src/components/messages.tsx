import { reducedMotion } from "./motion";
import { useLayerBack } from "./navigation";
import { InlineVideo } from "./InlineVideo";
import { pauseOtherMedia, usePlayback } from "./playback";
import { VoiceNote, InlineAudio } from "./VoiceNote";
import { fragments } from "@/core/reader";
import { IconArrowLeft, IconBan, IconCheck } from "./icons";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { linkLabel } from "@/core/associate";
import { useApp } from "@/store";
import { registry } from "@/core/resources";
import { formatBytes } from "@/core/archive";
import { BROWSER_RENDERABLE } from "@/core/signatures";
import { findOriginalRanges } from "@/core/search";
import { LinkedText } from "./LinkedText";
import type { ArchiveEntry, ChatAttachment, ChatMessage } from "@/core/types";
import {
  IconSpinner,
  IconAudio,
  IconMore,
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

// Bright names on a dark bubble, deeper fills behind white avatar initials.
const DARK_NAMES = ["#54d8c6", "#ffbb78", "#9bbbff", "#ff94ae", "#73dd96", "#72ddf5", "#ffa078", "#b4db78"];
export function accentFor(
  participantId: string | undefined,
  participants: { id: string }[],
  darkTextSurface = false,
): string {
  if (!participantId) return "var(--text-3)";
  const index = participants.findIndex((p) => p.id === participantId);
  const palette = darkTextSurface ? DARK_NAMES : ACCENTS;
  return palette[Math.max(index, 0) % palette.length];
}

export function CategoryGlyph({ category, size = 18 }: { category: string; size?: number }) {
  if (category === "image") return <IconImage size={size} />;
  if (category === "video") return <IconVideo size={size} />;
  if (category === "audio") return <IconAudio size={size} />;
  if (category === "sticker") return <IconSticker size={size} />;
  if (category === "document") return <IconDoc size={size} />;
  return <IconDoc size={size} />;
}

type PreviewMode = "thumbnail" | "image" | "file";
function usePreview(entry: ArchiveEntry | undefined, enabled: boolean, mode: PreviewMode) {
  const [result, setResult] = useState<{ entry: ArchiveEntry; mode: PreviewMode; url: string | null } | null>(null);
  useEffect(() => {
    if (!enabled || !entry) {
      setResult(null);
      return;
    }
    const lease = registry.acquire(entry, mode);
    let live = true;
    void lease.ready.then((url) => {
      if (live) setResult({ entry, mode, url });
    });
    return () => {
      live = false;
      lease.release();
    };
  }, [entry, enabled, mode]);
  const current = enabled && result?.entry === entry && result?.mode === mode ? result : null;
  return { url: current?.url ?? null, failed: current?.url === null };
}

export function useLazyObjectUrl(entry: ArchiveEntry | undefined, enabled = true, mode: PreviewMode = "thumbnail") {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) {
      setVisible(false);
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (events) => {
        setVisible(events[events.length - 1].isIntersecting);
      },
      { root: node.closest("[data-reader]"), rootMargin: "180px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, enabled]);
  const preview = usePreview(entry, enabled && visible, mode);
  return { ref, visible, ...preview };
}

/** Extract on click, including when preview decoding failed. */
export function DownloadOriginal({
  entry,
  dark = false,
  compact = false,
}: {
  entry: ArchiveEntry;
  dark?: boolean;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    setBusy(true);
    setFailed(false);
    try {
      const blob = await registry.getBlob(entry);
      if (!blob) {
        setFailed(true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = entry.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => void download()}
        title={compact ? "Download original" : undefined}
        aria-label={compact ? `Download original ${entry.path}` : undefined}
        className={cn(
          compact ? "icon-btn" : "btn btn-sm",
          dark ? "bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)]" : "btn-outline",
        )}
      >
        {busy ? (
          <span className="spinner">
            <IconSpinner size={16} />
          </span>
        ) : (
          <IconDownload size={16} />
        )}{" "}
        {compact ? null : busy ? "Preparing file" : "Download original"}
      </button>
      {failed ? (
        <span role="alert" className="text-[12px]">
          The original file could not be read.
        </span>
      ) : null}
    </>
  );
}

function usePreviewFailure(a: ChatAttachment, failed: boolean) {
  const docId = useApp((s) => s.activeConversationId);
  const link = useApp((s) => s.linkAttachment);
  useEffect(() => {
    if (failed && a.status === "matched" && a.entryId && docId) void link(docId, a.id, { failed: a.entryId });
  }, [failed, a, docId, link]);
}

function previewKind(entry?: ArchiveEntry, attachment?: ChatAttachment) {
  if (!entry || !attachment || entry.flags.includes("active-content") || attachment.status === "unsupported") return;
  const kind = BROWSER_RENDERABLE[entry.mime ?? ""];
  if (kind === "image" && attachment.category === "sticker") return "sticker";
  return kind === "none" ? undefined : kind;
}

export function MediaBlock({
  attachment,
  entry,
  onOpenViewer,
  onRatio,
}: {
  attachment: ChatAttachment;
  entry?: ArchiveEntry;
  onOpenViewer?: () => void;
  onRatio?: (ratio: number) => void;
}) {
  const kind = previewKind(entry, attachment);
  const image = kind === "image" || kind === "sticker";
  const { ref, url, failed, visible } = useLazyObjectUrl(entry, !!kind, image ? "image" : "file");
  const [bad, setBad] = useState(false);
  const [ratio, remember] = useState(4 / 3);
  const size = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    remember(value);
    onRatio?.(value);
  };
  // An automatic inline decode is local to this browser. Scrolling past a file
  // must never change its matching status or the exported import summary.
  const review = useApp((s) => s.reviewAttachment);
  if (!entry)
    return (
      <div className="mt-1 flex items-start gap-2 rounded-[var(--radius-sm)] border border-dashed border-[var(--chat-meta)] p-2 text-[12px] text-[var(--chat-meta)]">
        <IconFileWarning size={16} />
        <div className="min-w-0 break-words">
          <strong dir="auto">
            {attachment.filename || (attachment.category === "other" ? "Media" : attachment.category)}
          </strong>
          <StatusLine attachment={attachment} />
          <button
            type="button"
            className="min-h-10 text-[14px] font-semibold text-[var(--brand)]"
            onClick={() => review(attachment.id)}
          >
            {attachment.status === "ambiguous" ? "Compare files" : "Link a file"}
          </button>
        </div>
      </div>
    );

  const download = <DownloadOriginal entry={entry} compact />;
  const loading = (
    <div className="media-stage media-wait" aria-label={"Loading " + entry.name} role="status">
      {visible && (
        <span className="spinner">
          <IconSpinner size={16} />
        </span>
      )}
    </div>
  );
  const unavailable = !kind || failed || bad;
  return (
    <div
      ref={ref}
      className="chat-attachment"
      data-kind={unavailable ? "file" : kind}
      style={{ "--frame-aspect": Math.max(0.34, Math.min(3.2, ratio)) } as React.CSSProperties}
    >
      {linkLabel(attachment) && (
        <p className="media-origin" dir="auto">
          {linkLabel(attachment)} · {entry.name}
        </p>
      )}
      {unavailable ? (
        <div className="file-fallback rounded-[var(--radius-sm)] bg-[var(--surface-2)] p-2.5 text-[12px] text-[var(--text)]">
          <div className="flex items-center gap-2">
            <CategoryGlyph category={attachment.category} size={20} />
            <div className="min-w-0">
              <div className="break-all font-semibold">{entry.name}</div>
              {entry.mime ?? attachment.category} · {formatBytes(entry.uncompressedSize ?? 0)}
            </div>
          </div>
          {attachment.status === "unsupported" ? (
            <StatusLine attachment={attachment} />
          ) : (
            (bad || failed) && (
              <p className="mt-1">This browser could not decode the file. Download the original instead.</p>
            )
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {onOpenViewer && (
              <button className="btn btn-sm btn-outline" type="button" onClick={onOpenViewer}>
                File details
              </button>
            )}
            <DownloadOriginal entry={entry} />
          </div>
        </div>
      ) : kind === "audio" ? (
        <InlineAudio
          key={url || "idle"}
          url={url}
          entry={entry}
          onFailure={() => setBad(true)}
          onOpen={onOpenViewer}
          download={download}
        />
      ) : !url ? (
        loading
      ) : kind === "video" ? (
        <InlineVideo
          key={url}
          name={entry.name}
          url={url}
          onOpen={onOpenViewer}
          download={download}
          onRatio={size}
          onFailure={() => setBad(true)}
        />
      ) : (
        <div className="media-stage photo-stage">
          <button
            type="button"
            className="photo-open"
            onClick={onOpenViewer}
            aria-label={`Open ${entry.name} in viewer`}
          >
            <img
              src={url}
              alt={`Attachment ${entry.name}`}
              decoding="async"
              onLoad={({ currentTarget: img }) => size(img.naturalWidth / img.naturalHeight)}
              onError={() => setBad(true)}
            />
          </button>
          {kind !== "sticker" && <div className="media-corners photo-download">{download}</div>}
        </div>
      )}
    </div>
  );
}

function StatusLine({ attachment }: { attachment: ChatAttachment }) {
  const tone =
    attachment.status === "ambiguous"
      ? "text-[var(--warn)]"
      : attachment.status === "unsupported"
        ? "text-[var(--info)]"
        : "text-[var(--chat-meta)]";
  return (
    <div className={cn("mt-1 flex items-start gap-1.5 text-[12px] leading-snug", tone)}>
      <span className="mt-[2px] flex-none">
        {attachment.status === "unsupported" ? <IconInfo size={12} /> : <IconAlert size={12} />}
      </span>
      <span>
        <span className="font-semibold uppercase tracking-[0.04em]">{attachment.status}</span> —{" "}
        {attachment.statusReason}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ bubble */

export function MessageRow({
  message,
  isMine,
  showSender,
  localLabel,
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
  groupStart = true,
  groupEnd = true,
  original = false,
  onHold,
}: {
  message: ChatMessage;
  isMine: boolean;
  showSender: boolean;
  localLabel?: string;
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
  groupStart?: boolean;
  groupEnd?: boolean;
  original?: boolean;
  onHold?: () => void;
}) {
  const bodyRanges = useMemo(
    () =>
      highlightTerms && highlightTerms.length > 0 && message.body
        ? highlightTerms.flatMap((t) => findOriginalRanges(message.body, t))
        : [],
    [highlightTerms, message.body],
  );
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const cancel = useCallback(() => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const gestures = {
    onPointerDown: (event: ReactPointerEvent) => {
      cancel();
      if (
        !onHold ||
        !event.isPrimary ||
        event.button !== 0 ||
        (event.target as Element).closest("button,a,video,audio,input")
      )
        return;
      press.current = {
        x: event.clientX,
        y: event.clientY,
        timer: window.setTimeout(() => {
          cancel();
          window.getSelection()?.removeAllRanges();
          onHold();
        }, 480),
      };
    },
    onPointerMove: (event: ReactPointerEvent) => {
      const point = press.current;
      if (point && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
  };
  const formatted = useMemo(
    () =>
      original || message.marker === "deleted" || bodyRanges.length
        ? null
        : fragments(message.body).map(({ kind: Tag, text }, i) => {
            const content = <LinkedText key={i} text={text} />;
            return Tag && Tag !== "url" ? <Tag key={i}>{content}</Tag> : content;
          }),
    [original, message.body, message.marker, bodyRanges],
  );
  const single = message.attachments.length === 1 ? message.attachments[0] : undefined;
  const singleEntry = single?.entryId ? entriesById.get(single.entryId) : undefined;
  const media = previewKind(singleEntry, single);
  const [shape, setShape] = useState<{ id: string; ratio: number }>();
  const ratio = shape && shape.id === singleEntry?.id ? shape.ratio : 4 / 3;
  const framed = media === "image" || media === "video";
  const sticker = media === "sticker" && !message.body;
  const overlay =
    !message.body &&
    !message.isSystemEvent &&
    !marks?.pin &&
    !marks?.favorite &&
    !marks?.bookmark &&
    !!message.timestampIso;
  if (message.isSystemEvent && !message.senderName) {
    return (
      <div id={`msg-${message.id}`} className="my-1.5 flex justify-center px-2">
        <div {...gestures} className={cn("system-chip", flash && "flash-target")}>
          {selectMode ? (
            <button type="button" className="mr-2 min-h-11" onClick={onToggleSelect} aria-pressed={!!selected}>
              {selected ? "Deselect" : "Select"}
            </button>
          ) : null}
          <span className="whitespace-pre-wrap break-words" dir="auto">
            <LinkedText text={message.body || "System event"} ranges={bodyRanges} />
          </span>
          {onOpenActions ? (
            <button
              type="button"
              className="ml-2 min-h-[28px] min-w-[28px]"
              aria-label="System event details"
              aria-haspopup="dialog"
              onClick={onOpenActions}
            >
              ···
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      id={`msg-${message.id}`}
      data-start={groupStart}
      data-end={groupEnd}
      data-selected={!!selected && !!selectMode}
      className={cn("message-row flex items-end gap-2 px-2", isMine ? "justify-end" : "justify-start")}
    >
      {selectMode ? (
        <button
          type="button"
          onClick={onToggleSelect}
          aria-pressed={Boolean(selected)}
          aria-label={selected ? "Deselect message" : "Select message"}
          className={cn(
            "mb-1 flex h-6 w-6 flex-none items-center justify-center rounded-[var(--radius-sm)] border transition-colors",
            selected
              ? "border-[var(--action)] bg-[var(--action)] text-[var(--on-action)]"
              : "border-[var(--line-strong)] bg-[var(--surface)]",
          )}
        >
          {selected ? <IconCheck size={16} /> : null}
        </button>
      ) : null}
      <div
        {...gestures}
        data-media={media}
        data-overlay={(overlay && (framed || media === "audio")) || undefined}
        data-portrait={(framed && ratio < 1) || undefined}
        style={
          framed
            ? ({
                "--media-width":
                  Math.round(Math.min(330, Math.max(media === "video" ? 186 : 152, ratio * 432))) + "px",
              } as React.CSSProperties)
            : undefined
        }
        className={cn(
          "bubble",
          framed && "media-bubble",
          sticker && "sticker",
          isMine ? "bubble-out" : "bubble-in",
          flash && "flash-target",
        )}
      >
        {showSender && message.senderName ? (
          <div
            className="sender-name mb-[2px] truncate text-[12px] font-semibold"
            style={{ color: isMine ? undefined : accent }}
          >
            <bdi>{message.senderName}</bdi>
            {localLabel ? (
              <span>
                {" "}
                · <bdi>{localLabel}</bdi> (local)
              </span>
            ) : null}
          </div>
        ) : null}
        {message.attachments.map((attachment) => (
          <MediaBlock
            key={attachment.id + ":" + attachment.entryId}
            onRatio={framed && singleEntry ? (value) => setShape({ id: singleEntry.id, ratio: value }) : undefined}
            attachment={attachment}
            entry={attachment.entryId ? entriesById.get(attachment.entryId) : undefined}
            onOpenViewer={onOpenViewer && attachment.entryId ? () => onOpenViewer(attachment.id) : undefined}
          />
        ))}
        <div className="bubble-body">
          {message.body ? (
            <span dir="auto" className={message.marker === "deleted" ? "deletion" : undefined}>
              {message.marker === "deleted" ? <IconBan size={12} /> : null}
              {formatted ?? <LinkedText text={message.body} ranges={bodyRanges} />}
            </span>
          ) : null}
          <span className="bubble-meta">
            {message.isSystemEvent ? (
              <span className="mr-auto italic opacity-80">{message.body ? "event" : ""}</span>
            ) : null}
            {message.diagnostics.length > 0 ? (
              <span
                className="mr-auto inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--warn)]"
                title={message.diagnostics.join("\n")}
              >
                <IconInfo size={12} /> {message.diagnostics.length}
              </span>
            ) : null}
            {marks?.pin ? (
              <span
                className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]"
                aria-label="Pinned message"
              >
                Pinned
              </span>
            ) : null}
            {marks?.favorite ? (
              <span
                className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]"
                aria-label="Favorite message"
              >
                Favorite
              </span>
            ) : null}
            {marks?.bookmark ? (
              <span
                className="mr-1 text-[12px] font-semibold uppercase tracking-[0.04em]"
                aria-label="Bookmarked message"
              >
                Saved
              </span>
            ) : null}
            {message.type !== "text" && message.type !== "system" && message.attachments.length === 0 ? (
              <span
                className="mr-1 text-[12px] uppercase tracking-[0.04em] opacity-80"
                title="Message type as detected from the export"
              >
                {message.type}
              </span>
            ) : null}
            <span className="tabular-nums" title={message.rawTimestamp}>
              {message.timestampIso ? message.timestampIso.slice(11, 16) : message.rawTimestamp || "no timestamp"}
            </span>
            {onOpenActions ? (
              <button
                type="button"
                className="ml-1 inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded-[var(--radius-sm)] text-[16px] leading-none opacity-80 hover:opacity-100 focus-visible:opacity-100"
                onClick={onOpenActions}
                aria-label="Message actions"
                aria-haspopup="dialog"
              >
                <IconMore size={12} />
              </button>
            ) : null}
          </span>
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
  const frame = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const dismiss = useCallback(() => {
    const node = frame.current;
    if (closing.current) return;
    if (!node || reducedMotion()) return onClose();
    closing.current = true;
    node.querySelectorAll("audio,video").forEach((el) => (el as HTMLMediaElement).pause());
    const exit = node.animate(
      [
        { opacity: 1, transform: "scale(1)" },
        { opacity: 0, transform: "scale(.95)" },
      ],
      { duration: 165, easing: "ease-in", fill: "forwards" },
    );
    exit.onfinish = () => {
      if (node.isConnected) onClose();
    };
  }, [onClose]);
  useLayerBack(true, dismiss);
  useEffect(() => {
    const trigger = document.activeElement;
    const node = frame.current;
    if (!node) return;
    node.querySelector("button")?.focus({ preventScroll: true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = [...node.querySelectorAll<HTMLElement>("button:not(:disabled),audio,video")];
      const first = controls[0],
        last = controls[controls.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    node.addEventListener("keydown", trap);
    return () => {
      node.removeEventListener("keydown", trap);
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const distance = () => {
    const [a, b] = [...touches.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const gesture = useRef({ x: 0, y: 0, distance: 0, scale: 1, pan: { x: 0, y: 0 }, pinch: false });
  const endTouch = (event: ReactPointerEvent) => {
    if (!touches.current.delete(event.pointerId)) return;
    const start = gesture.current;
    if (start.pinch || start.scale !== 1 || touches.current.size) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.5) return;
    const step = dx < 0 ? 1 : -1;
    for (let i = index + step; i >= 0 && i < items.length; i += step) {
      const target = items[i];
      if (
        target.entry &&
        !target.entry.flags.includes("active-content") &&
        target.attachment.status !== "unsupported" &&
        BROWSER_RENDERABLE[target.entry.mime ?? ""] === "image"
      ) {
        onIndex(i);
        break;
      }
    }
  };
  const item = items[index];

  useEffect(() => {
    touches.current.clear();
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [index]);

  useEffect(() => {
    if (scale === 1) setOffset({ x: 0, y: 0 });
  }, [scale]);
  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
      if ((event.target as Element)?.closest?.("audio,video,input")) return;
      if (event.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
      if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (event.key === "+" || event.key === "=") setScale((s) => Math.min(6, s + 0.5));
      if (event.key === "-") setScale((s) => Math.max(1, s - 0.5));
      if (event.key === "0") {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      }
    },
    [index, items.length, dismiss, onIndex],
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
  const photo =
    renderable === "image" && !entry?.flags.includes("active-content") && item.attachment.status !== "unsupported";

  return (
    <div
      className="viewer-in fixed inset-0 z-[60] flex flex-col bg-[rgba(11,20,26,0.96)]"
      role="dialog"
      aria-modal="true"
      ref={frame}
      aria-label="Media viewer"
    >
      <header className="flex flex-none items-center gap-3 px-3 py-2.5 text-[var(--band-ink)] safe-top">
        <button
          type="button"
          className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]"
          onClick={dismiss}
          aria-label="Close viewer"
        >
          <IconClose />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold">
            {entry?.name || item.attachment.filename || "Attachment"}
          </div>
          <div className="truncate text-[12px] text-[var(--band-ink-2)]">
            {linkLabel(item.attachment)} {mime || "unknown type"} · {item.attachment.status}
            {entry?.uncompressedSize !== undefined ? ` · ${formatBytes(entry.uncompressedSize)}` : ""} · {index + 1}{" "}
            of {items.length}
          </div>
        </div>
        {photo ? (
          <div className="flex flex-none items-center gap-1">
            <button
              type="button"
              className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]"
              onClick={() => setScale((s) => Math.max(1, s - 0.5))}
              aria-label="Zoom out"
            >
              <IconZoomOut />
            </button>
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => setScale(1)}
              className="min-h-11 min-w-[46px] text-center text-[12px] tabular-nums text-[var(--band-ink-2)]"
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              className="icon-btn text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.1)]"
              onClick={() => setScale((s) => Math.min(6, s + 0.5))}
              aria-label="Zoom in"
            >
              <IconZoomIn />
            </button>
          </div>
        ) : null}
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3"
        data-photo={photo || undefined}
        onPointerDown={(event) => {
          if (!photo || (event.target as Element).closest("button") || touches.current.size >= 2) return;
          const x = event.clientX,
            y = event.clientY;
          touches.current.set(event.pointerId, { x, y });
          gesture.current = { x, y, scale, pan: offset, distance: distance(), pinch: touches.current.size === 2 };
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* The pointer already ended. */
          }
        }}
        onPointerMove={(event) => {
          if (!touches.current.has(event.pointerId)) return;
          touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          const start = gesture.current;
          if (start.pinch) {
            if (touches.current.size === 2 && start.distance > 0)
              setScale(Math.min(6, Math.max(1, (start.scale * distance()) / start.distance)));
          } else if (scale > 1) {
            const img = event.currentTarget.querySelector("img");
            if (!img) return;
            const bound = (value: number, length: number) =>
              Math.sign(value) * Math.min(Math.abs(value), (length * (scale - 1)) / 2);
            setOffset({
              x: bound(start.pan.x + event.clientX - start.x, img.clientWidth),
              y: bound(start.pan.y + event.clientY - start.y, img.clientHeight),
            });
          }
        }}
        onPointerUp={endTouch}
        onPointerCancel={() => touches.current.clear()}
        onLostPointerCapture={(e) => {
          touches.current.delete(e.pointerId);
        }}
        style={{
          touchAction: photo ? "none" : "auto",
          cursor: photo && scale > 1 ? "grab" : "default",
          overflow: photo ? "hidden" : "auto",
        }}
      >
        <ViewerBody
          key={item.entry?.id ?? item.attachment.id}
          item={item}
          renderable={renderable}
          scale={scale}
          offset={offset}
          activeContent={Boolean(entry?.flags.includes("active-content"))}
        />

        {index > 0 ? (
          <button
            type="button"
            className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] transition-colors hover:bg-[rgba(255,255,255,0.22)]"
            onClick={() => onIndex(index - 1)}
            aria-label="Previous attachment"
          >
            <IconArrowLeft size={20} />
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
          <button
            type="button"
            className="btn btn-sm bg-[rgba(255,255,255,0.12)] text-[var(--band-ink)] hover:bg-[rgba(255,255,255,0.2)]"
            onClick={() => onGoToMessage(item.messageId)}
          >
            <IconArrowRight size={16} /> Go to message
          </button>
        ) : null}
        {entry ? <DownloadOriginal entry={entry} dark /> : null}
        <span
          className="ml-auto max-w-[52%] truncate text-[12px] text-[var(--band-ink-2)]"
          title={item.attachment.statusReason}
        >
          {item.attachment.statusReason}
        </span>
      </footer>
    </div>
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
  const canPreview =
    !activeContent && item.attachment.status !== "unsupported" && !!renderable && renderable !== "none";
  const { url, failed } = usePreview(item.entry, canPreview, renderable === "image" ? "image" : "file");
  const [codecError, setCodecError] = useState(false);
  const { bind } = usePlayback<HTMLMediaElement>(url);
  useEffect(() => pauseOtherMedia(), [item.entry]);
  usePreviewFailure(item.attachment, failed || codecError);
  if (!canPreview || codecError || failed)
    return (
      <div role="status" className="max-w-md px-6 text-center text-[14px] text-[var(--band-ink)]">
        {activeContent ? "Active content is never displayed." : "Preview unavailable on this device."} Download the
        original file below.
      </div>
    );

  const style = {
    transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
    transition: scale === 1 ? "transform 180ms ease" : undefined,
  };

  if (!url) {
    return (
      <div className="flex items-center gap-2.5 text-[14px] text-[var(--band-ink-2)]">
        <span className="spinner">
          <IconSpinner size={16} />
        </span>{" "}
        Reading file from archive
      </div>
    );
  }
  if (renderable === "image") {
    return (
      <img
        src={url}
        draggable={false}
        alt={item.entry?.name || item.attachment.filename || "attachment"}
        style={style}
        className="max-h-full max-w-full rounded-[var(--radius-sm)] object-contain"
      />
    );
  }
  if (renderable === "video") {
    return (
      <video
        ref={bind}
        onError={(e) => {
          if (e.currentTarget.hasAttribute("src")) setCodecError(true);
        }}
        src={url}
        controls
        autoPlay
        playsInline
        style={style}
        className="max-h-full max-w-full rounded-[var(--radius-sm)] bg-black"
      />
    );
  }
  if (renderable === "audio") {
    return (
      <div className="w-full max-w-md rounded-[var(--radius)] border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.06)] p-4">
        {item.entry ? (
          <VoiceNote entry={item.entry} url={url} bind={bind} onFailure={() => setCodecError(true)} />
        ) : null}
        <p className="mt-2 truncate text-[12px] text-[var(--band-ink-2)]">
          {item.attachment.filename || item.entry?.name}
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-md rounded-[var(--radius)] border border-[rgba(255,255,255,0.2)] px-5 py-4 text-center text-[14px] leading-relaxed text-[var(--band-ink)]">
      No browser-native preview exists for {item.entry?.mime || item.attachment.category} content. Download the
      original file to open it with an app on this device.
    </div>
  );
}
