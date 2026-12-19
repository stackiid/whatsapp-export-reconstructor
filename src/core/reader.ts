import type { ChatMessage } from "./types";
export type Appearance = "automatic" | "android" | "iphone" | "modern";

export function resolveStyle(choice: Appearance, agent = "", touchPoints = 0) {
  if (choice !== "automatic") return choice;
  if (/Android/i.test(agent)) return "android";
  if (/iPhone|iPad|iPod/i.test(agent) || (/Macintosh/i.test(agent) && touchPoints > 1)) return "iphone";
  return "neutral";
}

const seconds = (iso: string) =>
  Number(iso.slice(11, 13)) * 3600 + Number(iso.slice(14, 16)) * 60 + Number(iso.slice(17, 19));

export function grouped(first?: ChatMessage, second?: ChatMessage) {
  if (
    !first?.senderId ||
    first.senderId !== second?.senderId ||
    first.isSystemEvent ||
    second.isSystemEvent ||
    !first.timestampIso ||
    !second.timestampIso ||
    first.timestampIso.slice(0, 10) !== second.timestampIso.slice(0, 10)
  )
    return false;
  const gap = seconds(second.timestampIso) - seconds(first.timestampIso);
  return gap >= 0 && gap <= 300;
}

export type Fragment = { text: string; kind?: "strong" | "em" | "s" | "code" | "url" };
// Only complete, isolated pairs. No HTML, link activation or rewriting source offsets.
// A rejected pair is consumed as a whole, avoiding repeated scans of long unmatched input.
export function fragments(body: string): Fragment[] {
  const pieces: Fragment[] = [];
  let plain = 0;
  const token = /https?:\/\/[^\s<>]+|```|[*_~]/gi;
  const delimiters: Record<string, Fragment["kind"]> = { "*": "strong", _: "em", "~": "s", "```": "code" };
  let found: RegExpExecArray | null;
  while ((found = token.exec(body))) {
    const marker = found[0],
      start = found.index;
    let text = marker,
      kind: Fragment["kind"] = "url";
    if (marker.length <= 3) {
      if ((start && !/[\s([{“‘]/u.test(body[start - 1])) || !body[token.lastIndex] || /\s/u.test(body[token.lastIndex]))
        continue;
      const end = body.indexOf(marker, token.lastIndex);
      if (end < 0) break;
      text = body.slice(token.lastIndex, end);
      token.lastIndex = end + marker.length;
      kind = delimiters[marker];
      if (
        !text ||
        /\s$/u.test(text) ||
        (kind !== "code" && /[*_~`\r\n]/u.test(text)) ||
        (token.lastIndex < body.length && !/[\s.,!?;:)}\]”’،۔؟]/u.test(body[token.lastIndex]))
      )
        continue;
    }
    if (plain < start) pieces.push({ text: body.slice(plain, start) });
    pieces.push({ text, kind });
    plain = token.lastIndex;
  }
  if (plain < body.length) pieces.push({ text: body.slice(plain) });
  return pieces;
}
