import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/store";
import { formatBytes } from "@/core/archive";
import { DeleteSavedCopy } from "@/components/SourceControls";
import ArchiveArt from "@/components/ArchiveArt";
import { Reveal, Sheet } from "@/components/ui";
import {
  IconArchive,
  IconArrowRight,
  IconCode,
  IconChevronDown,
  IconLock,
  IconMenu,
  IconMoon,
  IconSun,
  IconUpload,
} from "@/components/icons";

const routes = {
  Android: [
    "Open the conversation in WhatsApp. Tap the three dots, then More → Export chat.",
    "Choose Without media for text or Include media to add recent attachments.",
    "Save the export using the share menu. Open the ZIP or TXT here. For separate files, open the TXT first and choose companion files.",
  ],
  iPhone: [
    "Open the conversation in WhatsApp. Tap the contact or group name, then Export chat.",
    "Choose all, selected or no media when prompted. View-once messages are excluded.",
    "Choose Save to Files and open the saved ZIP here. Leave the ZIP intact to keep any included attachments together.",
  ],
  Web: [
    "Open the conversation in WhatsApp Web. Choose Export chat from the three-dot menu if available.",
    "Select all messages or a custom date range, then choose Export. Web ZIPs exclude media, disappearing messages and view-once messages.",
    "Open the downloaded ZIP here. For a date range, use Review transcript to mark it as partial history.",
  ],
};

type Platform = keyof typeof routes;
function Logo() {
  return (
    <span className="home-logo">
      <svg
        aria-hidden="true"
        viewBox="0 0 44 44"
        width="42"
        height="42"
        fill="none"
        strokeWidth="2.4"
        strokeLinejoin="round"
      >
        <path fill="#07594b" stroke="#07594b" d="M14 23q0-9 9-9h8q10 0 10 10v2q0 7-5 9v6l-8-5h-5q-9 0-9-9Z" />
        <path fill="#25d366" stroke="#104438" d="M3 14Q3 4 13 4h10q10 0 10 10v3q0 10-10 10h-8l-8 6v-8Q3 22 3 17Z" />
        <path d="M11 13h14m-14 6h9" stroke="#104438" strokeLinecap="round" />
      </svg>
      <span>Chat Reconstructor</span>
    </span>
  );
}
function SourceLink() {
  return (
    <a href="./app-source.zip" download="WhatsApp-Export-Reconstructor-source.zip" className="source-link">
      <IconCode size={16} /> Source code
    </a>
  );
}
export default function Landing() {
  const importFiles = useApp((s) => s.importFiles);
  const hasArchives = useApp((s) => s.archives.some((a) => a.status === "imported"));
  const setScreen = useApp((s) => s.setScreen);
  const setTheme = useApp((s) => s.setTheme);
  const theme = useApp((s) => s.theme);
  const conversations = useApp((s) => s.conversations);
  const restoreStored = useApp((s) => s.restoreStored);
  const ready = useApp((s) => s.storagePreferenceReady);
  const savedName = useApp((s) => s.savedFileName);
  const savedOpen = useApp((s) => Boolean(s.persistedArchiveId && s.fileByArchive[s.persistedArchiveId]));
  const importing = useApp((s) => s.importing);
  const limits = useApp((s) => s.limits);

  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const depth = useRef(0);

  const pick = useCallback(() => inputRef.current?.click(), []);

  const onFiles = useCallback(
    (files: FileList | null) => {
      const list = files ? Array.from(files) : [];
      if (list.length === 0) return;
      void importFiles(list, { append: hasArchives });
    },
    [importFiles, hasArchives],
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

  const [tab, setTab] = useState<Platform>("Android");
  const [open, setOpen] = useState(false);
  const guide = useRef<HTMLHeadingElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  function showGuide() {
    setOpen(false);
    requestAnimationFrame(() => {
      guide.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        block: "start",
      });
      guide.current?.focus({ preventScroll: true });
    });
  }
  const links = (
    <>
      <button type="button" onClick={showGuide}>
        How to export
      </button>
      <button type="button" onClick={() => setScreen("privacy")}>
        Privacy
      </button>
      <button type="button" onClick={() => setScreen("storage")}>
        Storage
      </button>
    </>
  );
  const reset = () => {
    setOpen(false);
    menu.current?.focus();
  };
  return (
    <div className="home" data-dragging={dragging}>
      <input
        type="file"
        hidden
        multiple
        ref={inputRef}
        aria-label="Open WhatsApp ZIP or TXT files"
        accept=".zip,.txt,text/plain,application/zip,application/x-zip-compressed"
        data-testid="file-input"
        data-storage-ready={ready}
        onChange={(event) => {
          onFiles(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />
      <header className="home-header home-frame safe-top">
        <Logo />
        <nav className="desk-links" aria-label="Website">
          {links}
        </nav>
        <div className="home-actions">
          <button
            className="icon-btn"
            type="button"
            aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            {theme === "light" ? <IconMoon size={20} /> : <IconSun size={20} />}
          </button>
          <SourceLink />
          <button
            ref={menu}
            className="icon-btn menu-icon"
            aria-label="Open menu"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <IconMenu />
          </button>
        </div>
      </header>
      <Sheet title="Menu" open={open} onClose={reset} size="sm">
        <nav className="home-menu" aria-label="Website">
          {links}
          <SourceLink />
          <button onClick={() => setScreen("settings")}>Settings</button>
        </nav>
      </Sheet>
      <div className="home-frame">
        <section className="home-hero" aria-labelledby="welcome">
          <div className="home-copy">
            <h1 id="welcome">
              Read your exported <span>WhatsApp chats</span> again.
            </h1>
            <p className="home-lead">Open a ZIP or TXT file to read your messages, find photos and play voice notes.</p>
            <div className="home-pick">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={pick}
                disabled={importing}
                aria-describedby="local-note"
              >
                <svg
                  aria-hidden="true"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.9"
                >
                  <path d="M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4" />
                </svg>
                Import WhatsApp Chat
              </button>
              <span className="drop-note">or drop files here</span>
            </div>
            <p id="local-note" className="home-local">
              <IconLock size={16} /> Your files stay on this device.
            </p>
            {hasArchives || savedName ? (
              <div className="home-return">
                {hasArchives && (
                  <button
                    className="btn btn-outline"
                    onClick={() => setScreen(conversations.length > 1 ? "library" : "conversation")}
                  >
                    Continue with {conversations.length} open {conversations.length === 1 ? "chat" : "chats"}{" "}
                    <IconArrowRight size={16} />
                  </button>
                )}
                {savedName && !savedOpen && (
                  <button className="btn btn-outline" onClick={() => void restoreStored()}>
                    <IconArchive size={16} /> Open saved copy · {savedName}
                  </button>
                )}
                <DeleteSavedCopy />
              </div>
            ) : null}
          </div>
          <ArchiveArt />
        </section>
        <div className="home-note">
          <p>Independent, free and open source. No affiliation with WhatsApp or Meta.</p>
          <button className="home-more" onClick={showGuide}>
            How to export a chat <IconChevronDown size={12} />
          </button>
        </div>
        <section className="home-guide" aria-labelledby="export-guide">
          <div>
            <h2 ref={guide} tabIndex={-1} id="export-guide">
              How to export a chat
            </h2>
            <p>Choose where you use WhatsApp.</p>
            <div role="group" aria-label="Export platform" className="home-tabs">
              {(Object.keys(routes) as Platform[]).map((platform) => (
                <button key={platform} type="button" aria-pressed={platform === tab} onClick={() => setTab(platform)}>
                  {platform}
                </button>
              ))}
            </div>
          </div>
          <ol key={tab} className="guide-steps" aria-label={tab + " export instructions"} aria-live="polite">
            {routes[tab].map((step, i) => (
              <li key={i}>
                <span aria-hidden="true">{i + 1}</span>
                <p>{step}</p>
              </li>
            ))}
          </ol>
        </section>
        <Reveal>
          <section className="home-faq" aria-labelledby="questions">
            <h2 id="questions">Before you import</h2>
            <div>
              <details>
                <summary>Which files can I open?</summary>
                <p>
                  Choose one or more WhatsApp exports. The current limits are {formatBytes(limits.maxArchiveBytes)} per
                  ZIP and {formatBytes(limits.maxTextBytes)} per TXT. Database backups and single-message shares cannot
                  be opened here. An export cannot restore a WhatsApp account.
                </p>
                <button className="home-more" onClick={() => setScreen("settings")}>
                  Check file limits <IconArrowRight size={16} />
                </button>
              </details>
              <details>
                <summary>Where are my chats stored?</summary>
                <p>
                  This browser reads the export locally. By default, reloading closes the conversation. You can choose
                  to save one file in this browser and remove it later. Anyone using the same browser profile may see a
                  saved copy.
                </p>
                <button className="home-more" onClick={() => setScreen("storage")}>
                  Manage storage <IconArrowRight size={16} />
                </button>
              </details>
              <details>
                <summary>Why are some messages or files missing?</summary>
                <p>
                  Only content in your export can appear here. The reader marks missing and omitted media. If a file
                  needs help matching, open Media to review it. Deleted content, delivery status and read receipts
                  cannot be recovered.
                </p>
              </details>
            </div>
          </section>
        </Reveal>
      </div>
      <footer className="home-foot">
        <div className="home-frame">
          <Logo />
          <nav aria-label="Footer">
            <button onClick={() => setScreen("privacy")}>Privacy</button>
            <button onClick={() => setScreen("terms")}>Terms</button>
            <button onClick={() => setScreen("about")}>About &amp; licenses</button>
            <SourceLink />
          </nav>
        </div>
      </footer>
      {dragging && (
        <div className="home-drop" role="status">
          <div>
            <IconUpload size={24} /> Drop your ZIP or TXT here
          </div>
        </div>
      )}
    </div>
  );
}
