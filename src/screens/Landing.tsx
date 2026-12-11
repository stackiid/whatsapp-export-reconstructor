import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useApp } from "@/store";
import { STAGE_LABELS, STAGE_ORDER } from "@/core/pipeline";
import { formatBytes } from "@/core/archive";
import {
  IconAlert,
  IconArchive,
  IconAudio,
  IconChat,
  IconChats,
  IconDoc,
  IconImage,
  IconLayers,
  IconLock,
  IconMoon,
  IconShield,
  IconSticker,
  IconSun,
  IconTrash,
  IconUpload,
  IconUsers,
  IconVideo,
} from "@/components/icons";
import { Reveal } from "@/components/ui";

const RECONSTRUCTS = [
  { icon: IconChat, label: "Text & multiline", note: "Line breaks kept exactly as exported" },
  { icon: IconImage, label: "Images & GIFs", note: "Aspect ratio preserved, viewer with zoom" },
  { icon: IconVideo, label: "Video", note: "Native controls, original file untouched" },
  { icon: IconAudio, label: "Voice notes & audio", note: "Opus/OGG where the browser supports it" },
  { icon: IconSticker, label: "Stickers", note: "WEBP rendered on a transparent background" },
  { icon: IconDoc, label: "Documents", note: "PDF, Office, vCard with download access" },
  { icon: IconUsers, label: "Group events", note: "Kept separate from ordinary messages" },
  { icon: IconAlert, label: "Missing media", note: "Reported honestly instead of guessed" },
];

const NEVER = [
  "No upload endpoint exists — the archive never leaves this tab",
  "No account, no sign-up, no email, no session cookie",
  "No backend, AI/LLM or remote processing integration",
  "No analytics or telemetry client is included",
];

export default function Landing() {
  const importFiles = useApp((s) => s.importFiles);
  const hasArchives = useApp((s) => s.archives.some((a) => a.status === "imported"));
  const setScreen = useApp((s) => s.setScreen);
  const setTheme = useApp((s) => s.setTheme);
  const theme = useApp((s) => s.theme);
  const conversations = useApp((s) => s.conversations);
  const storageMode = useApp((s) => s.storageMode);
  const persistedArchiveId = useApp((s) => s.persistedArchiveId);
  const restoreStored = useApp((s) => s.restoreStored);
  const deleteStoredArchive = useApp((s) => s.deleteStoredArchive);
  const importing = useApp((s) => s.importing);
  const limits = useApp((s) => s.limits);
  const setToast = useApp((s) => s.setToast);

  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<"android" | "ios">("android");
  const [hoverStage, setHoverStage] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const depth = useRef(0);

  const pick = useCallback(() => inputRef.current?.click(), []);

  const onFiles = useCallback(
    (files: FileList | null) => {
      const list = files ? Array.from(files) : [];
      if (list.length === 0) return;
      for (const file of list) {
        if (!/\.zip$/i.test(file.name) && file.size > 0) {
          const isZipName = file.type === "application/zip" || file.type === "application/x-zip-compressed";
          if (!isZipName) {
            setToast({ text: `${file.name} is not a .zip archive. Importing anyway so the checks can explain what it is.`, tone: "warn" });
          }
        }
      }
      void importFiles(list, { append: hasArchives });
    },
    [importFiles, hasArchives, setToast],
  );

  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types?.includes("Files")) return;
      depth.current += 1;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types?.includes("Files")) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onDragLeave = () => {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files?.length) return;
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      onFiles(event.dataTransfer.files);
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [onFiles]);

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="file"
        aria-label="Choose WhatsApp export ZIP files"
        multiple
        accept=".zip,application/zip,application/x-zip-compressed"
        className="sr-only"
        onChange={(event) => onFiles(event.target.files)}
        data-testid="file-input"
      />

      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[rgba(6,12,10,0.45)] p-6">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--brand-bright)] bg-[var(--surface)] px-10 py-8 text-center shadow-[var(--shadow-3)]">
            <IconUpload size={30} />
            <p className="font-semibold" style={{ fontFamily: "var(--font-display)" }}>
              Drop the WhatsApp export to reconstruct it
            </p>
            <p className="hint">The file stays on this device</p>
          </div>
        </div>
      ) : null}

      {/* ---------------------------------------------------------- header */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_86%,transparent)] backdrop-blur-[6px] safe-top">
        <div className="mx-auto flex max-w-[1180px] items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <Wordmark />
            <div className="leading-none">
              <div className="text-[14.5px] font-extrabold tracking-[-0.02em]" style={{ fontFamily: "var(--font-display)" }}>
                WhatsApp Export Reconstructor
              </div>
              <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-3)]">Local-first chat archive reader</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="chip chip-static hidden sm:inline-flex" title="Chat content is processed locally in this browser tab">
              <IconLock size={13} /> Local only
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
            >
              {theme === "light" ? <IconMoon /> : <IconSun />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] px-4 pb-24">
        {/* ---------------------------------------------------------- hero */}
        <section className="grid gap-8 pt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:pt-12">
          <div>
            <Reveal>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-[var(--brand)]">
                <span>Frontend only</span>
                <span className="text-[var(--line-strong)]">/</span>
                <span className="text-[var(--text-3)]">No backend</span>
                <span className="text-[var(--line-strong)]">/</span>
                <span className="text-[var(--text-3)]">No AI</span>
              </p>
              <h1 className="mt-3 text-[clamp(2.3rem,8.4vw,4.05rem)]">
                Your exported chats,
                <br />
                <span className="relative inline-block">
                  readable again
                  <span className="absolute inset-x-0 bottom-[0.1em] -z-10 h-[0.28em] bg-[var(--brand-soft)]" />
                </span>
                .
              </h1>
              <p className="mt-4 max-w-[54ch] text-[15.5px] leading-relaxed text-[var(--text-2)]">
                WhatsApp exports a conversation as a ZIP: one text file, and a folder of loose media. This tool rebuilds that export into a
                navigable chat — messages, multiline bodies, group events and matched attachments in the right places — without sending a single
                byte anywhere.
              </p>
            </Reveal>

            <Reveal delay={80}>
              {/* The single primary action lives inside the import dock. */}
              <div
                className={cn(
                  "mt-7 rounded-[var(--radius-lg)] border-2 border-dashed p-5 transition-colors sm:p-6",
                  dragging ? "border-[var(--brand-bright)] bg-[var(--brand-soft)]" : "border-[var(--line-strong)] bg-[var(--surface)]",
                )}
              >
                <button type="button" className="btn btn-primary btn-lg btn-block" onClick={pick} disabled={importing}>
                  <IconUpload size={19} />
                  Import WhatsApp Chat
                </button>
                <div className="mt-3 flex flex-col items-center gap-1 text-center">
                  <p className="text-[13px] text-[var(--text-3)]">or drop a <span className="font-semibold text-[var(--text-2)]">.zip</span> anywhere on this page</p>
                  <p className="text-[12px] text-[var(--text-3)]">
                    Accepts exports with or without media, nested archives included · limit {formatBytes(limits.maxArchiveBytes)}
                  </p>
                </div>

                {conversations.length > 0 ? (
                  <button type="button" className="btn btn-outline btn-block mt-4" onClick={() => setScreen(conversations.length > 1 ? "library" : "conversation")}>
                    <IconChats size={17} /> Continue with {conversations.length} reconstructed conversation{conversations.length > 1 ? "s" : ""}
                  </button>
                ) : null}
                {storageMode === "indexeddb" && persistedArchiveId && conversations.length === 0 ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-block mt-3"
                    onClick={async () => {
                      const ok = await restoreStored();
                      if (!ok) setToast({ text: "No stored archive was found in this browser.", tone: "warn" });
                    }}
                  >
                    <IconArchive size={16} /> Restore last import stored in this browser
                  </button>
                ) : null}
                {storageMode === "indexeddb" && persistedArchiveId && conversations.length === 0 ? (
                  <button type="button" className="btn btn-ghost btn-block mt-1" onClick={() => void deleteStoredArchive()}>
                    <IconTrash size={15} /> Delete stored archive from this browser
                  </button>
                ) : null}
              </div>
            </Reveal>

            <Reveal delay={140}>
              <ul className="mt-6 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {NEVER.map((item) => (
                  <li key={item} className="flex gap-2.5 text-[13px] leading-snug text-[var(--text-2)]">
                    <span className="mt-[3px] flex-none text-[var(--brand)]">
                      <IconShield size={15} />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>

          {/* ------------------------------------------------ pipeline panel */}
          <Reveal delay={60}>
            <aside className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
                <h2 className="text-[15px]" style={{ fontFamily: "var(--font-display)" }}>
                  What happens on this device
                </h2>
                <span className="tag tag-brand">
                  <IconLayers size={12} /> 8 stages
                </span>
              </div>
              <ol className="relative px-4 py-3">
                <span className="absolute bottom-6 left-[27px] top-6 w-px bg-[var(--line)]" aria-hidden="true" />
                {STAGE_ORDER.map((id, index) => (
                  <li
                    key={id}
                    onMouseEnter={() => setHoverStage(index)}
                    onMouseLeave={() => setHoverStage(null)}
                    className={cn(
                      "relative flex items-center gap-3 rounded-[var(--radius-sm)] px-1.5 py-[7px] transition-colors",
                      hoverStage === index && "bg-[var(--surface-2)]",
                    )}
                  >
                    <span
                      className={cn(
                        "relative z-10 flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[11px] font-bold tabular-nums transition-colors",
                        hoverStage === index
                          ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--on-brand)]"
                          : "border-[var(--line-strong)] bg-[var(--surface)] text-[var(--text-3)]",
                      )}
                    >
                      {index + 1}
                    </span>
                    <span className="text-[13.6px] font-semibold">{STAGE_LABELS[id]}</span>
                    <span className="ml-auto text-[11.5px] text-[var(--text-3)]">{STAGE_HINTS[id]}</span>
                  </li>
                ))}
              </ol>
              <p className="border-t border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-[12.4px] leading-snug text-[var(--text-3)]">
                Progress is measured, never animated for effect: a stage shows a percentage only when real work can be counted, otherwise it stays
                indeterminate.
              </p>
            </aside>
          </Reveal>
        </section>

        {/* -------------------------------------------------- reconstructs */}
        <section className="mt-16">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-[clamp(1.5rem,4.6vw,2.1rem)]">What gets reconstructed</h2>
              <p className="max-w-[42ch] text-[13.4px] text-[var(--text-3)]">
                Only what the export actually contains. Nothing is invented to fill a gap.
              </p>
            </div>
          </Reveal>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {RECONSTRUCTS.map((item, i) => (
              <Reveal key={item.label} delay={i * 35}>
                <div className="group h-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-3.5 transition-all hover:-translate-y-0.5 hover:border-[var(--brand)] hover:shadow-[var(--shadow-2)]">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--brand-soft)] text-[var(--brand-ink)] transition-colors group-hover:bg-[var(--brand)] group-hover:text-[var(--on-brand)]">
                    <item.icon size={17} />
                  </span>
                  <div className="mt-2.5 text-[13.8px] font-semibold">{item.label}</div>
                  <p className="mt-0.5 text-[12.2px] leading-snug text-[var(--text-3)]">{item.note}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* --------------------------------------------------- how to export */}
        <section className="mt-16 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Reveal>
            <div className="card h-full p-5">
              <h2 className="text-[clamp(1.35rem,4vw,1.75rem)]">Export the chat first</h2>
              <p className="mt-2 text-[13.6px] leading-relaxed text-[var(--text-2)]">
                This tool reads an export you create inside WhatsApp. Choose your platform for the exact steps.
              </p>
              <div className="mt-4 inline-flex rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] p-1">
                {(["android", "ios"] as const).map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => setTab(platform)}
                    aria-pressed={tab === platform}
                    className={cn(
                      "rounded-[7px] px-4 py-1.5 text-[13px] font-semibold transition-colors",
                      tab === platform ? "bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-1)]" : "text-[var(--text-3)]",
                    )}
                  >
                    {platform === "android" ? "Android" : "iOS"}
                  </button>
                ))}
              </div>
              <ol className="mt-4 space-y-2.5">
                {(tab === "android" ? ANDROID_STEPS : IOS_STEPS).map((step, i) => (
                  <li key={step} className="flex gap-3 text-[13.6px] leading-snug">
                    <span className="mt-[1px] flex-none text-[12px] font-bold tabular-nums text-[var(--brand)]">{String(i + 1).padStart(2, "0")}</span>
                    <span className="text-[var(--text-2)]">{step}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-4 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2.5 text-[12.4px] leading-snug text-[var(--text-3)]">
                Backups (<span className="font-semibold">.db</span>, <span className="font-semibold">.crypt14</span>) and single-message shares are
                not chat exports and cannot be reconstructed here.
              </p>
            </div>
          </Reveal>

          <Reveal delay={70}>
            <div className="card h-full p-5">
              <h2 className="text-[clamp(1.35rem,4vw,1.75rem)]">Honest limits</h2>
              <ul className="mt-4 space-y-3">
                {LIMITS.map((limit) => (
                  <li key={limit.title} className="flex gap-3">
                    <span className="mt-[2px] flex-none text-[var(--warn)]">
                      <IconAlert size={16} />
                    </span>
                    <div>
                      <div className="text-[13.8px] font-semibold">{limit.title}</div>
                      <p className="mt-0.5 text-[12.8px] leading-snug text-[var(--text-3)]">{limit.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-[var(--line)] pt-3 text-[12.4px] leading-snug text-[var(--text-3)]">
                Not affiliated with or endorsed by WhatsApp LLC or Meta Platforms, Inc. WhatsApp is a trademark of its owner.
              </p>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12.4px] text-[var(--text-3)]">
            Open source · no analytics · no cookies · nothing leaves this device
          </p>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold">
            <button type="button" className="text-[var(--text-2)] underline-offset-4 hover:text-[var(--brand)] hover:underline" onClick={() => setScreen("privacy")}>
              Privacy
            </button>
            <button type="button" className="text-[var(--text-2)] underline-offset-4 hover:text-[var(--brand)] hover:underline" onClick={() => setScreen("terms")}>
              Terms
            </button>
            <button type="button" className="text-[var(--text-2)] underline-offset-4 hover:text-[var(--brand)] hover:underline" onClick={() => setScreen("about")}>
              About & licenses
            </button>
          </nav>
        </div>
      </footer>
    </div>
  );
}

const STAGE_HINTS: Record<string, string> = {
  reading: "bytes",
  inspecting: "entries",
  "identifying-media": "signatures",
  "locating-text": "ranking",
  detecting: "evidence",
  parsing: "records",
  matching: "attachments",
  preparing: "ready",
};

const ANDROID_STEPS = [
  "Open the chat in WhatsApp.",
  "Tap the menu (three dots) → More → Export chat.",
  "Choose Include media for attachments, or Without media for text only.",
  "Save or share the resulting .zip, then import it here.",
];

const IOS_STEPS = [
  "Open the chat in WhatsApp.",
  "Tap the contact or group name at the top.",
  "Scroll to Export Chat.",
  "Choose Attach Media or Without Media, save the .zip, then import it here.",
];

const LIMITS = [
  {
    title: "Deleted content cannot be recovered",
    body: "If the export says a message was deleted, that is all the information that exists. Nothing is reconstructed from WhatsApp servers or databases.",
  },
  {
    title: "Reactions, read receipts and message ids are absent",
    body: "Exports do not contain them, so this tool never shows them. Internal ids you may see are generated locally.",
  },
  {
    title: "Media only matches when the export names the file",
    body: '"… omitted" markers carry no filename, so they are reported missing rather than matched to a plausible-looking file.',
  },
  {
    title: "Codecs depend on your browser",
    body: "Opus/OGG voice notes play where the browser supports them; AMR and HEIC usually do not. Unsupported files stay downloadable, unmodified.",
  },
  {
    title: "Ambiguous dates are never guessed silently",
    body: "If no date in the sample exceeds 12, day and month cannot be told apart. The app flags it and asks you to choose.",
  },
];

function Wordmark() {
  return (
    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-[var(--brand)] text-[var(--on-brand)]">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 9.2A3.2 3.2 0 0 1 7.2 6h6.1A3.2 3.2 0 0 1 16.5 9.2v2.3a3.2 3.2 0 0 1-3.2 3.2H9.4L5.6 17.4a.5.5 0 0 1-.8-.4v-2.3A3.2 3.2 0 0 1 4 11.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path d="M8.4 16.6h6.4a3.2 3.2 0 0 0 3.2-3.2V8.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".55" />
        <path d="M7.2 9.6h6M7.2 12h3.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}
