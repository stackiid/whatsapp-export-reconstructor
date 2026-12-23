import { registry } from "../resources";
import type { ArchiveEntry } from "../types";
import { peaks } from "../waveform";

type Preview = { kind: "video"; url: string; duration: string } | { kind: "audio"; bars: number[]; duration: string };
const time = (s: number) =>
  Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "";

// Read only a local matched blob, without playing it. A missing codec, costly
// audio, empty track or stalled decoder leaves the attachment reference intact.
export async function snapshotMedia(entry: ArchiveEntry, stop?: () => boolean): Promise<Preview | null> {
  const video = entry.mime?.startsWith("video/");
  if (
    (!video && !entry.mime?.startsWith("audio/")) ||
    !globalThis.document ||
    (entry.uncompressedSize ?? Infinity) > (video ? 64 : 4) * 1024 * 1024
  )
    return null;
  const el = document.createElement(video ? "video" : "audio");
  let url = "";
  try {
    const blob = await registry.getBlob(entry);
    if (!blob || stop?.()) return null;
    url = URL.createObjectURL(blob);
    const ready = await new Promise<boolean>((resolve) => {
      const finish = (ok: boolean) => {
        clearTimeout(timer);
        clearInterval(abort);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 3500);
      const abort = setInterval(() => {
        if (stop?.()) finish(false);
      }, 100);
      el.addEventListener("error", () => finish(false), { once: true });
      el.addEventListener(
        "loadedmetadata",
        () => {
          if (!video) finish(true);
          else if (Number.isFinite(el.duration) && el.duration > 0.05) {
            el.addEventListener("seeked", () => finish(true), { once: true });
            el.currentTime = Math.min(0.15, el.duration / 2);
          } else if (el.readyState >= 2) finish(true);
          else el.addEventListener("loadeddata", () => finish(true), { once: true });
        },
        { once: true },
      );
      el.preload = video ? "auto" : "metadata";
      el.muted = true;
      el.src = url;
    });
    if (!ready || stop?.()) return null;
    const duration = time(el.duration);
    if (el instanceof HTMLVideoElement) {
      if (!el.videoWidth || !el.videoHeight) return null;
      const ratio = Math.min(1, 1600 / Math.max(el.videoWidth, el.videoHeight));
      const canvas = document.createElement("canvas");
      try {
        canvas.width = Math.round(el.videoWidth * ratio);
        canvas.height = Math.round(el.videoHeight * ratio);
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
        return { kind: "video", url: canvas.toDataURL("image/jpeg", 0.94), duration };
      } finally {
        canvas.width = canvas.height = 0;
      }
    }
    if (!globalThis.OfflineAudioContext || !(el.duration > 0 && el.duration <= 120) || blob.size > 4194304)
      return null;
    const buf = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(await blob.arrayBuffer());
    if (!buf.numberOfChannels || buf.duration > 120) return null;
    const bars = peaks(buf.getChannelData(0));
    for (let i = 1; i < buf.numberOfChannels; i++) {
      const channel = peaks(buf.getChannelData(i));
      bars.forEach((v, j) => {
        bars[j] = Math.max(v, channel[j]);
      });
    }
    return { kind: "audio", duration, bars };
  } catch {
    return null;
  } finally {
    if (url) {
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
    }
  }
}
