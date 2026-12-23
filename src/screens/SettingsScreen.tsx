import { Consent, saveDecision } from "@/components/Consent";
import { Developer, SiteFooter } from "./SiteFooter";
import { version } from "../../package.json";
import { ReaderPreferences } from "@/components/ReaderPreferences";
import { CompanionPicker, DeleteSavedCopy, SourceControls } from "@/components/SourceControls";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { registry } from "@/core/resources";
import { formatBytes } from "@/core/archive";
import { readStorageUsage, type StorageUsage } from "@/core/workspace";
import {
  IconAlert,
  IconArrowLeft,
  IconCheck,
  IconCode,
  IconLock,
  IconShield,
  IconTrash,
} from "@/components/icons";
import { Callout, Divider, KeyValue, Sheet, Stat } from "@/components/ui";

export function SettingsHeader({
  title,
  onBack,
  duplicateTitle = false,
}: {
  title: string;
  onBack: () => void;
  duplicateTitle?: boolean;
}) {
  const Title = duplicateTitle ? "span" : "h1";
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-[6px] safe-top">
      <div className="mx-auto flex max-w-[880px] items-center gap-2 px-3 py-2.5">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <IconArrowLeft />
        </button>
        <Title
          aria-hidden={duplicateTitle || undefined}
          className="truncate text-[16px]"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {title}
        </Title>
      </div>
    </header>
  );
}

export function StorageUsagePanel() {
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const storageMode = useApp((s) => s.storageMode);
  useEffect(() => {
    let alive = true;
    void readStorageUsage().then((u) => {
      if (alive) setUsage(u);
    });
    return () => {
      alive = false;
    };
  }, [storageMode]);
  return (
    <p className="hint" aria-live="polite" data-testid="storage-usage">
      {usage === null
        ? "Checking browser storage usage…"
        : usage.supported && usage.usageBytes !== undefined
          ? `This site is using about ${formatBytes(usage.usageBytes)} of browser storage${usage.quotaBytes ? ` out of roughly ${formatBytes(usage.quotaBytes)} available` : ""}. This estimate includes other data stored on the same site.`
          : "This browser does not report storage usage."}
    </p>
  );
}

function ClearData() {
  const busy = useApp((s) => s.storageBusy || s.importing);
  const clearSession = useApp((s) => s.clearSession);
  const [confirmClear, setConfirmClear] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className="btn btn-danger btn-sm"
        onClick={() => setConfirmClear(true)}
      >
        <IconTrash size={16} /> Clear all data
      </button>
      <Sheet
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear all data?"
        description="Every object URL is revoked and parsed records are released"
        size="sm"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-danger flex-1"
              onClick={async () => {
                saveDecision(null);
                await clearSession({ alsoClearStorage: true });
                setConfirmClear(false);
              }}
            >
              <IconTrash size={16} /> Clear everything
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmClear(false)}>
              Keep
            </button>
          </div>
        }
      >
        <p className="text-[14px] leading-relaxed text-[var(--text-2)]">
          This closes every chat, releases the attachment cache and deletes the saved copy, reader marks, search
          history and storage preferences. The original files on your device stay where they are.
        </p>
      </Sheet>
    </>
  );
}

export function StorageView() {
  const setScreen = useApp((s) => s.setScreen);
  const previous = useApp((s) => s.previousScreen);
  const archives = useApp((s) => s.archives);
  const ready = useApp((s) => s.storagePreferenceReady);
  const busy = useApp((s) => s.storageBusy || s.importing);
  const saved = useApp((s) => s.savedFileName);
  const bytes = useApp((s) => s.savedFileBytes);
  const id = useApp((s) => s.persistedArchiveId);
  const note = useApp((s) => s.storageNote);
  const available = useApp((s) => s.storageAvailable);
  const restore = useApp((s) => s.restoreStored);
  const history = useApp((s) => s.searchHistory.length);
  const remember = useApp((s) => s.rememberSearches);
  const clearHistory = useApp((s) => s.clearSearchHistory);
  const open = archives.filter((a) => a.status === "imported");

  return (
    <div className="storage-view">
      <SettingsHeader
        title="Storage on this device"
        onBack={() => setScreen(previous === "settings" ? "settings" : "landing")}
      />
      <div className="mx-auto max-w-[740px] space-y-4 px-4 py-5">
        <section className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-[20px]">
            <IconLock size={20} /> Saved in this browser
          </h2>
          {!ready ? (
            <p role="status">Checking saved files…</p>
          ) : saved ? (
            <>
              <div className="rounded-2xl bg-[var(--brand-soft)] p-4 text-[var(--brand-ink)]">
                <p className="font-semibold" dir="auto">
                  {saved}
                </p>
                <p className="text-[14px]">
                  {bytes != null && (
                    <span>
                      {bytes >= 1024 && formatBytes(bytes) + " · "}
                      {bytes.toLocaleString()} bytes ·{" "}
                    </span>
                  )}
                  {/\.txt$/i.test(saved)
                    ? "TXT only. Loose attachments are excluded."
                    : "ZIP including its contents."}
                </p>
              </div>
              <p>
                Reader marks, reading position and review choices for this file can also be saved here. The app
                does not encrypt this copy. Anyone using this browser profile may open it.
              </p>
              <div className="flex flex-wrap gap-2">
                {!open.some((a) => a.id === id) && (
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void restore()}>
                    Open saved copy
                  </button>
                )}
                <DeleteSavedCopy />
              </div>
            </>
          ) : (
            <p>
              {!available || note?.startsWith("Stored archive status")
                ? "No saved file could be confirmed."
                : "No saved copy. Files open in memory by default."}
            </p>
          )}
          {note && !note.startsWith("Saved the ") && (
            <p role="status" className="hint">
              {note}
            </p>
          )}
          <StorageUsagePanel key={id ?? "none"} />
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="text-[20px]">Search history</h2>
          <p>
            {remember
              ? `${history} recent searches across open chats. ${saved ? "Stored with the saved copy." : "Only in this tab."}`
              : "Off. Search terms are not saved."}
          </p>
          {history > 0 && (
            <button type="button" disabled={busy} className="btn btn-outline" onClick={clearHistory}>
              Clear search history
            </button>
          )}
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="text-[20px]">Open in this tab</h2>
          {open.length ? (
            <ul>
              {open.map((a) => (
                <li className="flex flex-wrap justify-between gap-x-4 py-1" key={a.id}>
                  <bdi>{a.fileName}</bdi>
                  <span className="hint">
                    {formatBytes(a.fileSize)} · {a.id === id ? "Also saved" : "Memory only"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No files open.</p>
          )}
          <p className="hint">
            Deleting a saved copy leaves open chats in memory. Clear all data closes them and removes the saved
            file, marks, history and storage preference. Original files stay on your device.
          </p>
          <ClearData />
        </section>
      </div>
    </div>
  );
}

export default function SettingsScreen() {
  const source = useApp((s) => s.archives.find((a) => a.id === s.activeArchiveId));
  const saved = useApp((s) => s.savedFileName);
  const remove = useApp((s) => s.removeArchive);
  const storageNote = useApp((s) => s.storageNote);
  const limits = useApp((s) => s.limits);
  const setLimits = useApp((s) => s.setLimits);
  const setScreen = useApp((s) => s.setScreen);
  const conversations = useApp((s) => s.conversations);
  const diagnostics = useApp((s) => s.importDiagnostics);
  const inventory = useApp((s) => s.inventory);
  const doc = useActiveDoc();
  const meId = useApp((s) => s.meId);
  const setMe = useApp((s) => s.setMe);

  const [resourceStats, setResourceStats] = useState(registry.stats);

  useEffect(() => {
    const id = window.setInterval(() => setResourceStats(registry.stats), 1500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div>
      <SettingsHeader
        title="Settings & privacy"
        onBack={() =>
          setScreen(
            useApp.getState().failure ? "importing" : conversations.length > 0 ? "conversation" : "landing",
          )
        }
      />
      <main className="mx-auto max-w-[880px] space-y-4 px-3 py-4">
        <section className="card p-4">
          <span className="label">Appearance</span>
          <ReaderPreferences />
          <p className="hint mt-2">
            Styles change how you read the chat. The original text, dates and attachment status stay the same.
          </p>
        </section>

        <section className="card p-4">
          <span className="label">Processing & storage</span>
          <div className="mt-3 space-y-3">
            <Callout
              tone={saved ? "warn" : "brand"}
              icon={saved ? <IconAlert size={20} /> : <IconLock size={20} />}
            >
              <p className="break-words font-semibold">
                {saved ? `Saved on this device · ${saved}` : "Memory only (default)"}
              </p>
              <p>
                Opening another chat leaves the saved copy unchanged. You can save one ZIP with its contents or one
                TXT without loose attachments. The app does not encrypt browser storage. Sites under the same
                origin can share access to this storage, even at different project paths. The browser may clear it.
              </p>
            </Callout>
            {source ? (
              <>
                <p className="break-words text-[14px] font-semibold">Open · {source.fileName}</p>
                <SourceControls source={source} onRemove={remove} />
                <CompanionPicker id={source.id} />
              </>
            ) : null}
            <p className="hint">
              Saving includes reader marks and positions for that source. If enabled, search history covers all
              open chats. Delete saved copy keeps open chats in memory.
            </p>
            {storageNote ? (
              <p role="status" className="hint">
                {storageNote}
              </p>
            ) : null}
            <StorageUsagePanel />
            <div className="flex flex-wrap gap-2">
              <DeleteSavedCopy />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("storage")}>
                View storage
              </button>
              <ClearData />
            </div>
          </div>
        </section>

        {doc && doc.participants.length > 0 ? (
          <section className="card p-4">
            <span className="label">Message alignment</span>
            <p className="hint mb-2">
              Exports do not record which participant is you. Pick a name to align those messages to the right;
              this is a display choice only.
            </p>
            <div className="flex flex-wrap gap-2">
              {doc.participants.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={cn("chip", meId === p.id && "chip-on")}
                  aria-pressed={meId === p.id}
                  onClick={() => setMe(meId === p.id ? undefined : p.id)}
                >
                  {meId === p.id ? <IconCheck size={16} /> : null} {p.displayName}
                </button>
              ))}
              <button
                type="button"
                className="chip"
                onClick={() => setMe(undefined)}
                aria-pressed={meId === undefined}
              >
                All on the left
              </button>
            </div>
          </section>
        ) : null}

        <section className="card p-4">
          <span className="label">Archive safety limits</span>
          <p className="hint mb-3">
            Limits apply before and during extraction. Lower limits can help on phones with less memory.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberField
              label="Max archive size (MiB)"
              value={limits.maxArchiveBytes / 1048576}
              min={10}
              max={4096}
              onChange={(v) => setLimits({ maxArchiveBytes: Math.round(v * 1048576) })}
            />
            <NumberField
              label="Max entries"
              value={limits.maxEntries}
              min={100}
              max={200000}
              step={500}
              onChange={(v) => setLimits({ maxEntries: Math.round(v) })}
            />
            <NumberField
              label="Max nesting depth"
              value={limits.maxNestingDepth}
              min={1}
              max={6}
              onChange={(v) => setLimits({ maxNestingDepth: Math.round(v) })}
            />
            <NumberField
              label="Max per-file size (MiB)"
              value={limits.maxEntryUncompressedBytes / 1048576}
              min={10}
              max={4096}
              onChange={(v) => setLimits({ maxEntryUncompressedBytes: Math.round(v * 1048576) })}
            />
            <NumberField
              label="Max total uncompressed (MiB)"
              value={limits.maxTotalUncompressedBytes / 1048576}
              min={100}
              max={8192}
              step={1}
              onChange={(v) => setLimits({ maxTotalUncompressedBytes: Math.round(v * 1048576) })}
            />
            <NumberField
              label="Max compression ratio"
              value={limits.maxCompressionRatio}
              min={10}
              max={2000}
              step={10}
              onChange={(v) => setLimits({ maxCompressionRatio: Math.round(v) })}
            />
            <NumberField
              label="Max text file size (MiB)"
              value={limits.maxTextBytes / 1048576}
              min={4}
              max={512}
              onChange={(v) => setLimits({ maxTextBytes: Math.round(v * 1048576) })}
            />
          </div>
          <p className="hint mt-2">
            The default ZIP limit is 2 GB (2,048 MiB). Larger archives are read in sections. Duplicate detection by
            SHA-256 is available up to 64 MiB. Path traversal, absolute paths, decompression bombs, duplicate names
            and active content (HTML/SVG/script) are checked regardless of these numbers.
          </p>
        </section>

        <section className="card p-4">
          <span className="label">Resources held in this tab</span>
          <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Stat label="Object URLs" value={resourceStats.objectUrls.toLocaleString()} />
            <Stat label="Media bytes held" value={formatBytes(resourceStats.bytesHeld)} />
            <Stat label="Files extracted" value={resourceStats.extracted.toLocaleString()} />
            <Stat label="Archive handles" value={resourceStats.containers.toLocaleString()} />
          </div>
          <p className="hint mt-2">
            Media is extracted on demand and cached until you clear the session. Revoking releases every object URL
            immediately.
          </p>
        </section>

        {inventory ? (
          <section className="card p-4">
            <span className="label">Current session</span>
            <KeyValue
              items={[
                ["Archive", inventory.fileName],
                ["Size", formatBytes(inventory.fileSize)],
                ["Entries", inventory.entries.length.toLocaleString()],
                ["Conversations", conversations.length.toLocaleString()],
                ["Safety flags", inventory.flags.length ? inventory.flags.join(", ") : "none"],
              ]}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("review")}>
                Detection & inventory
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("landing")}>
                Open another ZIP or TXT
              </button>
            </div>
          </section>
        ) : null}

        {diagnostics.length > 0 ? (
          <section className="card p-4">
            <span className="label">Diagnostics ({diagnostics.length})</span>
            <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {diagnostics.map((d, i) => (
                <li key={i} className="flex gap-2 text-[12px] leading-snug text-[var(--text-2)]">
                  <span className="mt-[3px] flex-none text-[var(--text-3)]">
                    <IconAlert size={16} />
                  </span>
                  {d}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="card p-4">
          <span className="label">Legal & project</span>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("privacy")}>
              <IconShield size={16} /> Privacy policy
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("terms")}>
              <IconCode size={16} /> Terms
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("contact")}>
              Contact
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("permissions")}>
              Permissions
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("about")}>
              <IconCode size={16} /> About & licenses
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="hint mb-1 block">{label}</span>
      <input
        type="number"
        className="input"
        value={Number.isFinite(value) ? Math.round(value * 100) / 100 : value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)));
        }}
      />
    </label>
  );
}

/* ------------------------------------------------------------------- legal */

export function legalBack() {
  const { previousScreen, setScreen } = useApp.getState();
  setScreen(previousScreen === "settings" ? "settings" : "landing");
}
export function LegalShell({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <SettingsHeader title={title} onBack={onBack} duplicateTitle />
      <article className="article mx-auto max-w-[760px] space-y-4 px-4 py-5 text-[14px] leading-[1.62] text-[var(--text-2)]">
        <h1 className="text-[clamp(1.75rem,4.4vw,2.5rem)] text-[var(--text)]">{title}</h1>
        {children}
      </article>
      <SiteFooter />
    </div>
  );
}

const H = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mt-6 text-[16px] text-[var(--text)]" style={{ fontFamily: "var(--font-display)" }}>
    {children}
  </h2>
);
const P = ({ children }: { children: React.ReactNode }) => <p className="mt-2">{children}</p>;
const UL = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="mt-2 space-y-1.5">
    {items.map((item, i) => (
      <li key={i} className="flex gap-2.5">
        <span className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-[var(--action)]" />
        <span>{item}</span>
      </li>
    ))}
  </ul>
);

function Support() {
  const repo =
    typeof document === "undefined"
      ? ""
      : document.querySelector<HTMLMetaElement>('meta[name="project-repository"]')?.content;
  return (
    <>
      <P>WhatsApp Export Reconstructor contributors maintain this independent project.</P>
      <P>
        {repo ? (
          <a className="font-semibold underline" href={repo + "/issues"} target="_blank" rel="noopener noreferrer">
            Open GitHub Issues
          </a>
        ) : (
          "Use the issue tracker of the project repository you obtained this copy from."
        )}{" "}
        Share only synthetic examples or sanitized diagnostics. Never post a chat, screenshot of a real
        conversation, filename, phone number or private log.
      </P>
    </>
  );
}

export function PrivacyView() {
  const setScreen = useApp((s) => s.setScreen);
  const storageMode = useApp((s) => s.storageMode);
  return (
    <LegalShell title="Privacy policy" onBack={legalBack}>
      <Callout tone="brand" icon={<IconShield size={20} />} title="Your files stay in this browser">
        Current storage mode on this device{" "}
        <span className="font-semibold">
          {storageMode === "memory" ? "memory only" : "IndexedDB opt-in enabled"}
        </span>
        .
      </Callout>

      <P>
        Updated 23 December 2026. This policy covers the reader, voluntary contact messages and optional site
        statistics.
      </P>
      <Consent settings />
      <H>What this application does with your data</H>
      <UL
        items={[
          "The archive you select is read with the browser File API and processed inside this tab. Chat content is never sent for remote processing.",
          "Text is decoded locally, parsed into records, and rendered. Media bytes are extracted on demand, wrapped in temporary object URLs, and displayed by your browser.",
          "Search runs against an in-memory index built from the parsed records. Queries never leave the tab.",
          "The app generates downloads locally. Print / Save as PDF opens the browser print dialog. Check the destination, headers and footers before saving.",
          "Duplicate detection uses Web Crypto for sources up to 64 MiB. The app calculates download checksums locally in small blocks. A checksum identifies file bytes and cannot establish who wrote the conversation.",
        ]}
      />

      <H>Network requests</H>
      <UL
        items={[
          "Your browser requests the app files from the site host. The host can receive connection information such as your IP address, browser and requested path. The app does not upload chats or send advertising data.",
          "The reader processes imports, searches and downloads locally. Opening the issue tracker is a separate visit to GitHub. No chat content is added to that link.",
          "Links in a chat are not fetched for previews. Opening one can contact a website or launch another app. Check the destination first, especially if the link contains a personal token.",
          "Figtree, Noto Naskh Arabic and Font Awesome Free icons are bundled with the app. No remote font service is required.",
        ]}
      />

      <H>Cookies, storage and analytics</H>
      <UL
        items={[
          "No cookies are set by the reader. Your Allow or Decline choice is stored locally in this browser when available. Change it above or use Clear all data to reset it.",
          "If you allow site counts, opening Home can send one request per page load to this site. Only a daily total is counted where enabled. The request has no chat data, user ID, page name or referrer. Your host can still see ordinary connection details. Decline prevents future counts. Existing totals cannot be linked back to you by the counter.",
          "By default the session is memory-only: parsed records and object URLs live for the lifetime of the tab and disappear on reload or close.",
          "Save on this device stores one ZIP or TXT in IndexedDB with reader marks and positions for that source. Replacing a saved copy requires confirmation. Loose companion files stay in memory and must be selected again after reload.",
          "Optional search history covers all open chats. The app does not encrypt browser storage. Sites under the same origin can share access to this storage, even at different project paths. Anyone who uses this profile can read it and the browser may clear it.",
          "Redaction selections last for the current session. A saved original can still contain the text you chose to remove from a copy.",
          "Delete saved copy removes the saved file and associated state. Clear all data also closes the current session.",
        ]}
      />

      <H>Redaction and documentation bundles</H>
      <UL
        items={[
          "Redaction applies your rules to a copy. Share a redacted copy starts with original media switched off. Internal ids that embed a hash of the original text are replaced by sequence numbers.",
          "A detected protected value blocks the download. Checks cover generated text, file names and text supplied for printing or rendering. Review pictures, voice recordings, file metadata, browser-generated print files and identifying context yourself.",
          "A documentation bundle records how its files were produced from the supplied archive (archive hash, parser version, selection, redaction counts, file hashes). It states nothing about whether the conversation is accurate or complete, and it is not a statement about legal or institutional acceptability.",
        ]}
      />

      <H>What this application cannot promise</H>
      <UL
        items={[
          "A frontend-only app cannot protect you from a compromised browser, a malicious browser extension, an infected device, or an operating system that swaps memory to disk.",
          "While a conversation is loaded, its decoded text and displayed media exist in this tab's memory.",
          "Browser storage can be evicted by the browser under storage pressure; that is not a deletion guarantee in either direction.",
        ]}
      />

      <H>Data retention</H>
      <P>
        Use Clear all data to close the current session and delete the saved copy, reader marks and optional search
        history from this browser. This leaves original files, previously saved downloads and clipboard contents
        untouched.
      </P>

      <H>Contact and privacy</H>
      <P>
        When you submit a contact form, your name, reply address, selected topic and message leave the browser.
        They are used to answer your request and prevent abuse. Network services can receive connection information
        such as your IP address. Never include private messages, archives or passwords.
      </P>
      <P>
        Correspondence may remain in the support inbox and related records after you clear this browser. Contact
        the developer to ask about access, correction or deletion. Include only the email and date needed to locate
        your request.
      </P>
      <button className="btn btn-outline" onClick={() => setScreen("contact")}>
        Contact the developer
      </button>
      <Support />
    </LegalShell>
  );
}

export function TermsView() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <LegalShell title="Terms & conditions" onBack={legalBack}>
      <Callout tone="brand" icon={<IconShield size={20} />} title="Read and share responsibly">
        Check that you have permission to handle an archive. Review the downloaded copy before sharing it with
        anyone.
      </Callout>

      <P>
        Effective 23 December 2026. These terms cover use of the reader and contact page. The project license
        governs reuse of the software.
      </P>
      <H>1. Your responsibility for imported content</H>
      <P>
        You are responsible for having the right or permission to access, process and export the conversations you
        import. Do not import archives you are not entitled to use. This tool processes what you give it and cannot
        judge your rights to it.
      </P>

      <H>2. Permitted use</H>
      <P>
        Use this reader to read, search, archive and export conversations you are authorized to handle. Respect the
        privacy of everyone in them.
      </P>

      <H>3. No affiliation</H>
      <P>
        This project is independent. It is not affiliated with, endorsed by, sponsored by or connected to WhatsApp
        LLC or Meta Platforms, Inc. “WhatsApp” is a trademark of its owner and is used here only to describe the
        export format being read.
      </P>

      <H>4. Limits caused by the export format</H>
      <UL
        items={[
          "Only information present in the export, or defensibly derived from it, is reconstructed. Nothing is fetched from WhatsApp.",
          "The reader cannot recover missing message text or infer read receipts, delivery states, reactions or original message identifiers absent from the export.",
          "The reader identifies omitted attachments separately from missing and ambiguous files. It cannot restore bytes that were left out.",
          "Playback of media depends on your browser's codec support. Opus/OGG, AMR, HEIC and some MP4 profiles may not play in every browser.",
        ]}
      />

      <H>5. No warranty of recovery</H>
      <P>
        There is no guarantee that missing, incomplete or malformed content can be reconstructed. The reader flags
        ambiguous dates for review. Check records against the source before relying on them.
      </P>

      <H>6. Compatibility</H>
      <P>
        The application targets current stable versions of Chromium-based browsers, Firefox and Safari on desktop
        and mobile. Behavior in older browsers is not guaranteed.
      </P>

      <H>7. Contact and acceptable use</H>
      <P>
        Send genuine requests only. Do not submit spam, credentials, private conversations or other people’s
        personal information. Contact details are used to handle requests as described in the privacy policy.
      </P>
      <H>8. License</H>
      <P>
        The MIT License covers the project code. See LICENSE in the source package. The license grants no rights to
        private chats.
      </P>
      <button className="btn btn-outline" onClick={() => setScreen("permissions")}>
        Read permissions
      </button>
    </LegalShell>
  );
}

export function AboutView() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <LegalShell title="About & licenses" onBack={legalBack}>
      <Callout tone="brand" icon={<IconCode size={20} />} title="WhatsApp Export Reconstructor">
        Version {version} · Free, open source and independent of WhatsApp and Meta.
      </Callout>
      <H>What this reader can verify</H>
      <P>
        Open a WhatsApp ZIP or TXT export to read messages, find linked files and save a copy. All processing
        happens in your browser. Synthetic tests cover Android, iPhone and Web export patterns. A source export may
        omit messages, attachments or dates. Compare the reconstruction with your original if accuracy matters.
      </P>
      <H>
        Designed and developed by <Developer label="Ubaid Ahmad" />
      </H>
      <p>Visit the developer’s portfolio or get in touch for help with the reader.</p>
      <button className="btn btn-outline" onClick={() => setScreen("contact")}>
        Get support
      </button>
      <H>Support</H>
      <Support />
      <Divider />
      <H>Dependencies</H>
      <KeyValue
        items={[
          ["React 19.2.6", "MIT"],
          ["@noble/hashes 1.8.0", "MIT"],
          ["JSZip 3.10.2", "MIT or GPL-3.0 (used under MIT)"],
          ["Zustand 5.1.0", "MIT"],
          ["Tailwind CSS 4.1.17", "MIT"],
          ["Vite 7.3.8", "MIT"],
          ["TypeScript 5.9.3", "Apache-2.0"],
          ["Vitest 4.1.12", "MIT"],
        ]}
      />
      <p className="mt-2 text-[12px] text-[var(--text-3)]">
        Font Awesome Free Solid by Fonticons, Inc. (SIL OFL 1.1).
      </p>

      <H>Fonts</H>
      <p className="text-[12px] text-[var(--text-3)]">
        Figtree Variable and Noto Naskh Arabic are bundled under the SIL Open Font License 1.1. The print view uses
        local fonts and system fallback for emoji. Standalone HTML and SVG use the viewer’s fonts.
      </p>

      <H>Project license</H>
      <P>
        Copying or duplicating without permission is strictly prohibited. The MIT license grants permission to
        copy, modify and distribute the software when you keep the copyright and license notices in copies or
        substantial portions. Private conversations and attachments require separate permission.
      </P>
      <P>
        Copyright © 2026 WhatsApp Export Reconstructor contributors. The MIT License is included in the source
        package.
      </P>
      <p className="mt-3 flex flex-wrap gap-3">
        <a className="btn btn-outline" href="./THIRD_PARTY_NOTICES.txt" download>
          Third-party notices
        </a>
      </p>
      <Divider />
      <button type="button" className="btn btn-outline" onClick={() => setScreen("landing")}>
        Back to import
      </button>
    </LegalShell>
  );
}
