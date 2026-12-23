/**
 * Render smoke tests.
 *
 * These render screens to static markup with react-dom/server so a broken
 * component, a missing hook or an invalid JSX branch fails the build gate. They
 * do not exercise effects, layout, media playback or the canvas-based export
 * renderer - those need a real browser and are covered by tests/e2e.
 */

import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Landing from "@/screens/Landing";
import { ArchivePanel, ImportingView, LibraryView, ReviewView } from "@/screens/ImportFlow";
import SettingsScreen, { AboutView, PrivacyView, TermsView } from "@/screens/SettingsScreen";
import Conversation from "@/screens/Conversation";
import SearchScreen from "@/screens/SearchScreen";
import GalleryScreen from "@/screens/GalleryScreen";
import ExportScreen from "@/screens/ExportScreen";
import { useApp } from "@/store";

describe("screens render without crashing", () => {
  it("renders the landing screen with a single primary action", () => {
    const html = renderToStaticMarkup(<Landing />);
    expect(html).toContain("Import WhatsApp Chat");
    expect(html.replace(/<[^>]+>/g, "")).toContain("Read your exported WhatsApp chats again.");
    expect(html).toContain("Your files stay on this device.");
    expect(html).not.toContain("./app-source.zip");
    // One dominant CTA: the import button is the only large primary button.
    expect(html.match(/btn btn-primary btn-lg/g)?.length).toBe(1);
    expect(html).not.toMatch(/linear-gradient|radial-gradient/);
  });

  it("renders the import progress view with all eight stages", () => {
    const html = renderToStaticMarkup(<ImportingView />);
    for (const label of [
      "Reading file",
      "Inspecting files",
      "Identifying media",
      "Finding conversation text",
      "Detecting export format",
      "Parsing messages",
      "Matching attachments",
      "Preparing conversation",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('role="status"');
  });

  it("renders empty states instead of fabricated conversations", () => {
    expect(renderToStaticMarkup(<LibraryView />)).toContain("Reconstructed conversations");
    expect(renderToStaticMarkup(<Conversation />)).toContain("No conversation is loaded");
    expect(renderToStaticMarkup(<SearchScreen />)).toContain("Nothing to search yet");
    expect(renderToStaticMarkup(<GalleryScreen />)).toContain("No media to show");
    expect(renderToStaticMarkup(<ExportScreen />)).toContain("Nothing to export yet");
    expect(renderToStaticMarkup(<ReviewView />)).toContain("Import review");
  });

  it("renders settings and the legal documents", () => {
    const settings = renderToStaticMarkup(<SettingsScreen />);
    expect(settings).toContain("Processing &amp; storage");
    expect(settings).toContain("Memory only (default)");
    expect(settings).toContain("Archive safety limits");

    const privacy = renderToStaticMarkup(<PrivacyView />);
    expect(privacy).toContain("No cookies are set");
    expect(privacy).toContain("Never post a chat");
    expect(privacy).not.toContain("Placeholder");

    const terms = renderToStaticMarkup(<TermsView />);
    expect(terms).toContain("3. No affiliation");
    expect(terms).toContain("not affiliated with, endorsed by");
    expect(terms).toContain("MIT License");

    const about = renderToStaticMarkup(<AboutView />);
    expect(about).toContain("Synthetic tests");
    expect(about).toContain("THIRD_PARTY_NOTICES.txt");
    expect(about).not.toContain("Placeholder");
    expect(about).toContain("Open Font License");
  });

  it("keeps the store in its genuine empty first-use state", () => {
    const state = useApp.getState();
    expect(state.conversations).toHaveLength(0);
    expect(state.inventory).toBeNull();
    expect(state.screen).toBe("landing");
    expect(state.storageMode).toBe("memory");
    expect(state.stages.every((stage) => stage.status === "pending")).toBe(true);
  });

  it("renders the archive panel with imported, duplicate and failed archives", () => {
    const html = renderToStaticMarkup(
      <ArchivePanel
        onRemove={() => {}}
        archives={[
          { id: "a-1", fileName: "one.zip", fileSize: 2048, sha256: "ab".repeat(32), status: "imported", conversationIds: ["c-1"], entryIds: [] },
          { id: "d-1", fileName: "one-copy.zip", fileSize: 2048, sha256: "ab".repeat(32), status: "duplicate", duplicateOf: "one.zip", conversationIds: [], entryIds: [] },
          { id: "f-1", fileName: "broken.zip", fileSize: 9, status: "failed", failure: { code: "not-a-zip", title: "Not a ZIP", message: "x" }, conversationIds: [], entryIds: [] },
        ]}
      />,
    );
    expect(html).toContain("Archives in this session");
    expect(html).toContain("Skipped: duplicate");
    expect(html).toContain("identical to one.zip");
    expect(html).toContain("Not a ZIP");
    expect(html).toContain("Remove one.zip from this session");
    expect(html).not.toContain("Remove broken.zip");
  });
});
