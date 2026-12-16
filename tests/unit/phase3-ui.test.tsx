import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { ANDROID_GROUP_SAMPLE, fakeJpeg } from "../fixtures/samples";
import { installFakeIndexedDb } from "../helpers/fakeIndexedDb";
import { useApp } from "@/store";
import ExportScreen from "@/screens/ExportScreen";
import { FORMAT_INFO } from "@/core/export/options";
import { loadState } from "@/core/storage";

const asFile = (bytes: Uint8Array, name: string): File => new File([new Blob([bytes as unknown as BlobPart])], name, { type: "application/zip" });
const state = () => useApp.getState();

function ssr(node: ReactElement): string {
  Object.assign(useApp.getInitialState(), useApp.getState());
  return renderToStaticMarkup(node);
}

async function seed() {
  await state().clearSession();
  const z = new JSZip();
  z.file("Trip _chat.txt", ANDROID_GROUP_SAMPLE);
  z.file("IMG-20240512-WA0001.jpg", fakeJpeg());
  await state().importFiles([asFile(await z.generateAsync({ type: "uint8array" }), "trip.zip")]);
  state().setActiveConversation(state().conversations[0].id);
}

describe("export screen: redaction and documentation", () => {
  it("lists the documentation bundle as a format with a neutral description", () => {
    const info = FORMAT_INFO.find((f) => f.id === "documentation")!;
    expect(info.label).toBe("Documentation bundle");
    expect(info.note).toMatch(/SHA-256/);
    expect(info.note).not.toMatch(/proof|authentic|certif|court|legal/i);
  });

  it("offers every redaction rule and states what redaction cannot do", async () => {
    await seed();
    const html = ssr(<ExportScreen />);
    expect(html).toContain("Redaction (optional, applied to a copy)");
    for (const label of ["Remove phone numbers", "Remove email addresses", "Remove source file names and the title", "Choose attachments to remove", "Remove text from records on or after", "Participants to redact"]) {
      expect(html).toContain(label);
    }
    for (const p of state().conversations[0].participants) expect(html).toContain(p.displayName.replace(/'/g, "&#x27;"));
    expect(html).toContain("will not catch nicknames, misspellings");
    expect(html).toContain("Documentation bundle");
    expect(html).not.toContain("Redaction is active");
  });

  it("marks records for text removal in the session only, and never stores them", async () => {
    const idb = installFakeIndexedDb();
    try {
      expect(await state().saveOnDevice(state().activeArchiveId!)).toBe(true);
      const doc = state().conversations[0];
      state().toggleRedactMessage(doc.messages[1].id);
      state().toggleRedactMessage(doc.messages[2].id);
      state().toggleMarkOn("bookmark", doc.messages[1].id);
      await new Promise((r) => setTimeout(r, 30));
      expect(state().redactMessageIds).toEqual([doc.messages[1].id, doc.messages[2].id]);
      expect(JSON.stringify(idb.stores())).not.toContain("redactMessageIds");
      expect(JSON.stringify(await loadState("marks"))).not.toContain(doc.messages[2].id);
      state().toggleRedactMessage(doc.messages[1].id);
      expect(state().redactMessageIds).toEqual([doc.messages[2].id]);
      state().clearRedactMessages();
      expect(state().redactMessageIds).toEqual([]);
      const html = ssr(<ExportScreen />);
      expect(html).toContain("0 record(s) marked in the reader");
    } finally {
      await state().clearSession({ alsoClearStorage: true });
      idb.uninstall();
      useApp.setState({ storageMode: "memory" });
    }
  });

  it("clearing the session forgets redaction marks", async () => {
    await seed();
    state().toggleRedactMessage(state().conversations[0].messages[0].id);
    await state().clearSession();
    expect(state().redactMessageIds).toEqual([]);
  });
});
