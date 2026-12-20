import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { useMemo, useState } from "react";
import type { CountRow } from "@/core/analytics";

const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const format = (value: number) => value.toLocaleString();

/** Month navigation skips empty months. The table exposes all imported dates. */
export function ActivityCalendar({
  byDay,
  onDay,
  initialDay,
}: {
  byDay: CountRow[];
  onDay?: (day: string) => void;
  initialDay?: string;
}) {
  const { months, counts } = useMemo(
    () => ({
      months: [...new Set(byDay.map((r) => r.key.slice(0, 7)))].sort(),
      counts: new Map(byDay.map((r) => [r.key, r.count])),
    }),
    [byDay],
  );
  const [selected, setSelected] = useState(initialDay?.slice(0, 7));
  const [expanded, setExpanded] = useState(false);
  const month = selected && months.includes(selected) ? selected : months[months.length - 1];
  const pos = months.indexOf(month);
  const [year, mo] = (month ?? "2000-01").split("-").map(Number);
  const first = Date.UTC(year, mo - 1, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7;
  const days = Array.from({ length: new Date(Date.UTC(year, mo, 0)).getUTCDate() }, (_, i) => {
    const key = month + "-" + String(i + 1).padStart(2, "0");
    return { key, count: counts.get(key) ?? 0 };
  });
  const total = days.reduce((sum, r) => sum + r.count, 0);
  const active = days.filter((r) => r.count).length;
  const max = Math.max(1, ...days.map((r) => r.count));
  return (
    <figure className="card min-w-0 p-3 sm:p-5">
      <figcaption className="text-[16px] font-semibold">Daily activity calendar</figcaption>
      {!month ? (
        <p className="hint mt-2">No timestamped records to show.</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous active month"
              className="icon-btn disabled:opacity-30"
              disabled={pos <= 0}
              onClick={() => setSelected(months[pos - 1])}
            >
              <IconChevronLeft size={16} />
            </button>
            <select
              aria-label="Month with imported records"
              className="input min-w-0 flex-1"
              value={month}
              onChange={(e) => setSelected(e.target.value)}
            >
              {months.map((key) => (
                <option key={key} value={key}>
                  {monthLabel.format(new Date(key + "-01T00:00:00Z"))}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next active month"
              className="icon-btn disabled:opacity-30"
              disabled={pos === months.length - 1}
              onClick={() => setSelected(months[pos + 1])}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          <p
            className="hint mt-2"
            role="status"
            aria-label={month + ": " + format(total) + " records on " + active + " active days"}
          >
            {format(total)} {total === 1 ? "record" : "records"} · {active} active {active === 1 ? "day" : "days"}
          </p>
          <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[12px]">
            {weekday.map((w) => (
              <span key={w} className="text-[var(--text-3)]">
                {w}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={i} />
            ))}
            {days.map(({ key, count }, i) =>
              count ? (
                <button
                  type="button"
                  key={key}
                  aria-label={key + ", " + format(count) + (count === 1 ? " record" : " records") + ", open first record"}
                  onClick={() => onDay?.(key)}
                  className="min-h-11 min-w-0 rounded-lg border border-[var(--brand)] bg-[var(--brand-soft)] font-semibold text-[var(--brand-ink)] hover:underline"
                  style={count === max ? { background: "var(--brand-ink)", color: "var(--surface)" } : undefined}
                >
                  <span className="block text-[14px]">{i + 1}</span>
                  <span className="block wrap-anywhere text-[12px] tabular-nums">{format(count)}</span>
                </button>
              ) : (
                <span className="flex min-h-11 items-center justify-center text-[var(--text-3)]" key={key}>
                  {i + 1}
                </span>
              ),
            )}
          </div>
          <p className="hint mt-2">Choose a day to open its first record. The busiest days in the month have a solid fill.</p>
        </>
      )}
      <details className="mt-3" onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary className="cursor-pointer text-[12px] font-semibold text-[var(--brand-ink)]">
          Show every day as a table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-[14px]">
            <caption className="sr-only">Records per day</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="text-right">
                  Records
                </th>
              </tr>
            </thead>
            <tbody>
              {(expanded ? byDay : byDay.slice(0, 31)).map((r) => (
                <tr key={r.key} className="border-t border-[var(--line)]">
                  <th scope="row" className="font-normal">
                    <button type="button" className="min-h-10 text-[var(--brand-ink)] underline" onClick={() => onDay?.(r.key)}>
                      {r.key}
                    </button>
                  </th>
                  <td className="text-right tabular-nums">{format(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
