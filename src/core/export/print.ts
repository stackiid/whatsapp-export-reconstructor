import type { PreparedExport } from "./prepare";
import { exportTitle, exportHeader } from "./options";
import { guard, pause, type Stop } from "./review";

export interface PrintData {
  title: string;
  header: string;
  rows: {
    mine: boolean;
    event: boolean;
    sequence: number;
    by: string;
    time: string;
    text: string;
    files: string[];
  }[];
}
// Project only the fields to print. React renders these as text nodes.
export async function printTranscript(part: PreparedExport, stop?: Stop): Promise<PrintData> {
  const { doc, messages, options } = part;
  const data: PrintData = { title: exportTitle(doc, options), header: exportHeader(options), rows: [] };
  for (const [index, m] of messages.entries()) {
    if (index % 500 === 0) await pause(stop);
    data.rows.push({
      mine: !!options.meId && m.senderId === options.meId,
      event: m.isSystemEvent && !m.senderName,
      sequence: m.sequence + 1,
      by: m.senderName ?? m.systemActor ?? "System",
      time: m.rawTimestamp,
      text: m.body,
      files: m.attachments.map((a) => (a.linkedFilename || a.filename || a.category) + " · " + a.status),
    });
  }
  if (part.protectedStrings) guard([{ name: "print.json", text: JSON.stringify(data) }], part.protectedStrings);
  return data;
}
