import type { DateOrder, DateState } from "./types";

interface Candidate { year: number; month: number; day: number; order: DateOrder }
export function dateOptions(date: string): Candidate[] {
  const parts = date.split(/[/.-]/);
  if (parts.length !== 3 || parts.some((p) => !/^\d{1,4}$/.test(p))) return [];
  const [a,b,c] = parts.map(Number);
  const options: Candidate[] = [];
  function add(year: number, month: number, day: number, order: DateOrder) {
    if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return;
    const feb = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
    if (day <= [31,feb,31,30,31,30,31,31,30,31,30,31][month-1]) options.push({ year, month, day, order });
  }
  if (parts[0].length === 4 && parts[2].length <= 2) add(a,b,c,"YYYY/MM/DD");
  else if (parts[0].length <= 2 && [2,4].includes(parts[2].length)) {
    const y = parts[2].length === 2 ? c + (c >= 70 ? 1900 : 2000) : c;
    add(y,b,a,"DD/MM/YYYY");
    if (a !== b) add(y,a,b,"MM/DD/YYYY");
  }
  return options;
}

const months = "January February March April May June July August September October November December".split(" ");
export function dateComparison(raw: string) {
  const date = raw.match(/\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/)?.[0] ?? "";
  return dateOptions(date).map(({ day, month, year, order }) => ({ date, order, label: `${day} ${months[month-1]} ${year}` }));
}

export interface ResolvedTimestamp {
  iso?: string;
  ms?: number;
  precision: "minute" | "second" | "unknown";
  state: DateState;
  diagnostics: string[];
}

const pad = (n: number) => String(n).padStart(2, "0");
export function resolveTimestamp(dateRaw: string, timeRaw: string, meridiem: string | undefined, order: DateOrder, confirmed = false): ResolvedTimestamp {
  const diagnostics: string[] = [];
  const invalid = (reason: string): ResolvedTimestamp => ({ state: "invalid", precision: "unknown", diagnostics: [reason] });
  const parts = timeRaw.split(":");
  let [hour, minute, second = 0] = parts.map(Number);
  if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(timeRaw) || hour > 23 || minute > 59 || second > 59 ||
    (meridiem && (hour > 12 || hour === 0 || !/^[ap]m$/i.test(meridiem.replace(/[.\s]/g, ""))))) {
    return invalid(`Time token "${timeRaw}" is out of range`);
  }
  if (meridiem) hour = hour % 12 + (/^p/i.test(meridiem) ? 12 : 0);
  const precision = parts.length > 2 ? "second" : "minute";
  const choices = dateOptions(dateRaw);
  if (!choices.length) return invalid(`Date "${dateRaw}" is not a valid calendar date`);
  const first = choices[0];
  if (first.order !== "YYYY/MM/DD" && dateRaw.split(/[/.-]/)[2].length === 2) {
    diagnostics.push("Two-digit year expanded with the 1970 pivot (00-69 -> 2000s, 70-99 -> 1900s)");
  }
  if (choices.length > 1 && order === "unknown") {
    return { state: "uncertain", precision, diagnostics: [...diagnostics, "Two possible dates. Compare both in Import review."] };
  }
  const fixed = first.order === "YYYY/MM/DD";
  const choice = fixed || order === "unknown" || (first.day === first.month && order !== "YYYY/MM/DD")
    ? first : choices.find(c => c.order === order);
  if (!choice) return invalid(`Date is impossible under ${order}. Check the date order or original line.`);
  const { year, month, day } = choice;
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`;
  // Use a locale-independent numeric key. The exported wall clock has no UTC offset.
  const state = confirmed && (!fixed || order === first.order) ? "confirmed" : "automatic";
  return { iso, ms: Date.UTC(year, month-1, day, hour, minute, second), precision, diagnostics, state };
}
