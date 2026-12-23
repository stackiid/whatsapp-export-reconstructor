import type { Screen } from "@/store";

// Public addresses only. Never derive document metadata from an archive.
export const developer = "https://stackiid.github.io/portfolio/";
export const inbox = "iubaidahmad303@gmail.com";
export const project = "https://github.com/stackiid/whatsapp-export-reconstructor";
export const pages: Record<Screen, [string, string]> = {
  landing: [
    "Read WhatsApp exports",
    "Open a WhatsApp ZIP or TXT, find messages and media, and save phone or web screenshots. Your chats stay on your device.",
  ],
  importing: ["Import", "Check the progress of a local WhatsApp import or resolve a file error."],
  review: ["Import review", "Check date order, source details and attachment matches before reading."],
  library: ["Chat library", "Browse the conversations you opened in this tab."],
  conversation: ["Chat", "Read reconstructed WhatsApp messages and media on this device."],
  search: ["Search", "Find messages by date, participant or keyword on this device."],
  gallery: ["Media", "Browse photos, files, audio and links in the selected conversation."],
  analytics: ["Chat analytics", "Explore local activity counts by date and participant."],
  export: ["Export", "Save selected messages as Phone or Web screenshots, documents or archives."],
  settings: ["Settings", "Adjust theme, reading preferences, storage and import limits."],
  storage: ["Storage", "Review and remove optional browser storage for Chat Reconstructor."],
  privacy: [
    "Privacy policy",
    "Learn how chat files, browser storage, contact details and optional site counts are handled.",
  ],
  terms: [
    "Terms & conditions",
    "Read the terms for using Chat Reconstructor, handling exports and sharing copies.",
  ],
  about: [
    "About & licenses",
    "Meet the developer and review the licenses and third-party notices for Chat Reconstructor.",
  ],
  contact: [
    "Contact",
    "Get help with an import, ask a question, submit a complaint or request written permission.",
  ],
  permissions: [
    "Permissions",
    "Check written permissions for code, interface elements, branding and private content.",
  ],
  notfound: ["Page not found", "Return to the import screen for Chat Reconstructor."],
};
export function setPageMeta(screen: Screen) {
  const [label, description] = pages[screen];
  document.title = label + " | Chat Reconstructor";
  for (const node of document.querySelectorAll(
    'meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]',
  ))
    node.setAttribute("content", description);
  for (const node of document.querySelectorAll('meta[property="og:title"],meta[name="twitter:title"]'))
    node.setAttribute("content", document.title);
}
