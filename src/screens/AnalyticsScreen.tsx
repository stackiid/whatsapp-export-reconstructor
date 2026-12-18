import { useMemo, useState } from "react";
import { cn } from "@/utils/cn";
import { useActiveDoc, useApp } from "@/store";
import { analyticsToText, computeAnalytics, type AnalyticsResult, type CountRow } from "@/core/analytics";
import { formatBytes } from "@/core/archive";
import { downloadBlob } from "@/core/export/raster";
import { IconArrowLeft, IconChart, IconDownload } from "@/components/icons";
import { Callout, Segmented } from "@/components/ui";

const nf = new Intl.NumberFormat("en-US");

/**
 * Accessible bar chart: the SVG is exposed as one labelled image and every
 * value is available in a table next to it, so no information is chart-only.
 */
export function BarChart({ title, rows, unit = "records", labelEvery = 1 }: { title: string; rows: CountRow[]; unit?: string; labelEvery?: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const W = 640;
  const H = 180;
  const pad = { l: 8, r: 8, t: 10, b: 26 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const slot = rows.length > 0 ? innerW / rows.length : innerW;
  const top = rows.reduce<CountRow | null>((best, r) => (!best || r.count > best.count ? r : best), null);
  const summary = rows.length === 0 ? "no data" : `${rows.length} values, highest ${top?.key} with ${nf.format(top?.count ?? 0)} ${unit}`;
  return (
    <figure className="card p-4">
      <figcaption className="text-[14px] font-semibold">{title}</figcaption>
      {rows.length === 0 ? (
        <p className="mt-2 text-[12px] text-[var(--text-3)]">No timestamped records to chart.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 h-auto w-full" role="img" aria-label={`${title}. ${summary}. Full values are in the table below the chart.`}>
          {rows.map((row, i) => {
            const h = (row.count / max) * innerH;
            const x = pad.l + i * slot;
            return (
              <g key={row.key}>
                <rect x={x + slot * 0.12} y={pad.t + innerH - h} width={Math.max(1, slot * 0.76)} height={h} rx={2} fill="var(--brand)">
                  <title>{`${row.key}: ${nf.format(row.count)} ${unit}`}</title>
                </rect>
                {i % labelEvery === 0 ? (
                  <text x={x + slot / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--text-3)">
                    {row.key.length > 5 ? row.key.slice(0, 4) : row.key}
                  </text>
                ) : null}
              </g>
            );
          })}
          <line x1={pad.l} y1={pad.t + innerH} x2={W - pad.r} y2={pad.t + innerH} stroke="var(--line-strong)" />
        </svg>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-[12px] font-semibold text-[var(--brand-ink)]">Show values as a table</summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full text-left text-[12px]">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1 pr-3 font-semibold">
                  Period
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  {unit}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-[var(--line)]">
                  <th scope="row" className="py-1 pr-3 font-normal">
                    {r.key}
                  </th>
                  <td className="py-1 text-right tabular-nums">{nf.format(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const MAX_CALENDAR_MONTHS = 24;

export function ActivityCalendar({ byDay }: { byDay: CountRow[] }) {
  const months = useMemo(() => {
    const map = new Map<string, Map<number, number>>();
    for (const row of byDay) {
      const month = row.key.slice(0, 7);
      const day = Number(row.key.slice(8, 10));
      const m = map.get(month) ?? new Map<number, number>();
      m.set(day, row.count);
      map.set(month, m);
    }
    return [...map].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [byDay]);
  const max = Math.max(1, ...byDay.map((r) => r.count));
  const shown = months.slice(-MAX_CALENDAR_MONTHS);
  return (
    <figure className="card p-4">
      <figcaption className="text-[14px] font-semibold">Daily activity calendar</figcaption>
      {shown.length === 0 ? (
        <p className="mt-2 text-[12px] text-[var(--text-3)]">No timestamped records to show.</p>
      ) : (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map(([month, days]) => {
            const [y, mo] = month.split("-").map(Number);
            const lead = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7;
            const count = new Date(Date.UTC(y, mo, 0)).getUTCDate();
            const total = [...days.values()].reduce((n, v) => n + v, 0);
            return (
              <div key={month} role="img" aria-label={`${month}: ${nf.format(total)} records on ${days.size} active days. Daily values are in the table below.`}>
                <div className="mb-1 text-[12px] font-semibold text-[var(--text-2)]">{month}</div>
                <div className="grid grid-cols-7 gap-[3px]" aria-hidden="true">
                  {Array.from({ length: lead }, (_, i) => (
                    <span key={`b${i}`} />
                  ))}
                  {Array.from({ length: count }, (_, i) => {
                    const v = days.get(i + 1) ?? 0;
                    return (
                      <span
                        key={i}
                        title={`${month}-${String(i + 1).padStart(2, "0")}: ${nf.format(v)} records`}
                        className="aspect-square rounded-[var(--radius-sm)] border border-[var(--line)]"
                        style={{ background: v > 0 ? "var(--brand)" : "transparent", opacity: v > 0 ? 0.25 + 0.75 * (v / max) : 1 }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {months.length > MAX_CALENDAR_MONTHS ? <p className="mt-2 text-[12px] text-[var(--text-3)]">Showing the most recent {MAX_CALENDAR_MONTHS} months. The table lists every day.</p> : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-[12px] font-semibold text-[var(--brand-ink)]">Show every day as a table</summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full text-left text-[12px]">
            <caption className="sr-only">Records per day</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1 pr-3 font-semibold">
                  Date
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  Records
                </th>
              </tr>
            </thead>
            <tbody>
              {byDay.map((r) => (
                <tr key={r.key} className="border-t border-[var(--line)]">
                  <th scope="row" className="py-1 pr-3 font-normal">
                    {r.key}
                  </th>
                  <td className="py-1 text-right tabular-nums">{nf.format(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="panel px-3 py-2">
      <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-3)]">{label}</div>
      <div className="mt-0.5 text-[16px] font-semibold tabular-nums leading-tight" style={{ fontFamily: "var(--font-display)" }}>
        {value}
      </div>
      {note ? <div className="mt-0.5 text-[12px] text-[var(--text-3)]">{note}</div> : null}
    </div>
  );
}

export function AnalyticsReport({ result, showGroup }: { result: AnalyticsResult; showGroup: boolean }) {
  const o = result.overview;
  const peak = result.time.busiest;
  return (
    <div className="space-y-4">
      <Callout tone="warn" title="How to read these numbers">
        <ul className="list-disc space-y-1 pl-4">
          {result.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Callout>

      <section aria-labelledby="an-overview" className="space-y-2">
        <h2 id="an-overview" className="text-[14px] font-semibold">
          Overview
        </h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label="Records" value={nf.format(o.totalRecords)} note={`${nf.format(o.messageRecords)} messages, ${nf.format(o.systemEvents)} system events`} />
          <Stat label="Participants" value={nf.format(o.participants)} note="with at least one message" />
          <Stat label="Conversations" value={nf.format(o.conversations)} />
          <Stat label="Attachments referenced" value={nf.format(o.attachments)} />
          <Stat label="First observed" value={o.firstObserved ? o.firstObserved.slice(0, 10) : "n/a"} />
          <Stat label="Last observed" value={o.lastObserved ? o.lastObserved.slice(0, 10) : "n/a"} />
          <Stat label="Days with records" value={nf.format(o.distinctDays)} />
          <Stat label="Undated records" value={nf.format(o.undatedRecords)} note="excluded from time charts" />
        </div>
        <div className="card overflow-x-auto p-4">
          <h3 className="text-[14px] font-semibold">Record types</h3>
          <table className="mt-2 w-full text-left text-[12px]">
            <caption className="sr-only">Records by type</caption>
            <tbody>
              {o.typeDistribution.map((r) => (
                <tr key={r.key} className="border-t border-[var(--line)] first:border-0">
                  <th scope="row" className="py-1 pr-3 font-normal capitalize">
                    {r.key}
                  </th>
                  <td className="py-1 text-right tabular-nums">{nf.format(r.count)}</td>
                  <td className="w-1/2 py-1 pl-3" aria-hidden="true">
                    <div className="h-2 rounded-[var(--radius-sm)] bg-[var(--action)]" style={{ width: `${(r.count / Math.max(1, o.totalRecords)) * 100}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="an-people" className="space-y-2">
        <h2 id="an-people" className="text-[14px] font-semibold">
          Participants
        </h2>
        <div className="card overflow-x-auto p-4">
          <table className="w-full min-w-[520px] text-left text-[12px]">
            <caption className="sr-only">Messages per participant, as counts and share of attributed messages</caption>
            <thead>
              <tr className="text-[var(--text-3)]">
                <th scope="col" className="py-1 pr-3 font-semibold">Name as written</th>
                <th scope="col" className="py-1 text-right font-semibold">Messages</th>
                <th scope="col" className="py-1 text-right font-semibold">Share</th>
                <th scope="col" className="py-1 pl-3 font-semibold">First observed</th>
                <th scope="col" className="py-1 pl-3 font-semibold">Last observed</th>
                <th scope="col" className="py-1 text-right font-semibold">Active days</th>
              </tr>
            </thead>
            <tbody>
              {result.participants.map((p) => (
                <tr key={p.id} className="border-t border-[var(--line)]">
                  <th scope="row" className="py-1.5 pr-3 font-semibold">{p.name}</th>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(p.messages)}</td>
                  <td className="py-1.5 text-right tabular-nums">{(p.share * 100).toFixed(1)}%</td>
                  <td className="py-1.5 pl-3 tabular-nums">{p.firstObserved?.slice(0, 10) ?? "n/a"}</td>
                  <td className="py-1.5 pl-3 tabular-nums">{p.lastObserved?.slice(0, 10) ?? "n/a"}</td>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(p.activeDays)}</td>
                </tr>
              ))}
              {result.participants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-2 text-[var(--text-3)]">No sender names were present in the export.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="an-time" className="space-y-3">
        <h2 id="an-time" className="text-[14px] font-semibold">
          Time
        </h2>
        <p className="text-[12px] text-[var(--text-3)]">
          Busiest observed: day {peak.day ? `${peak.day.key} (${nf.format(peak.day.count)})` : "n/a"}, month {peak.month ? `${peak.month.key} (${nf.format(peak.month.count)})` : "n/a"}, weekday{" "}
          {peak.weekday ? `${peak.weekday.key} (${nf.format(peak.weekday.count)})` : "n/a"}, hour {peak.hour ? `${peak.hour.key}:00 (${nf.format(peak.hour.count)})` : "n/a"}. These describe the exported records only.
        </p>
        <BarChart title="Records by month (timeline)" rows={result.time.byMonth} labelEvery={Math.max(1, Math.ceil(result.time.byMonth.length / 12))} />
        <div className="grid gap-3 lg:grid-cols-2">
          <BarChart title="Records by weekday (Monday first)" rows={result.time.byWeekday.map((r) => ({ ...r, key: r.key.slice(0, 3) }))} />
          <BarChart title="Records by hour of the written clock" rows={result.time.byHour} labelEvery={3} />
        </div>
        <ActivityCalendar byDay={result.time.byDay} />
      </section>

      <section aria-labelledby="an-media" className="space-y-2">
        <h2 id="an-media" className="text-[14px] font-semibold">
          Media
        </h2>
        <div className="card overflow-x-auto p-4">
          <table className="w-full min-w-[420px] text-left text-[12px]">
            <caption className="sr-only">Attachment references by category and status</caption>
            <thead>
              <tr className="text-[var(--text-3)]">
                <th scope="col" className="py-1 pr-3 font-semibold">Category</th>
                <th scope="col" className="py-1 text-right font-semibold">Matched</th>
                <th scope="col" className="py-1 text-right font-semibold">Omitted</th>
                <th scope="col" className="py-1 text-right font-semibold">Missing</th>
                <th scope="col" className="py-1 text-right font-semibold">Ambiguous</th>
                <th scope="col" className="py-1 text-right font-semibold">Unsupported</th>
              </tr>
            </thead>
            <tbody>
              {result.media.byCategory.map((r) => (
                <tr key={r.category} className="border-t border-[var(--line)]">
                  <th scope="row" className="py-1.5 pr-3 font-normal capitalize">{r.category}</th>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(r.matched)}</td>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(r.omitted)}</td>
                  <td className={cn("py-1.5 text-right tabular-nums", r.missing > 0 && "text-[var(--warn)]")}>{nf.format(r.missing)}</td>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(r.ambiguous)}</td>
                  <td className="py-1.5 text-right tabular-nums">{nf.format(r.unsupported)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[12px] text-[var(--text-3)]">
            Known size of linked files: {formatBytes(result.media.knownBytes)} across {nf.format(result.media.knownBytesFileCount)} file(s) whose size is known.
          </p>
        </div>
      </section>

      {showGroup ? (
        <section aria-labelledby="an-group" className="space-y-2">
          <h2 id="an-group" className="text-[14px] font-semibold">
            Group activity
          </h2>
          <p className="text-[12px] text-[var(--text-3)]">
            {nf.format(result.group.systemEvents)} system event(s), {nf.format(result.group.systemEventsWithNamedActor)} with a named actor. Monthly counts for the most active participants:
          </p>
          <div className="card overflow-x-auto p-4">
            <table className="w-full text-left text-[12px]">
              <caption className="sr-only">Monthly messages for the most active participants</caption>
              <thead>
                <tr className="text-[var(--text-3)]">
                  <th scope="col" className="py-1 pr-3 font-semibold">Participant</th>
                  <th scope="col" className="py-1 font-semibold">Month: messages</th>
                </tr>
              </thead>
              <tbody>
                {result.group.participationTrend.map((t) => (
                  <tr key={t.participantId} className="border-t border-[var(--line)] align-top">
                    <th scope="row" className="py-1.5 pr-3 font-semibold">{t.name}</th>
                    <td className="py-1.5 tabular-nums">{t.byMonth.map((m) => `${m.key}: ${nf.format(m.count)}`).join("  ·  ") || "no dated messages"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function AnalyticsScreen() {
  const doc = useActiveDoc();
  const conversations = useApp((s) => s.conversations);
  const setScreen = useApp((s) => s.setScreen);
  const [scope, setScope] = useState<"active" | "all">("active");

  const docs = useMemo(() => (scope === "all" ? conversations : doc ? [doc] : []), [scope, conversations, doc]);
  const result = useMemo(() => computeAnalytics(docs), [docs]);

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <IconChart size={24} />
        <h1 className="mt-3 text-[20px]">Nothing to analyze yet</h1>
        <p className="mt-2 text-[14px] text-[var(--text-3)]">Import an export first. Analytics are computed from the reconstructed records only.</p>
        <button type="button" className="btn btn-primary mt-5" onClick={() => setScreen("landing")}>
          Go to import
        </button>
      </div>
    );
  }

  const saveText = () => downloadBlob(new Blob([analyticsToText(result)], { type: "text/plain;charset=utf-8" }), "conversation-analytics.txt");
  const saveJson = () => downloadBlob(new Blob([JSON.stringify(result, null, 2)], { type: "application/json;charset=utf-8" }), "conversation-analytics.json");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="z-20 flex-none border-b border-[var(--line)] bg-[var(--surface)] safe-top">
        <div className="mx-auto flex max-w-[1120px] items-center gap-2 px-3 py-2.5">
          <button type="button" className="icon-btn" onClick={() => setScreen("conversation")} aria-label="Back to conversation">
            <IconArrowLeft />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px]" style={{ fontFamily: "var(--font-display)" }}>
              Analytics
            </h1>
            <p className="truncate text-[12px] text-[var(--text-3)]">Counts from the imported records · computed on this device</p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={saveText}>
            <IconDownload size={16} /> TXT
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={saveJson}>
            <IconDownload size={16} /> JSON
          </button>
        </div>
      </header>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1120px] space-y-4 px-3 py-4">
          {conversations.length > 1 ? (
            <Segmented
              label="Scope"
              value={scope}
              options={[
                { value: "active", label: "This conversation" },
                { value: "all", label: `All ${conversations.length}` },
              ]}
              onChange={setScope}
            />
          ) : null}
          <AnalyticsReport result={result} showGroup={docs.some((d) => d.kind === "group" || d.participants.length > 2)} />
        </div>
      </div>
    </div>
  );
}
