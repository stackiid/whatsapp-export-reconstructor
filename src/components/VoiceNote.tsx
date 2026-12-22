import { mediaTime, pauseOtherMedia, usePlayback } from "./playback";
import { IconAudio, IconMusic, IconPause, IconPlay, IconSpinner, IconUser } from "./icons";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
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

function useWaveform(audio: HTMLAudioElement | null, entry: ArchiveEntry) {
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
  return signal;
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
  const signal = useWaveform(audio, entry);
  return (
    <div className="voice-note">
      {signal.some((v) => v > 0) && (
        <svg viewBox="0 0 168 32" aria-label="Decoded audio waveform" role="img">
          {signal.map((v, i) => {
            const height = Math.min(1, v) * 32;
            return (
              <rect key={i} x={3 * i} width="2" y={16 - height / 2} height={height} rx="1" fill="currentColor" />
            );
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

interface PlayerProps {
  entry: ArchiveEntry;
  url: string | null;
  download: ReactNode;
  onOpen?: () => void;
  onFailure: () => void;
}

export function InlineAudio({ entry, url, download, onOpen, onFailure }: PlayerProps) {
  const { player, bind } = usePlayback<HTMLAudioElement>(url);
  const [loaded, setLoaded] = useState<HTMLAudioElement | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [notice, setNotice] = useState(false);
  const signal = useWaveform(loaded, entry);
  const max = Math.max(0, ...signal);
  const progress = duration > 0 ? Math.min(time / duration, 1) : 0;
  // WebKit needs the final Ogg page to report duration. Only nearby items hold a local URL.
  const voice = /(?:^PTT[-_]|voice[-_ ]?(?:note|message)|\.opus$|[-_]audio[-_].*\.ogg$)/i.test(entry.name);
  const label = voice ? "voice note" : "audio";
  const seek = (target: number) => {
    if (!player.current || !duration) return;
    const next = Math.min(duration, Math.max(0, target));
    player.current.currentTime = next;
    setTime(next);
  };
  const metadata = (node: HTMLAudioElement) => {
    if (Number.isFinite(node.duration) && node.duration > 0) {
      setDuration(node.duration);
      setLoaded(node);
    }
  };
  const toggle = () => {
    const node = player.current;
    if (!node) return;
    if (!node.paused) {
      node.pause();
      return;
    }
    setNotice(false);
    node.playbackRate = rate;
    void node.play().catch((error: DOMException) => {
      if (player.current === node && error.name !== "AbortError") setNotice(true);
    });
  };
  return (
    <div className="clip-player">
      {url && (
        <audio
          ref={bind}
          src={url}
          preload={entry.mime === "audio/ogg" ? "auto" : "metadata"}
          aria-label={voice ? "Voice recording" : "Audio recording"}
          onLoadedMetadata={(e) => metadata(e.currentTarget)}
          onDurationChange={(e) => metadata(e.currentTarget)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onPlay={(e) => {
            pauseOtherMedia(e.currentTarget);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={(e) => {
            setPlaying(false);
            if (playing) {
              e.currentTarget.currentTime = 0;
              setTime(0);
            }
          }}
          onError={(e) => {
            if (e.currentTarget.hasAttribute("src")) onFailure();
          }}
        />
      )}
      <button
        type="button"
        className="clip-avatar"
        aria-label={"Open " + label + " in viewer"}
        title={"Open " + label + " in viewer"}
        onClick={onOpen}
      >
        {voice ? (
          <>
            <IconUser size={32} />
            <IconAudio size={20} />
          </>
        ) : (
          <IconMusic size={24} />
        )}
      </button>
      <div className="clip-track">
        <button
          className="clip-play"
          type="button"
          disabled={!url}
          aria-label={(playing ? "Pause " : "Play ") + label}
          onClick={toggle}
        >
          {!url ? (
            <span className="spinner">
              <IconSpinner size={16} />
            </span>
          ) : playing ? (
            <IconPause size={24} />
          ) : (
            <IconPlay size={24} />
          )}
        </button>
        <div className="clip-seek" style={{ "--played": progress * 100 + "%" } as CSSProperties}>
          {max > 0 ? (
            <span className="clip-signal" role="img" aria-label="Decoded audio waveform">
              {signal.map((v, i) => (
                <span
                  key={i}
                  style={{ height: Math.max(2, Math.sqrt(v / max) * 27) + "px" }}
                  data-played={i < progress * signal.length}
                />
              ))}
            </span>
          ) : (
            <span className="clip-line" aria-hidden="true" />
          )}
          <input
            type="range"
            min={0}
            max={duration || 1}
            step="0.01"
            value={Math.min(time, duration)}
            aria-label={"Seek " + label}
            aria-valuetext={mediaTime(time) + " of " + mediaTime(duration)}
            disabled={!duration || !url}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            onKeyDown={(event) => {
              if (!["ArrowRight", "ArrowLeft"].includes(event.key)) return;
              event.preventDefault();
              const delta = Math.min(5, duration / 10);
              seek(time + (event.key === "ArrowRight" ? delta : -delta));
            }}
          />
        </div>
      </div>
      <div className="clip-tools">
        <span className="clip-time" title={duration ? "Duration " + mediaTime(duration) : undefined}>
          {duration ? mediaTime(playing || time > 0 ? time : duration) : "–:––"}
        </span>
        <button
          type="button"
          className="clip-rate"
          title="Change playback speed"
          aria-label={"Playback speed " + rate + "×"}
          onClick={() => {
            const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
            setRate(next);
            if (player.current) player.current.playbackRate = next;
          }}
        >
          {rate}×
        </button>
        {download}
      </div>
      {notice && <p role="status">Playback could not start. Try the viewer or download the original.</p>}
    </div>
  );
}
