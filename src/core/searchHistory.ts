/**
 * Search history. Stored only when the user explicitly turns it on; it lives in
 * memory for the session and is written to local browser storage only when
 * persistence is also on. Clearing is always available.
 */

export const MAX_HISTORY = 20;

export function addHistory(history: string[], query: string): string[] {
  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < 2 || q.length > 200) return history;
  const without = history.filter((h) => h.toLocaleLowerCase() !== q.toLocaleLowerCase());
  return [q, ...without].slice(0, MAX_HISTORY);
}

export function sanitizeHistory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((h): h is string => typeof h === "string" && h.length >= 2 && h.length <= 200).slice(0, MAX_HISTORY);
}
