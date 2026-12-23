import { useEffect, useState, useSyncExternalStore } from "react";
import { IconShield } from "./icons";
import { useApp } from "@/store";

const key = "chat-reconstructor:statistics:v1";
type Decision = "allow" | "decline" | null;
function read(): Decision {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(key);
    return value === "allow" || value === "decline" ? value : null;
  } catch {
    return null;
  }
}
let decision = read();
const subscribers = new Set<() => void>();
function update(next: Decision) {
  decision = next;
  for (const notify of subscribers) notify();
}
function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) update(read());
  });
export function saveDecision(next: Decision) {
  try {
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
  } catch {
    /* A blocked preference stays in this tab. */
  }
  update(next);
}

// A single, fixed, same-origin request after opt-in. No URL, user id or reader state.
let counted = false;
function recordVisit() {
  if (
    counted ||
    decision !== "allow" ||
    location.protocol !== "https:" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl ||
    navigator.doNotTrack === "1"
  )
    return;
  counted = true;
  void fetch("./visit.txt", {
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    mode: "same-origin",
    headers: { "X-Site-Count": "1" },
  }).catch(() => {});
}
export function Consent({ settings = false }: { settings?: boolean }) {
  const value = useSyncExternalStore(
    subscribe,
    () => decision,
    () => null,
  );
  const [editing, setEditing] = useState(false);
  const setScreen = useApp((s) => s.setScreen);
  useEffect(() => {
    if (!settings && value === "allow") recordVisit();
  }, [value, settings]);
  function select(next: Decision) {
    saveDecision(next);
    setEditing(false);
  }
  if (!settings && value) return null;
  return (
    <aside className={"consent" + (settings ? " consent-settings" : "")} aria-label="Cookie preferences">
      <IconShield size={20} />
      <div>
        <strong>{settings ? "Cookie preferences" : "Cookies & privacy"}</strong>
        {settings && value ? (
          <span role="status"> · Site counts {value === "allow" ? "allowed" : "off"}</span>
        ) : null}
        <p>
          No tracking cookies. Allow an optional site visit count? Chats stay private.{" "}
          {!settings && (
            <button className="inline-site" onClick={() => setScreen("privacy")}>
              Details
            </button>
          )}
        </p>
      </div>
      {settings && value && !editing ? (
        <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
          Change choice
        </button>
      ) : (
        <div className="consent-options">
          <button className="btn btn-outline btn-sm" onClick={() => select("decline")}>
            Decline
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => select("allow")}>
            Allow
          </button>
        </div>
      )}
    </aside>
  );
}
