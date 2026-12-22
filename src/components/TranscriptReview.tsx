import { LinkedText } from "./LinkedText";
import { useMemo, useState } from "react";
import { dateComparison } from "@/core/calendar";
import { sourceReview } from "@/core/parser";
import type { ChatDocument, ChatMessage } from "@/core/types";
import { recoverMarks } from "@/core/review";
import { useApp } from "@/store";

function lines(a: number, b: number) { return a === b ? `Line ${a}` : `Lines ${a}–${b}`; }

export function OriginalLines({ doc, message }: { doc: ChatDocument; message: ChatMessage }) {
  const review = sourceReview(doc);
  const [open, setOpen] = useState(false);
  const name = useApp(s => s.archives.find(a => a.id === doc.sourceArchiveId)?.fileName);
  return (
    <details onToggle={e => setOpen(e.currentTarget.open)} className="text-[14px]">
      <summary className="cursor-pointer py-2 font-semibold">Original text · {lines(message.sourceLineStart,message.sourceLineEnd)}</summary>
      {open ? <>
        <p className="hint break-all">{name} · {doc.importSummary.sourceFilePath}</p>
        <p className="hint">Date {message.dateState}{message.marker ? ` · ${message.marker} marker` : ""}</p>
        <pre dir="auto" className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--surface-2)] p-3 font-sans">
          <LinkedText text={review?.lines.slice(message.sourceLineStart - 1, message.sourceLineEnd).join("\n") ?? "Reopen the original file to see these lines."} />
        </pre>
        {message.diagnostics.map((item,i) => <p className="hint" key={i}>{item}</p>)}
      </> : null}
    </details>
  );
}

export function TranscriptReview({ doc }: { doc: ChatDocument }) {
  const source = sourceReview(doc);
  const [index,setIndex] = useState(0);
  const [block,setBlock] = useState(0);
  const held = useApp(s => s.heldMarks[doc.id]);
  const reviewMarks = useApp(s => s.reviewMarks);
  const unresolved = useMemo(() => doc.messages.filter(m => !m.timestampIso), [doc]);
  const pos = Math.min(index,unresolved.length-1);
  const current = unresolved[pos];
  const choices = current ? dateComparison(current.rawTimestamp) : [];
  const item = source?.unparsed[block];
  const candidates = held ? recoverMarks(doc,held) : undefined;
  if (!held && !current && !item && !source?.separators.length) return null;
  return <div className="space-y-3 text-[14px]">
    {held && candidates ? <div className="space-y-2 rounded-xl border border-[var(--line)] p-3">
      <strong>Check earlier reader marks</strong>
      <p>These marks have missing or changed line ranges. They are on hold. Check the matching records before restoring them. Unmatched marks will be discarded when you choose.</p>
      <ul className="max-h-40 overflow-auto">
        {[...new Set([...candidates.bookmarks,...candidates.pins,...candidates.favorites,...(candidates.readingPosition ? [candidates.readingPosition] : [])])].map(id => {
          const m = doc.messages[Number(id.split("-")[1])];
          return <li key={id}>{lines(m.sourceLineStart,m.sourceLineEnd)} · {m.body.slice(0,80) || m.type}</li>;
        })}
      </ul>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => reviewMarks(doc.id,true)}>Restore matching marks</button>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => reviewMarks(doc.id,false)}>Discard earlier marks</button>
    </div> : null}
    {current ? <div className="space-y-2 rounded-xl bg-[var(--surface-2)] p-3">
      <h4 className="font-semibold">{current.dateState === "uncertain" ? "Compare dates" : "Check timestamp"} · {pos+1} of {unresolved.length}</h4>
      <div className="break-words tabular-nums" aria-live="polite">
        <p>{lines(current.sourceLineStart,current.sourceLineEnd)} · {current.rawTimestamp}</p>
        {current.dateState === "uncertain" ? choices.map(c =>
          <p key={c.order}><strong>{c.order.slice(0,5)}</strong> · {c.label}</p>
        ) : <p>{current.diagnostics.find(d => /impossible|invalid|out of range|not a valid/.test(d)) ?? "Check the date and clock in the source."}</p>}
      </div>
      <p className="hint">Read in source order now. Calendar totals, date searches and date-range exports exclude unresolved records.</p>
      {unresolved.length > 1 ? <div className="flex flex-wrap gap-1">
        <button type="button" className="btn btn-outline btn-sm" disabled={!pos} onClick={() => setIndex(pos-1)}>Previous date</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={pos+1 >= unresolved.length} onClick={() => setIndex(pos+1)}>Next date</button>
      </div> : null}
    </div> : null}
    {item && source ? <div className="space-y-2 rounded-xl border border-[var(--line)] p-3">
      <strong>Unparsed text · {block+1} of {source.unparsed.length}</strong>
      <p>{lines(item.sourceLineStart,item.sourceLineEnd)} · {item.reason}</p>
      <pre dir="auto" className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-sans">{item.text}</pre>
      {source.unparsed.length > 1 ? <div className="flex flex-wrap gap-1">
        <button className="btn btn-outline btn-sm" type="button" disabled={!block} onClick={() => setBlock(block-1)}>Previous block</button>
        <button className="btn btn-outline btn-sm" type="button" disabled={block+1 === source.unparsed.length} onClick={() => setBlock(block+1)}>Next block</button>
      </div> : null}
    </div> : null}
    {source?.separators.map(s => <p className="hint" key={s.sourceLineStart}>{lines(s.sourceLineStart,s.sourceLineEnd)} · {s.reason}</p>)}
  </div>;
}
