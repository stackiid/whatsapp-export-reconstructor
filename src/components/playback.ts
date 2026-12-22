import { useCallback, useRef } from "react";

export function mediaTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "–:––";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor(total / 60) % 60);
  return (hours ? hours + ":" + minutes.padStart(2, "0") : minutes) + ":" + String(total % 60).padStart(2, "0");
}

// A media element can keep decoding after the containing bubble is recycled.
// Detach its source before releasing the corresponding object URL lease.
export function usePlayback<T extends HTMLMediaElement>(url: string | null) {
  const player = useRef<T | null>(null);
  const bind = useCallback(
    (node: T | null) => {
      const previous = player.current;
      if (previous && previous !== node) {
        previous.pause();
        previous.removeAttribute("src");
        previous.load();
      }
      if (node && url && !node.hasAttribute("src")) node.src = url;
      player.current = node;
    },
    [url],
  );
  return { bind, player };
}

export function pauseOtherMedia(active?: HTMLMediaElement) {
  document.querySelectorAll<HTMLMediaElement>("[data-reader] audio, [data-reader] video").forEach((element) => {
    if (element !== active && !element.paused) element.pause();
  });
}
