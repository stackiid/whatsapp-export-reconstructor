import { useEffect, useMemo, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import type { ArchiveEntry, ChatAttachment } from "@/core/types";
import { useLazyObjectUrl, MediaViewer, type ViewerItem } from "@/components/messages";
import { IconAlert, IconArrowLeft, IconDownload, IconMedia, IconInfo } from "@/components/icons";
import { Callout } from "@/components/ui";

type Tab = "all" | "image" | "video" | "audio" | "sticker" | "document" | "missing" | "unreferenced";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All matched" },
  { id: "image", label: "Images" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Audio" },
  { id: "sticker", label: "Stickers" },
  { id: "document", label: "Documents" },
  { id: "missing", label: "Missing" },
  { id: "unreferenced", label: "Unreferenced" },
];

export default function GalleryScreen() {
  const doc = useActiveDoc();
  const entriesById = useApp((s) => s.entriesById);
  const unmatchedMedia = useApp((s) => s.unmatchedMedia);
  const setScreen = useApp((s) => s.setScreen);
  const setFocusMessage = useApp((s) => s.setFocusMessage);
  const [tab, setTab] = useState<Tab>("all");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const items = useMemo<ViewerItem[]>(() => {
    if (!doc) return [];
    const list: ViewerItem[] = [];
    for (const message of doc.messages) {
      for (const attachment of message.attachments) {
        if (attachment.status === "missing") continue;
        list.push({ attachment, entry: attachment.entryId ? entriesById.get(attachment.entryId) : undefined, messageId: message.id });
      }
    }
    return list;
  }, [doc, entriesById]);

  const missing = useMemo(() => {
    if (!doc) return [] as { attachment: ChatAttachment; messageId: string }[];
    const list: { attachment: ChatAttachment; messageId: string }[] = [];
    for (const message of doc.messages) {
      for (const attachment of message.attachments) {
        if (attachment.status === "missing") list.push({ attachment, messageId: message.id });
      }
    }
    return list;
  }, [doc]);

  const counts = useMemo(() => {
    const byCategory = new Map<string, number>();
    for (const item of items) {
      const key = item.attachment.category;
      byCategory.set(key, (byCategory.get(key) ?? 0) + 1);
    }
    return {
      all: items.length,
      image: (byCategory.get("image") ?? 0),
      video: (byCategory.get("video") ?? 0),
      audio: (byCategory.get("audio") ?? 0),
      sticker: (byCategory.get("sticker") ?? 0),
      document: (byCategory.get("document") ?? 0) + (byCategory.get("other") ?? 0),
      missing: missing.length,
      unreferenced: unmatchedMedia.length,
    } as Record<Tab, number>;
  }, [items, missing, unmatchedMedia]);

  const visible = useMemo(() => {
    if (tab === "all") return items;
    if (tab === "missing" || tab === "unreferenced") return [];
    if (tab === "document") return items.filter((i) => i.attachment.category === "document" || i.attachment.category === "other");
    return items.filter((i) => i.attachment.category === tab);
  }, [tab, items]);

  useEffect(() => setViewerIndex(null), [tab]);

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconMedia size={26} />
        <h1 className="mt-3 text-[19px]">No media to show</h1>
        <p className="mt-2 text-[13.4px] text-[var(--text-3)]">Import an export containing media to browse it here.</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
          Go to import
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="z-20 flex-none border-b border-[var(--line)] bg-[var(--surface)] safe-top">
        <div className="mx-auto flex max-w-[1080px] items-center gap-2 px-3 py-2.5">
          <button type="button" className="icon-btn" onClick={() => setScreen("conversation")} aria-label="Back to conversation">
            <IconArrowLeft />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Media
            </h1>
            <p className="truncate text-[11.8px] text-[var(--text-3)]">
              {items.length.toLocaleString()} matched · {missing.length.toLocaleString()} referenced but missing · {unmatchedMedia.length.toLocaleString()} unreferenced
            </p>
          </div>
        </div>
        <div className="no-scrollbar mx-auto flex max-w-[1080px] gap-1.5 overflow-x-auto px-3 pb-2.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={cn("chip", tab === t.id && "chip-on")}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              <span className="tabular-nums opacity-70">{counts[t.id]}</span>
            </button>
          ))}
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-3 py-4">
          {tab === "missing" ? (
            missing.length === 0 ? (
              <Callout tone="ok" title="Nothing missing">
                Every attachment referenced by name in this export was found in the archive.
              </Callout>
            ) : (
              <div className="space-y-3">
                <Callout tone="warn" icon={<IconAlert size={18} />} title={`${missing.length.toLocaleString()} attachment reference(s) with no file`}>
                  These are records where the export says the media was omitted, or names a file that is not in the archive. Nothing is guessed to fill
                  the gap.
                </Callout>
                <ul className="space-y-1.5">
                  {missing.slice(0, 200).map(({ attachment, messageId }) => (
                    <li key={attachment.id}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 rounded-[var(--radius)] border border-dashed border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2 text-left transition-colors hover:border-[var(--warn)]"
                        onClick={() => {
                          setFocusMessage(messageId);
                          setScreen("conversation");
                        }}
                      >
                        <span className="flex-none text-[var(--warn)]">
                          <IconAlert size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.2px] font-semibold">{attachment.filename || `${attachment.category} omitted in export`}</span>
                          <span className="block truncate text-[11.8px] text-[var(--text-3)]">{attachment.statusReason}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          ) : tab === "unreferenced" ? (
            unmatchedMedia.length === 0 ? (
              <Callout tone="ok" title="No unreferenced media">
                Every media file in the archive was matched to a message.
              </Callout>
            ) : (
              <div className="space-y-3">
                <Callout tone="info" icon={<IconInfo size={18} />} title={`${unmatchedMedia.length.toLocaleString()} file(s) in the archive that no message names`}>
                  They are shown here rather than attached to a message, because attaching them would be a guess.
                </Callout>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {unmatchedMedia.slice(0, 120).map((entry) => (
                    <li key={entry.id}>
                      <UnreferencedTile entry={entry} />
                    </li>
                  ))}
                </ul>
              </div>
            )
          ) : visible.length === 0 ? (
            <Callout tone="info" title="Nothing in this category">
              This export contains no matched {tab} attachments. Only real files from the archive appear here.
            </Callout>
          ) : (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((item, i) => (
                <li key={item.attachment.id}>
                  <GalleryTile item={item} onOpen={() => setViewerIndex(i)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {viewerIndex !== null && tab !== "missing" && tab !== "unreferenced" ? (
        <MediaViewer
          items={visible}
          index={viewerIndex}
          onIndex={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          onGoToMessage={(messageId) => {
            setViewerIndex(null);
            setFocusMessage(messageId);
            setScreen("conversation");
          }}
        />
      ) : null}
    </div>
  );
}

function GalleryTile({ item, onOpen }: { item: ViewerItem; onOpen: () => void }) {
  const entry = item.entry;
  const mime = entry?.mime ?? "";
  const isImage = mime.startsWith("image/") && !entry?.flags.includes("active-content");
  const isVideo = mime.startsWith("video/");
  const { ref, url, failed } = useLazyObjectUrl(entry, true);

  return (
    <button
      type="button"
      ref={ref as never}
      onClick={onOpen}
      className="group relative block aspect-square w-full overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] transition-all hover:-translate-y-0.5 hover:border-[var(--brand)] hover:shadow-[var(--shadow-2)]"
      aria-label={`Open ${item.attachment.filename || "attachment"}`}
    >
      {url && isImage ? (
        <img src={url} alt={item.attachment.filename || "attachment"} className="h-full w-full object-cover" loading="lazy" decoding="async" />
      ) : url && isVideo ? (
        <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center text-[var(--text-3)]">
          {failed ? <IconAlert size={20} /> : <span className="text-[11.6px] font-semibold uppercase tracking-[0.06em]">{item.attachment.category}</span>}
          <span className="line-clamp-2 break-all text-[10.8px]">{item.attachment.filename || entry?.name}</span>
        </span>
      )}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-[rgba(8,16,14,0.62)] px-2 py-1 text-[10.6px] text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
        <span className="truncate">{item.attachment.filename || entry?.name}</span>
        {item.attachment.status !== "matched" ? <span className="flex-none uppercase">{item.attachment.status}</span> : null}
      </span>
      {item.attachment.status === "unsupported" ? (
        <span className="absolute right-1.5 top-1.5 rounded-full bg-[var(--info)] px-1.5 py-0.5 text-[9.6px] font-bold uppercase tracking-wide text-white">
          no preview
        </span>
      ) : null}
    </button>
  );
}

function UnreferencedTile({ entry }: { entry: ArchiveEntry }) {
  const { ref, url } = useLazyObjectUrl(entry, true);
  const isImage = entry.mime?.startsWith("image/") && !entry.flags.includes("active-content");
  return (
    <div ref={ref as never} className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
      <div className="aspect-square w-full bg-[var(--surface-2)]">
        {url && isImage ? (
          <img src={url} alt={entry.name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
        ) : (
          <div className="flex h-full items-center justify-center text-[11.4px] font-semibold uppercase tracking-[0.06em] text-[var(--text-3)]">
            {entry.category ?? "file"}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate text-[11.4px]" title={entry.path}>
          {entry.name}
        </span>
        {url ? (
          <a className="flex-none text-[var(--text-3)] hover:text-[var(--brand)]" href={url} download={entry.name} aria-label={`Download ${entry.name}`}>
            <IconDownload size={14} />
          </a>
        ) : null}
      </div>
      <div className="px-2 pb-1.5 text-[10.6px] text-[var(--text-3)]">
        {entry.uncompressedSize !== undefined ? formatBytes(entry.uncompressedSize) : "size unknown"} · {entry.mime ?? "type from extension"}
      </div>
    </div>
  );
}
