import { participantKey } from "./search";
/**
 * Deterministic conversation analytics.
 *
 * Every number here is a count or sum over records present in the imported
 * export. Nothing is inferred about intent, personality, relationships,
 * emotion or importance, and message volume is not a measure of any of those.
 * Timestamps are the wall-clock values written in the export (no timezone), so
 * hour/weekday buckets describe the exported clock, not necessarily the
 * reader's local time.
 */

import type { AttachmentCategory, ChatDocument, MessageType } from "./types";

export const WEEKDAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export interface CountRow {
  key: string;
  count: number;
}

export interface ParticipantRow {
  id: string;
  name: string;
  messages: number;
  /** Share of all sender-attributed, non-system records in scope (0..1). */
  share: number;
  firstObserved?: string;
  lastObserved?: string;
  activeDays: number;
}

export interface MediaRow {
  category: AttachmentCategory;
  matched: number;
  omitted: number;
  missing: number;
  ambiguous: number;
  unsupported: number;
  total: number;
}

export interface TrendSeries {
  participantId: string;
  name: string;
  byMonth: CountRow[];
}

export interface AnalyticsResult {
  scope: { conversations: number; sourceFiles: string[] };
  overview: {
    totalRecords: number;
    messageRecords: number;
    systemEvents: number;
    participants: number;
    conversations: number;
    attachments: number;
    firstObserved?: string;
    lastObserved?: string;
    datedRecords: number;
    undatedRecords: number;
    uncertainRecords: number;
    partialHistories: number;
    distinctDays: number;
    typeDistribution: CountRow[];
  };
  participants: ParticipantRow[];
  time: {
    byDay: CountRow[];
    byMonth: CountRow[];
    /** Monday first. Always 7 entries. */
    byWeekday: CountRow[];
    /** Always 24 entries, "00".."23". */
    byHour: CountRow[];
    busiest: { day: CountRow | null; month: CountRow | null; weekday: CountRow | null; hour: CountRow | null };
  };
  media: {
    byCategory: MediaRow[];
    totalMissing: number;
    totalOmitted: number;
    totalUnsupported: number;
    totalAmbiguous: number;
    knownBytes: number;
    /** Number of linked attachments whose size is known and included in knownBytes. */
    knownBytesFileCount: number;
  };
  group: {
    systemEvents: number;
    systemEventsWithNamedActor: number;
    /** Monthly message counts for the most active participants (at most 5). */
    participationTrend: TrendSeries[];
  };
  caveats: string[];
}

const pad = (n: number): string => String(n).padStart(2, "0");
const sortRows = (rows: CountRow[]): CountRow[] => rows.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

/** Highest count wins; ties go to the earliest key so output is deterministic. */
function busiest(rows: CountRow[]): CountRow | null {
  let best: CountRow | null = null;
  for (const row of rows) if (!best || row.count > best.count || (row.count === best.count && row.key < best.key)) best = row;
  return best;
}

function weekdayIndex(isoDate: string): number | null {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

const CATEGORIES: AttachmentCategory[] = ["image", "video", "audio", "document", "sticker", "other"];

export function computeAnalytics(docs: ChatDocument[]): AnalyticsResult {
  const typeCounts = new Map<MessageType, number>();
  const dayCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();
  const weekdayCounts = Array.from({ length: 7 }, () => 0);
  const hourCounts = Array.from({ length: 24 }, () => 0);
  const media = new Map<AttachmentCategory, MediaRow>(CATEGORIES.map((c) => [c, { category: c, matched: 0, omitted: 0, missing: 0, ambiguous: 0, unsupported: 0, total: 0 }]));
  const people = new Map<string, { name: string; messages: number; first?: string; last?: string; days: Set<string>; months: Map<string, number> }>();

  let totalRecords = 0;
  let systemEvents = 0;
  let namedActor = 0;
  let attachments = 0;
  let dated = 0, uncertainRecords=0;
  let first: string | undefined;
  let last: string | undefined;
  let knownBytes = 0;
  let knownBytesFiles = 0;
  let attributed = 0;
  let ambiguousDates = 0;
  let lowPrecision = 0;

  for (const [chatIndex,doc] of docs.entries()) {
    if (doc.detection.dateOrderAmbiguous) ambiguousDates += 1;
    for (const m of doc.messages) {
      totalRecords += 1;
      if (m.dateState==="uncertain") uncertainRecords++;
      typeCounts.set(m.type, (typeCounts.get(m.type) ?? 0) + 1);
      if (m.isSystemEvent) {
        systemEvents += 1;
        if (m.systemActor) namedActor += 1;
      }
      for (const a of m.attachments) {
        attachments += 1;
        const row = media.get(a.category) ?? media.get("other")!;
        row.total += 1;
        if (a.status === "matched" || a.entryId) {
          if (a.status === "matched") row.matched += 1;
          else row.unsupported += 1;
          if (typeof a.size === "number" && a.size >= 0) {
            knownBytes += a.size;
            knownBytesFiles += 1;
          }
        } else if (a.status === "omitted") row.omitted += 1;
        else if (a.status === "missing") row.missing += 1;
        else if (a.status === "ambiguous") row.ambiguous += 1;
        else row.unsupported += 1;
      }

      const iso = m.timestampIso;
      const day = iso ? iso.slice(0, 10) : undefined;
      if (iso && day) {
        dated += 1;
        if (m.timestampPrecision === "minute") lowPrecision += 1;
        if (first === undefined || iso < first) first = iso;
        if (last === undefined || iso > last) last = iso;
        dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
        const month = day.slice(0, 7);
        monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
        const wd = weekdayIndex(day);
        if (wd !== null) weekdayCounts[wd] += 1;
        const hour = Number(iso.slice(11, 13));
        if (Number.isInteger(hour) && hour >= 0 && hour <= 23) hourCounts[hour] += 1;
      }

      if (!m.isSystemEvent && m.senderId) {
        attributed += 1;
        const key=participantKey(doc.id,m.senderId);
        const name=m.senderName??m.senderId;
        const p = people.get(key) ?? { name: docs.length>1 ? name+" · "+(chatIndex+1)+". "+doc.title : name, messages: 0, days: new Set<string>(), months: new Map<string, number>() };
        p.messages += 1;
        if (iso && day) {
          if (p.first === undefined || iso < p.first) p.first = iso;
          if (p.last === undefined || iso > p.last) p.last = iso;
          p.days.add(day);
          const month = day.slice(0, 7);
          p.months.set(month, (p.months.get(month) ?? 0) + 1);
        }
        people.set(key, p);
      }
    }
  }

  const byDay = sortRows([...dayCounts].map(([key, count]) => ({ key, count })));
  const byMonth = sortRows([...monthCounts].map(([key, count]) => ({ key, count })));
  const byWeekday = WEEKDAY_LABELS.map((key, i) => ({ key, count: weekdayCounts[i] }));
  const byHour = hourCounts.map((count, h) => ({ key: pad(h), count }));

  const participantRows: ParticipantRow[] = [...people].map(([id, p]) => ({
    id,
    name: p.name,
    messages: p.messages,
    share: attributed > 0 ? p.messages / attributed : 0,
    firstObserved: p.first,
    lastObserved: p.last,
    activeDays: p.days.size,
  }));
  participantRows.sort((a, b) => b.messages - a.messages || (a.id < b.id ? -1 : 1));

  const trend: TrendSeries[] = participantRows.slice(0, 5).map((row) => ({
    participantId: row.id,
    name: row.name,
    byMonth: sortRows([...(people.get(row.id)?.months ?? [])].map(([key, count]) => ({ key, count }))),
  }));

  const mediaRows = [...media.values()];
  const undated = totalRecords - dated;

  const caveats: string[] = [
    "These figures count only the records present in the imported export. An export may be partial, trimmed or limited to the latest messages, so this is not a complete communication history.",
    "Message volume says nothing about importance, closeness, intent, sentiment or the quality of a relationship.",
    "Times are the wall-clock values written in the export, which carries no timezone. Hour and weekday buckets follow that written clock.",
  ];
  if (docs.some(doc => doc.historyScope === "partial")) caveats.push("This selection includes a known partial history.");
  if (undated > 0) caveats.push(`${undated.toLocaleString("en-US")} record(s) have no usable timestamp and are excluded from every time-based figure.`);
  if (ambiguousDates > 0) caveats.push(`${ambiguousDates} conversation(s) have an ambiguous day/month order. Unresolved records are excluded from date-based figures.`);
  if (dated > 0 && lowPrecision === dated) caveats.push("Timestamps in this export have minute precision only, so ordering within a minute follows file order.");
  const missing = mediaRows.reduce((s, r) => s + r.missing, 0);
  if (missing > 0) caveats.push(`${missing.toLocaleString("en-US")} referenced attachment(s) are missing from the archive, so media counts understate what was originally shared.`);
  if (knownBytesFiles < mediaRows.reduce((s, r) => s + r.matched + r.unsupported, 0)) caveats.push("Media byte totals include only linked files whose size is known.");

  return {
    scope: { conversations: docs.length, sourceFiles: docs.map((d) => d.importSummary.sourceFileName) },
    overview: {
      totalRecords,
      messageRecords: totalRecords - systemEvents,
      systemEvents,
      participants: people.size,
      conversations: docs.length,
      attachments,
      firstObserved: first,
      lastObserved: last,
      datedRecords: dated,
      undatedRecords: undated, uncertainRecords, partialHistories:docs.filter(d=>d.historyScope==="partial").length,
      distinctDays: byDay.length,
      typeDistribution: [...typeCounts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1)),
    },
    participants: participantRows,
    time: {
      byDay,
      byMonth,
      byWeekday,
      byHour,
      busiest: { day: busiest(byDay), month: busiest(byMonth), weekday: busiest(byWeekday.filter((r) => r.count > 0)), hour: busiest(byHour.filter((r) => r.count > 0)) },
    },
    media: {
      byCategory: mediaRows,
      totalMissing: missing,
      totalOmitted: mediaRows.reduce((n,r) => n+r.omitted,0),
      totalUnsupported: mediaRows.reduce((s, r) => s + r.unsupported, 0),
      totalAmbiguous: mediaRows.reduce((s, r) => s + r.ambiguous, 0),
      knownBytes,
      knownBytesFileCount: knownBytesFiles,
    },
    group: { systemEvents, systemEventsWithNamedActor: namedActor, participationTrend: trend },
    caveats,
  };
}

/** Plain-text/table rendition used as the accessible alternative to every chart. */
export function analyticsToText(result: AnalyticsResult): string {
  const lines: string[] = [];
  const o = result.overview;
  lines.push("CONVERSATION ANALYTICS (counts of records present in the export)");
  lines.push(`Conversations: ${o.conversations}; records: ${o.totalRecords} (messages ${o.messageRecords}, system events ${o.systemEvents}); participants: ${o.participants}; attachments: ${o.attachments}`);
  lines.push(`Observed range: ${o.firstObserved ?? "n/a"} to ${o.lastObserved ?? "n/a"}; distinct days: ${o.distinctDays}; undated records: ${o.undatedRecords}`);
  lines.push("", "Participants (messages, share of attributed messages):");
  for (const p of result.participants) lines.push(`  ${p.name}: ${p.messages} (${(p.share * 100).toFixed(1)}%), first ${p.firstObserved ?? "n/a"}, last ${p.lastObserved ?? "n/a"}, active days ${p.activeDays}`);
  lines.push("Uncertain dates excluded · "+o.uncertainRecords,"Partial histories · "+o.partialHistories);
  lines.push("", "By day", ...result.time.byDay.map(r=>r.key+" · "+r.count));
  lines.push("", "By weekday:", ...result.time.byWeekday.map((r) => `  ${r.key}: ${r.count}`));
  lines.push("", "By hour:", ...result.time.byHour.map((r) => `  ${r.key}:00 ${r.count}`));
  lines.push("", "By month:", ...result.time.byMonth.map((r) => `  ${r.key}: ${r.count}`));
  lines.push("", "Media (matched / omitted / missing / ambiguous / unsupported):", ...result.media.byCategory.map((r) => `  ${r.category}: ${r.matched} / ${r.omitted} / ${r.missing} / ${r.ambiguous} / ${r.unsupported}`));
  lines.push("", "Notes:", ...result.caveats.map((c) => `  - ${c}`));
  return lines.join("\n");
}
