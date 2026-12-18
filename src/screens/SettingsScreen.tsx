import { CompanionPicker, DeleteSavedCopy, SourceControls } from "@/components/SourceControls";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp, type Appearance, type Theme } from "@/store";
import { registry } from "@/core/resources";
import { formatBytes } from "@/core/archive";
import { readStorageUsage, type StorageUsage } from "@/core/workspace";
import { IconAlert, IconArrowLeft, IconCheck, IconCode, IconLock, IconShield, IconTrash } from "@/components/icons";
import { Callout, Divider, KeyValue, Segmented, Sheet, Stat } from "@/components/ui";

function SettingsHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-[6px] safe-top">
      <div className="mx-auto flex max-w-[880px] items-center gap-2 px-3 py-2.5">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <IconArrowLeft />
        </button>
        <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
          {title}
        </h1>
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
      <button type="button" disabled={busy} className="btn btn-danger btn-sm" onClick={() => setConfirmClear(true)}>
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
          This closes every chat, releases the attachment cache and deletes the saved copy, reader marks, search history and storage preferences. The original files on your device stay where they are.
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
      <SettingsHeader title="Storage on this device" onBack={() => setScreen(previous === "settings" ? "settings" : "landing")} />
      <div className="mx-auto max-w-[740px] space-y-4 px-4 py-5">
        <section className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-[20px]"><IconLock size={20} /> Saved in this browser</h2>
          {!ready ? <p role="status">Checking saved files…</p> : saved ? (
            <>
              <div className="rounded-2xl bg-[var(--brand-soft)] p-4 text-[var(--brand-ink)]">
                <p className="font-semibold" dir="auto">{saved}</p>
                <p className="text-[14px]">{bytes != null && <span>{bytes >= 1024 && formatBytes(bytes) + " · "}{bytes.toLocaleString()} bytes · </span>}
                  {/\.txt$/i.test(saved) ? "TXT only. Loose attachments are excluded." : "ZIP including its contents."}</p>
              </div>
              <p>Reader marks, reading position and review choices for this file can also be saved here. The app does not encrypt this copy. Anyone using this browser profile may open it.</p>
              <div className="flex flex-wrap gap-2">
                {!open.some((a) => a.id === id) && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void restore()}>Open saved copy</button>}
                <DeleteSavedCopy />
              </div>
            </>
          ) : <p>{!available || note?.startsWith("Stored archive status") ? "No saved file could be confirmed." : "No saved copy. Files open in memory by default."}</p>}
          {note && !note.startsWith("Saved the ") && <p role="status" className="hint">{note}</p>}
          <StorageUsagePanel key={id ?? "none"} />
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="text-[20px]">Search history</h2>
          <p>{remember ? `${history} recent searches across open chats. ${saved ? "Stored with the saved copy." : "Only in this tab."}` : "Off. Search terms are not saved."}</p>
          {history > 0 && <button type="button" disabled={busy} className="btn btn-outline" onClick={clearHistory}>Clear search history</button>}
        </section>
        <section className="card space-y-3 p-5">
          <h2 className="text-[20px]">Open in this tab</h2>
          {open.length ? <ul>{open.map((a) => <li className="flex flex-wrap justify-between gap-x-4 py-1" key={a.id}>
            <bdi>{a.fileName}</bdi><span className="hint">{formatBytes(a.fileSize)} · {a.id === id ? "Also saved" : "Memory only"}</span>
          </li>)}</ul> : <p>No files open.</p>}
          <p className="hint">Deleting a saved copy leaves open chats in memory. Clear all data closes them and removes the saved file, marks, history and storage preference. Original files stay on your device.</p>
          <ClearData />
        </section>
      </div>
    </div>
  );
}

export default function SettingsScreen() {
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  const appearance = useApp((s) => s.appearance);
  const setAppearance = useApp((s) => s.setAppearance);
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
      <SettingsHeader title="Settings & privacy" onBack={() => setScreen(useApp.getState().failure ? "importing" : conversations.length > 0 ? "conversation" : "landing")} />
      <main className="mx-auto max-w-[880px] space-y-4 px-3 py-4">
        <section className="card p-4">
          <span className="label">Appearance</span>
          <div className="grid gap-3 sm:grid-cols-2">
            <Segmented
              label="Theme"
              value={theme}
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
              onChange={(value) => setTheme(value as Theme)}
            />
            <Segmented
              label="Presentation"
              value={appearance}
              options={[
                { value: "faithful", label: "WhatsApp-faithful" },
                { value: "modern", label: "Modern" },
              ]}
              onChange={(value) => setAppearance(value as Appearance)}
            />
          </div>
          <p className="hint mt-2">
            Both presentations read the same normalized records. Changing appearance never edits message content, timestamps or attachment status.
          </p>
        </section>

        <section className="card p-4">
          <span className="label">Processing & storage</span>
          <div className="mt-3 space-y-3">
            <Callout tone={saved ? "warn" : "brand"} icon={saved ? <IconAlert size={20} /> : <IconLock size={20} />}>
              <p className="break-words font-semibold">{saved ? `Saved on this device · ${saved}` : "Memory only (default)"}</p>
              <p>Opening another chat leaves the saved copy unchanged. You can save one ZIP with its contents or one TXT without loose attachments. The app does not encrypt browser storage. The browser may clear it.</p>
            </Callout>
            {source ? (
              <>
                <p className="break-words text-[14px] font-semibold">Open · {source.fileName}</p>
                <SourceControls source={source} onRemove={remove} />
                <CompanionPicker id={source.id} />
              </>
            ) : null}
            <p className="hint">Saving includes reader marks and positions for that source. If enabled, search history covers all open chats. Delete saved copy keeps open chats in memory.</p>
            {storageNote ? <p role="status" className="hint">{storageNote}</p> : null}
            <StorageUsagePanel />
            <div className="flex flex-wrap gap-2">
              <DeleteSavedCopy />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("storage")}>View storage</button>
              <ClearData />
            </div>
          </div>
        </section>

        {doc && doc.participants.length > 0 ? (
          <section className="card p-4">
            <span className="label">Message alignment</span>
            <p className="hint mb-2">
              Exports do not record which participant is you. Pick a name to align those messages to the right; this is a display choice only.
            </p>
            <div className="flex flex-wrap gap-2">
              {doc.participants.map((p) => (
                <button key={p.id} type="button" className={cn("chip", meId === p.id && "chip-on")} aria-pressed={meId === p.id} onClick={() => setMe(meId === p.id ? undefined : p.id)}>
                  {meId === p.id ? <IconCheck size={16} /> : null} {p.displayName}
                </button>
              ))}
              <button type="button" className="chip" onClick={() => setMe(undefined)} aria-pressed={meId === undefined}>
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
            <NumberField label="Max archive size (MiB)" value={limits.maxArchiveBytes / 1048576} min={10} max={4096} onChange={(v) => setLimits({ maxArchiveBytes: Math.round(v * 1048576) })} />
            <NumberField label="Max entries" value={limits.maxEntries} min={100} max={200000} step={500} onChange={(v) => setLimits({ maxEntries: Math.round(v) })} />
            <NumberField label="Max nesting depth" value={limits.maxNestingDepth} min={1} max={6} onChange={(v) => setLimits({ maxNestingDepth: Math.round(v) })} />
            <NumberField label="Max per-file size (MiB)" value={limits.maxEntryUncompressedBytes / 1048576} min={10} max={4096} onChange={(v) => setLimits({ maxEntryUncompressedBytes: Math.round(v * 1048576) })} />
            <NumberField label="Max total uncompressed (MiB)" value={limits.maxTotalUncompressedBytes / 1048576} min={100} max={8192} step={100} onChange={(v) => setLimits({ maxTotalUncompressedBytes: Math.round(v * 1048576) })} />
            <NumberField label="Max compression ratio" value={limits.maxCompressionRatio} min={10} max={2000} step={10} onChange={(v) => setLimits({ maxCompressionRatio: Math.round(v) })} />
            <NumberField label="Max text file size (MiB)" value={limits.maxTextBytes / 1048576} min={4} max={512} onChange={(v) => setLimits({ maxTextBytes: Math.round(v * 1048576) })} />
          </div>
          <p className="hint mt-2">
            The default archive cap is 64 MiB. SHA-256 duplicate detection also stops at 64 MiB, so raising the archive limit does not raise the hashing limit. Path traversal, absolute paths, decompression bombs, duplicate names and active content (HTML/SVG/script) are checked regardless of these numbers.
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
          <p className="hint mt-2">Media is extracted on demand and cached until you clear the session. Revoking releases every object URL immediately.</p>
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
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setScreen("landing")}>Open another ZIP or TXT</button>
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

function LegalShell({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div>
      <SettingsHeader title={title} onBack={onBack} />
      <main className="mx-auto max-w-[760px] space-y-4 px-4 py-5 text-[14px] leading-[1.62] text-[var(--text-2)]">
        <h1 className="text-[clamp(1.75rem,4.4vw,2.5rem)] text-[var(--text)]">{title}</h1>
        {children}
      </main>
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

export function PrivacyView() {
  const setScreen = useApp((s) => s.setScreen);
  const storageMode = useApp((s) => s.storageMode);
  return (
    <LegalShell title="Privacy policy" onBack={() => setScreen(useApp.getState().previousScreen === "landing" ? "landing" : "settings")}>
      <Callout tone="brand" icon={<IconShield size={20} />} title="This policy describes what the code actually does">
        It is written from the implementation, not from a template. Current storage mode on this device:{" "}
        <span className="font-semibold">{storageMode === "memory" ? "memory only" : "IndexedDB opt-in enabled"}</span>.
      </Callout>

      <H>What this application does with your data</H>
      <UL
        items={[
          "The archive you select is read with the browser File API and processed inside this tab. There is no upload endpoint, no server function and no remote processing of chat content.",
          "Text is decoded locally, parsed into records, and rendered. Media bytes are extracted on demand, wrapped in temporary object URLs, and displayed by your browser.",
          "Search runs against an in-memory index built from the parsed records. Queries never leave the tab.",
          "The app generates downloads locally. Print / Save as PDF opens the browser print dialog. Check the destination, headers and footers before saving.",
          "Duplicate detection uses Web Crypto for sources up to 64 MiB. The app calculates download checksums locally in small blocks. A checksum identifies file bytes and cannot establish who wrote the conversation.",
        ]}
      />

      <H>Network requests</H>
      <UL
        items={[
          "The application source contains no configured chat-upload endpoint, remote processing integration, analytics or telemetry client. Static source inspection does not prove runtime network behavior.",
          "The app is designed to process chat content locally. A real-browser network audit must be completed for the production build before claiming that no unexpected request occurs.",
          "Selecting Source code requests a ZIP of the application from this site. It contains project files only. No chat file is sent with that request.",
          "Figtree, Noto Naskh Arabic and Font Awesome Free icons are bundled with the app. No remote font service is required.",
        ]}
      />

      <H>Cookies, storage and analytics</H>
      <UL
        items={[
          "No cookies are set. No analytics, telemetry, crash reporting or advertising library is included.",
          "By default the session is memory-only: parsed records and object URLs live for the lifetime of the tab and disappear on reload or close.",
          "Save on this device stores one ZIP or TXT in IndexedDB with reader marks and positions for that source. Replacing a saved copy requires confirmation. Loose companion files stay in memory and must be selected again after reload.",
          "Optional search history covers all open chats. The app does not encrypt browser storage. Anyone who uses this profile can read it and the browser may clear it.",
          "Records you mark for text removal in redacted exports are never stored; they exist for the current session only.",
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
        Use Clear all data to close the current session and delete the saved copy, reader marks and optional search history from this browser. Your original files remain on your device.
      </P>

      <H>Contact</H>
      <P>
        <span className="font-semibold text-[var(--warn)]">Placeholder for maintainer review:</span> no maintainer identity, postal address or contact
        e-mail has been supplied for this project, so none is published here. Contact details should be added through the public repository's issue
        tracker before release, and this section reviewed by the maintainer.
      </P>
      <Divider />
      <p className="text-[12px] text-[var(--text-3)]">
        No claim of legal compliance (GDPR, CCPA or otherwise) is made here; this document is a factual description of implemented behavior and is
        flagged for maintainer and legal review before public release.
      </p>
    </LegalShell>
  );
}

export function TermsView() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <LegalShell title="Terms & conditions" onBack={() => setScreen(useApp.getState().previousScreen === "landing" ? "landing" : "settings")}>
      <Callout tone="warn" icon={<IconAlert size={20} />} title="Flagged for maintainer and legal review">
        No legal entity, jurisdiction or maintainer identity has been supplied. Those placeholders must be filled in before public release.
      </Callout>

      <H>1. Your responsibility for imported content</H>
      <P>
        You are responsible for having the right or permission to access, process and export the conversations you import. Do not import archives you
        are not entitled to use. This tool processes what you give it and cannot judge your rights to it.
      </P>

      <H>2. Permitted use</H>
      <P>Personal, lawful use: reading, searching, archiving and exporting conversations you are a party to or are authorized to handle.</P>

      <H>3. No affiliation</H>
      <P>
        This project is independent. It is not affiliated with, endorsed by, sponsored by or connected to WhatsApp LLC or Meta Platforms, Inc.
        “WhatsApp” is a trademark of its owner and is used here only to describe the export format being read.
      </P>

      <H>4. Limits caused by the export format</H>
      <UL
        items={[
          "Only information present in the export, or defensibly derived from it, is reconstructed. Nothing is fetched from WhatsApp.",
          "Deleted messages, reactions, read receipts, delivery states, original message identifiers and chat backgrounds are not contained in exports and are therefore never shown.",
          "Attachments referenced as “omitted” cannot be recovered; they are reported missing.",
          "Playback of media depends on your browser's codec support. Opus/OGG, AMR, HEIC and some MP4 profiles may not play in every browser.",
        ]}
      />

      <H>5. No warranty of recovery</H>
      <P>
        There is no guarantee that missing, incomplete or malformed content can be reconstructed. Ambiguous data (for example an undecidable date
        convention) is surfaced to you rather than silently corrected.
      </P>

      <H>6. Compatibility</H>
      <P>
        The application targets current stable versions of Chromium-based browsers, Firefox and Safari on desktop and mobile. Behavior in older
        browsers is not guaranteed.
      </P>

      <H>7. License</H>
      <P>The source code is released under the MIT License; see the About screen and the LICENSE file in the repository.</P>
    </LegalShell>
  );
}

export function AboutView() {
  const setScreen = useApp((s) => s.setScreen);
  return (
    <LegalShell title="About & licenses" onBack={() => setScreen(useApp.getState().previousScreen === "landing" ? "landing" : "settings")}>
      <P>
        <span className="font-semibold text-[var(--text)]">WhatsApp Export Reconstructor</span> is a frontend-only reader that rebuilds WhatsApp chat
        exports into a navigable conversation: direct and group chats, multiline bodies, system events, and media matched to the messages that
        reference them.
      </P>

      <H>Architecture</H>
      <UL
        items={[
          "Core domain layer (archive, decoding, detection, tokenizer, parser, association, search, export) has no React dependency.",
          "Feature screens sit on top of a normalized document model (schema v3) that both presentations and every export format read from.",
          "Media is referenced by entry id and extracted lazily through a resource registry that revokes object URLs when the session is cleared.",
        ]}
      />

      <H>Verification status</H>
      <Callout tone="warn" icon={<IconAlert size={20} />} title="Honest coverage statement">
        The reference archive supplied for parser verification (<span className="font-semibold">Chats.zip</span>) was not present in this build
        environment, so no claim is made that a specific real-world corpus has been parsed here. The parser implements the documented Android and iOS
        export shapes, reports confidence and evidence for every decision, and flags anything it cannot decide. Verification against your own exports
        is the next step, and results are recorded in the compatibility matrix in the repository docs.
      </Callout>

      <H>Dependencies</H>
      <KeyValue
        items={[
          ["React 19.2.6", "MIT"],
          ["@noble/hashes 1.8.0", "MIT"],
          ["JSZip 3.10.2", "MIT or GPL-3.0 (used under MIT)"],
          ["Zustand 5.1.0", "MIT"],
          ["Tailwind CSS 4.1.17", "MIT"],
          ["Vite 7.3.2", "MIT"],
          ["TypeScript 5.9.3", "Apache-2.0"],
          ["Vitest 4.1.12", "MIT"],
        ]}
      />
      <p className="mt-2 text-[12px] text-[var(--text-3)]">
        Font Awesome Free SVG icons by Fonticons, Inc. (CC BY 4.0). The rendering code is MIT licensed.
      </p>

      <H>Fonts</H>
      <p className="text-[12px] text-[var(--text-3)]">Figtree Variable and Noto Naskh Arabic are bundled under the SIL Open Font License 1.1. The print view uses local fonts and system fallback for emoji. Standalone HTML and SVG use the viewer’s fonts.</p>

      <H>Project license</H>
      <P>MIT. A copy is included in the repository as LICENSE.</P>

      <H>Maintainer</H>
      <P>
        <span className="font-semibold text-[var(--warn)]">Placeholder:</span> no maintainer identity, repository URL or production domain has been
        supplied yet. The sitemap, canonical URL and social preview must be updated once the real deployment origin is known.
      </P>
      <Divider />
      <button type="button" className="btn btn-outline" onClick={() => setScreen("landing")}>
        Back to import
      </button>
    </LegalShell>
  );
}
