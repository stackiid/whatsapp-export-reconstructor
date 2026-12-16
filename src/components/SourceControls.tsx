import { useRef, useState } from "react";
import { useApp, type ArchiveRecord } from "@/store";
import { Sheet } from "./ui";

export function CompanionPicker({ id }: { id: string }) {
  const input = useRef<HTMLInputElement>(null);
  const attach = useApp((s) => s.attachCompanions);
  const count = useApp((s) => s.companionsByArchive[id]?.length ?? 0);
  const file = useApp((s) => s.fileByArchive[id]);
  const loose = useApp((s) => s.inventoriesByArchive[id]?.validZip === false);
  if (!file || !loose) return null;
  return (
    <div className="space-y-2">
      <input type="file" hidden ref={input} multiple data-testid="companions" aria-label={`Companion files for ${file.name}`}
        accept="image/*,video/*,audio/*,.opus,.ogg,.amr,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rtf,.vcf,.csv,.epub"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void attach(id, files);
        }} />
      <button type="button" className="btn btn-outline btn-sm" onClick={() => input.current?.click()}>
        {count ? `Replace companion files (${count})` : "Choose companion files"}
      </button>
      <p className="hint break-words">For {file.name} only. Select all its photos, voice notes or documents together. These files stay in this tab. Reopening a saved TXT requires choosing them again.</p>
    </div>
  );
}

function shortId(id: string) {
  return id.startsWith("a-") && id.length === 66 ? id.slice(2, 10) : id.slice(-8);
}

export function SourceControls({ source, onRemove }: { source: ArchiveRecord; onRemove: (id: string) => void }) {
  const saved = useApp((s) => s.persistedArchiveId);
  const savedName = useApp((s) => s.savedFileName);
  const busy = useApp((s) => s.storageBusy || s.importing || !s.storagePreferenceReady);
  const save = useApp((s) => s.saveOnDevice);
  const [action, setAction] = useState<"save" | "replace" | "remove" | null>(null);
  const same = source.id === saved;
  const saving = action !== "remove";
  const title = action === "remove" ? "Remove this source?" : action === "replace" ? "Replace saved copy?" : "Save on this device?";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {same ? <span className="tag tag-ok">Saved on this device</span> : (
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setAction(saved ? "replace" : "save")}>
          {saved ? "Replace saved copy" : "Save on this device"}
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setAction("remove")} aria-label={`Remove ${source.fileName} from this session`}>
        Remove
      </button>
      <Sheet open={action !== null} onClose={() => setAction(null)} title={title} size="sm" footer={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setAction(null)}>Cancel</button>
          <button type="button" disabled={busy} className={saving ? "btn btn-primary" : "btn btn-danger"} onClick={() => {
            if (saving) void save(source.id, action === "replace" ? saved : null);
            else onRemove(source.id);
            setAction(null);
          }}>{saving ? action === "replace" ? "Confirm replacement" : "Confirm save" : "Confirm removal"}</button>
        </div>
      }>
        <div className="space-y-3 break-words text-[14px]">
          <p className="font-semibold">{source.fileName} · {shortId(source.id)}</p>
          {saving ? (
            <>
              {action === "replace" && saved ? <p>This replaces {savedName} · {shortId(saved)} and its saved reader marks. Any open chats stay in this tab.</p> : null}
              <p>{/\.txt$/i.test(source.fileName) ? "Only the TXT reopens. Choose loose attachments again after reloading." : "The original ZIP reopens with all its included attachments."} Applied review settings, reader marks and positions for this source are saved too. Optional search history covers all open chats.</p>
              <p>The app does not encrypt browser storage. Anyone using this profile can read it. The browser may clear it.</p>
            </>
          ) : (
            <p>{same ? "This removes the open source, its saved copy, saved marks and optional search history." : "This removes the source, its attachments and its marks from this tab. Any other saved copy stays on this device."} Your original file stays where it is.</p>
          )}
        </div>
      </Sheet>
    </div>
  );
}

export function DeleteSavedCopy() {
  const [open, setOpen] = useState(false);
  const name = useApp((s) => s.savedFileName);
  const remove = useApp((s) => s.deleteStoredArchive);
  const busy = useApp((s) => s.storageBusy);
  if (!name) return null;
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)} disabled={busy}>Delete saved copy</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Delete saved copy?" size="sm" footer={
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={() => { setOpen(false); void remove(); }}>Confirm deletion</button>
        </div>
      }>
        <p className="break-words">Delete {name}, its saved marks and search history from browser storage. Open conversations and original files stay available.</p>
      </Sheet>
    </>
  );
}
