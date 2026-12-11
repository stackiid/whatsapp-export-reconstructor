import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/utils/cn";
import { useApp } from "@/store";
import { STAGE_LABELS, STAGE_ORDER } from "@/core/pipeline";
import { formatBytes } from "@/core/archive";
import {
  IconAlert,
  IconArchive,
  IconArrowRight,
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
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[var(--scrim)] p-6">
          <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border-2 border-dashed border-[var(--brand)] bg-[var(--surface)] px-10 py-8 text-center shadow-[var(--shadow-3)]">
            <IconUpload size={32} />
            <p className="font-semibold" style={{ fontFamily: "var(--font-display)" }}>
              Drop the WhatsApp export to reconstruct it
            </p>
            <p className="hint">The file stays on this device</p>
          </div>
        </div>
      ) : null}

      {/* ---------------------------------------------------------- header */}
      <header className="site-header sticky top-0 z-30 safe-top">
        <div className="wrap flex items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Wordmark />
            <div className="min-w-0 leading-none">
              <div className="text-[16px] font-semibold tracking-[-0.02em]" style={{ fontFamily: "var(--font-display)" }}>
                WhatsApp Export Reconstructor
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-3)]">Local-first chat archive reader</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex">
              <span className="chip chip-static" title="Chat content is processed locally in this browser tab">
                <IconLock size={12} /> Local only
              </span>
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

      <main>
        {/* ---------------------------------------------------------- hero */}
        <section className="band pt-10 sm:pt-14">
          <div className="wrap grid items-start gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16">
            <div>
              <Reveal>
                <p className="eyebrow">Frontend only · No backend · No AI</p>
                <h1 className="display mt-5">
                  Your exported chats,
                  <br />
                  <span className="hero-mark">readable again</span>.
                </h1>
                <p className="lede mt-6">
                  Rebuild a WhatsApp export into a chat you can read, search and browse. Messages, group events and matched attachments, without sending a
                  single byte anywhere.
                </p>
              </Reveal>

              <Reveal delay={80}>
                {/* The single primary action lives inside the import dock. */}
                <div className="dropzone mt-10 p-5 sm:p-6" data-active={dragging ? "true" : "false"}>
                  <button type="button" className="btn btn-primary btn-lg btn-block" onClick={pick} disabled={importing}>
                    <IconUpload size={20} />
                    Import WhatsApp Chat
                  </button>
                  <div className="mt-4 flex flex-col items-center gap-1 text-center">
                    <p className="text-[14px] text-[var(--text-2)]">
                      or drop a <span className="font-semibold text-[var(--text)]">.zip</span> anywhere on this page
                    </p>
                    <p className="text-[12px] text-[var(--text-3)]">
                      Exports with or without media, nested archives included · limit {formatBytes(limits.maxArchiveBytes)}
                    </p>
                  </div>

                  {conversations.length > 0 ? (
                    <button type="button" className="btn btn-outline btn-block mt-4" onClick={() => setScreen(conversations.length > 1 ? "library" : "conversation")}>
                      <IconChats size={16} /> Continue with {conversations.length} reconstructed conversation{conversations.length > 1 ? "s" : ""}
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
                      <IconTrash size={16} /> Delete stored archive from this browser
                    </button>
                  ) : null}
                </div>
              </Reveal>
            </div>

            {/* ------------------------------------------------ pipeline panel */}
            <Reveal delay={60}>
              <aside className="card overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
                  <h2 className="text-[16px]">What happens on this device</h2>
                  <span className="tag tag-brand">
                    <IconLayers size={12} /> 8 stages
                  </span>
                </div>
                <ol className="relative px-5 py-4">
                  <span className="absolute bottom-8 left-[33px] top-8 w-px bg-[var(--line)]" aria-hidden="true" />
                  {STAGE_ORDER.map((id, index) => (
                    <li
                      key={id}
                      onMouseEnter={() => setHoverStage(index)}
                      onMouseLeave={() => setHoverStage(null)}
                      className={cn(
                        "relative flex items-center gap-3 rounded-[var(--radius-sm)] px-1.5 py-2 transition-colors",
                        hoverStage === index && "bg-[var(--surface-2)]",
                      )}
                    >
                      <span
                        className={cn(
                          "relative z-10 flex h-6 w-6 flex-none items-center justify-center rounded-full border text-[12px] font-semibold tabular-nums transition-colors",
                          hoverStage === index
                            ? "border-[var(--action)] bg-[var(--action)] text-[var(--on-action)]"
                            : "border-[var(--line-strong)] bg-[var(--surface)] text-[var(--text-3)]",
                        )}
                      >
                        {index + 1}
                      </span>
                      <span className="text-[14px] font-semibold">{STAGE_LABELS[id]}</span>
                      <span className="ml-auto text-[12px] text-[var(--text-3)]">{STAGE_HINTS[id]}</span>
                    </li>
                  ))}
                </ol>
                <p className="border-t border-[var(--line)] bg-[var(--surface-2)] px-5 py-4 text-[12px] leading-snug text-[var(--text-3)]">
                  Progress is measured, never animated for effect: a stage shows a percentage only when real work can be counted, otherwise it stays
                  indeterminate.
                </p>
              </aside>
            </Reveal>
          </div>
        </section>

        {/* -------------------------------------------------- reconstructs */}
        <section className="band pt-0">
          <div className="wrap">
            <Reveal>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 className="title">What gets reconstructed</h2>
                <p className="max-w-[42ch] text-[14px] text-[var(--text-3)]">Only what the export actually contains. Nothing is invented to fill a gap.</p>
              </div>
            </Reveal>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {RECONSTRUCTS.map((item, i) => (
                <Reveal key={item.label} delay={i * 35}>
                  <div className="lift group h-full rounded-[var(--radius-lg)] border border-[var(--line)] bg-[var(--surface)] p-5">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-ink)] transition-colors duration-[var(--dur-base)] group-hover:bg-[var(--action)] group-hover:text-[var(--on-action)]">
                      <item.icon size={16} />
                    </span>
                    <div className="mt-4 text-[16px] font-semibold">{item.label}</div>
                    <p className="mt-1 text-[14px] leading-snug text-[var(--text-3)]">{item.note}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------- private (dark) */}
        <section className="band band-dark">
          <div className="wrap grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
            <Reveal>
              <p className="eyebrow">Private by construction</p>
              <h2 className="title mt-4">
                Your archive never
                <br />
                leaves this tab.
              </h2>
              <p className="lede band-muted mt-5" style={{ color: "var(--band-ink-2)" }}>
                Everything is read, matched and rendered in your browser. There is nothing to sign up for and nowhere for the file to go.
              </p>
              <button type="button" className="link-more mt-4" onClick={() => setScreen("privacy")}>
                Read the privacy details <IconArrowRight size={16} />
              </button>
            </Reveal>
            <Reveal delay={80}>
              <ul className="grid gap-3 sm:grid-cols-2">
                {NEVER.map((item) => (
                  <li key={item} className="flex gap-3 rounded-[var(--radius-lg)] border border-[var(--band-line)] bg-[var(--band-dark-2)] p-5 text-[14px] leading-snug">
                    <span className="mt-0.5 flex-none text-[var(--action)]">
                      <IconShield size={16} />
                    </span>
                    <span style={{ color: "var(--band-ink)" }}>{item}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* --------------------------------------------------- how to export */}
        <section className="band">
          <div className="wrap grid items-start gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
            <Reveal>
              <h2 className="title">Export the chat first</h2>
              <p className="lede mt-5">This tool reads an export you create inside WhatsApp. Choose your platform for the exact steps.</p>
              <div className="mt-6 inline-flex gap-1 rounded-[var(--radius-pill)] border border-[var(--line)] bg-[var(--surface)] p-1">
                {(["android", "ios"] as const).map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => setTab(platform)}
                    aria-pressed={tab === platform}
                    className={cn(
                      "min-h-10 rounded-[var(--radius-pill)] px-6 text-[14px] font-semibold transition-colors duration-[var(--dur-base)]",
                      tab === platform
                        ? "bg-[var(--brand-soft)] text-[var(--brand-ink)] ring-1 ring-[var(--brand)]"
                        : "text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]",
                    )}
                  >
                    {platform === "android" ? "Android" : "iOS"}
                  </button>
                ))}
              </div>
            </Reveal>
            <Reveal delay={70}>
              <div className="card p-5 sm:p-6">
                <ol className="space-y-4">
                  {(tab === "android" ? ANDROID_STEPS : IOS_STEPS).map((step, i) => (
                    <li key={step} className="flex gap-4 text-[16px] leading-snug">
                      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[var(--brand-soft)] text-[12px] font-semibold tabular-nums text-[var(--brand-ink)]">
                        {i + 1}
                      </span>
                      <span className="text-[var(--text-2)]">{step}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-6 rounded-[var(--radius)] bg-[var(--surface-2)] px-4 py-3 text-[14px] leading-snug text-[var(--text-3)]">
                  Backups (<span className="font-semibold">.db</span>, <span className="font-semibold">.crypt14</span>) and single-message shares are not chat
                  exports and cannot be reconstructed here.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ------------------------------------------------- limits (mint) */}
        <section className="band band-mint mb-3">
          <div className="wrap">
            <Reveal>
              <h2 className="title">Honest limits</h2>
              <p className="lede mt-4">What an export can and cannot contain, stated plainly.</p>
            </Reveal>
            <ul className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {LIMITS.map((limit, i) => (
                <li key={limit.title}>
                  <Reveal delay={i * 35}>
                    <div className="h-full rounded-[var(--radius-lg)] bg-[var(--surface)] p-5 sm:p-6">
                      <span className="text-[var(--warn)]">
                        <IconAlert size={16} />
                      </span>
                      <h3 className="mt-3 text-[16px] font-semibold tracking-[-0.01em]">{limit.title}</h3>
                      <p className="mt-2 text-[14px] leading-snug text-[var(--text-3)]">{limit.body}</p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ul>
            <p className="mt-8 max-w-[70ch] text-[12px] leading-snug text-[var(--text-2)]">
              Not affiliated with or endorsed by WhatsApp LLC or Meta Platforms, Inc. WhatsApp is a trademark of its owner.
            </p>
          </div>
        </section>
      </main>

      <footer className="band-dark">
        <div className="wrap flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Wordmark />
            <p className="text-[14px]" style={{ color: "var(--band-ink-2)" }}>
              Open source · no analytics · no cookies · nothing leaves this device
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 text-[14px] font-semibold">
            <button type="button" className="link-more" onClick={() => setScreen("privacy")}>
              Privacy
            </button>
            <button type="button" className="link-more" onClick={() => setScreen("terms")}>
              Terms
            </button>
            <button type="button" className="link-more" onClick={() => setScreen("about")}>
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
    <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--action)] text-[var(--on-action)]" aria-hidden="true">
      <IconChats size={20} />
    </span>
  );
}
