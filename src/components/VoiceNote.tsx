import { useEffect, useState } from "react";
import { registry } from "@/core/resources";
import type { ArchiveEntry } from "@/core/types";

// Only a decoded signal may supply the amplitude display. Silent bins stay silent.
export function peaks(samples: Float32Array, count = 56) {
  const heights = Array<number>(count).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor((i * count) / samples.length);
    heights[bin] = Math.max(heights[bin], Math.abs(samples[i]));
  }
  return heights;
}

export function VoiceNote({
  entry,
  url,
  bind,
  onFailure,
}: {
  entry: ArchiveEntry;
  url: string;
  bind: (node: HTMLAudioElement | null) => void;
  onFailure: () => void;
}) {
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState(1);
  const [signal, setSignal] = useState<number[]>([]);
  useEffect(() => {
    if (
      !audio ||
      !(audio.duration > 0 && audio.duration <= 120) ||
      (entry.uncompressedSize ?? Infinity) > 4 * 1024 * 1024 ||
      !globalThis.OfflineAudioContext
    )
      return;
    let live = true;
    const decode = async () => {
      const blob = await registry.getBlob(entry);
      if (!live || !blob || blob.size > 4 * 1024 * 1024) return;
      const context = new OfflineAudioContext(1, 1, 12000);
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      if (!live || buffer.duration > 120) return;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => peaks(buffer.getChannelData(i)));
      if (channels.length) setSignal(channels[0].map((_, i) => Math.max(...channels.map((channel) => channel[i]))));
    };
    void decode().catch(() => {
      /* Native controls remain available for unsupported Web Audio codecs. */
    });
    return () => {
      live = false;
    };
  }, [audio, entry]);
  return (
    <div className="voice-note">
      {signal.some((v) => v > 0) && (
        <svg viewBox="0 0 168 32" aria-label="Decoded audio waveform" role="img">
          {signal.map((v, i) => {
            const height = Math.min(1, v) * 32;
            return <rect key={i} x={3 * i} width="2" y={16 - height / 2} height={height} rx="1" fill="currentColor" />;
          })}
        </svg>
      )}
      <audio
        ref={bind}
        onLoadedMetadata={(e) => setAudio(e.currentTarget)}
        onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
        onError={(e) => {
          if (e.currentTarget.hasAttribute("src")) onFailure();
        }}
        src={url}
        controls
        autoPlay
        className="w-full"
        aria-label="Voice playback"
      />
      <div role="group" aria-label="Playback speed">
        {[1, 1.5, 2].map((speed) => (
          <button
            key={speed}
            type="button"
            disabled={!audio}
            aria-pressed={speed === rate}
            onClick={() => {
              if (audio) audio.playbackRate = speed;
            }}
          >
            {speed}×
          </button>
        ))}
      </div>
    </div>
  );
}
