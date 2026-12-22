import { useState, type ReactNode } from "react";
import { IconClose, IconExpand, IconPlay, IconVideo } from "./icons";
import { mediaTime, pauseOtherMedia, usePlayback } from "./playback";

interface Props {
  url: string;
  name: string;
  download: ReactNode;
  onOpen?: () => void;
  onFailure: () => void;
  onRatio: (ratio: number) => void;
}

export function InlineVideo({ url, name, download, onOpen, onFailure, onRatio }: Props) {
  const { player, bind } = usePlayback<HTMLVideoElement>(url);
  const [ready, setReady] = useState(false);
  const [controls, setControls] = useState(false);
  const [duration, setDuration] = useState(0);
  const [notice, setNotice] = useState(false);

  const [started, setStarted] = useState(false);
  const play = () => {
    const node = player.current;
    if (!node) return;
    // The first play starts at the beginning, subsequent plays resume a pause.
    if (!started && node.readyState >= 1) node.currentTime = 0;
    setControls(true);
    setNotice(false);
    void node.play().catch((error: DOMException) => {
      if (node !== player.current || error.name === "AbortError") return;
      if (error.name === "NotSupportedError") onFailure();
      else setNotice(true);
    });
  };
  const collapse = () => {
    player.current?.pause();
    setControls(false);
    setNotice(false);
  };
  return (
    <div className="media-stage video-stage" data-playing={controls} data-ready={ready}>
      <video
        ref={bind}
        src={url}
        aria-label={name}
        playsInline
        preload="auto"
        controls={controls}
        onLoadedMetadata={({ currentTarget: node }) => {
          if (node.videoWidth && node.videoHeight) onRatio(node.videoWidth / node.videoHeight);
          setDuration(node.duration);
          // Seeking to a real, early frame also works on devices which omit the first frame.
          if (node.paused && !controls && Number.isFinite(node.duration) && node.duration > 0) {
            node.currentTime = Math.min(0.12, node.duration / 4);
          }
        }}
        onLoadedData={({ currentTarget: node }) => {
          if (!node.videoWidth || !node.videoHeight) return onFailure();
          onRatio(node.videoWidth / node.videoHeight);
          setReady(true);
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onError={(e) => {
          if (e.currentTarget.hasAttribute("src")) onFailure();
        }}
        onPlay={(e) => {
          pauseOtherMedia(e.currentTarget);
          setStarted(true);
          setControls(true);
        }}
        onEnded={(e) => {
          setStarted(false);
          setControls(false);
          e.currentTarget.currentTime = 0;
        }}
      />
      {!controls && (
        <>
          <button
            className="video-start"
            type="button"
            aria-label="Play video inline"
            title="Play video inline"
            onClick={play}
          >
            <span>
              <IconPlay size={24} />
            </span>
          </button>
          <span className="video-length">
            <IconVideo size={16} />
            {duration ? mediaTime(duration) : "Video"}
          </span>
        </>
      )}
      <div className="media-corners">
        {controls ? (
          <button
            type="button"
            aria-label="Return to video preview"
            title="Return to video preview"
            onClick={collapse}
          >
            <IconClose size={16} />
          </button>
        ) : (
          <button type="button" aria-label="Open video in viewer" title="Open video in viewer" onClick={onOpen}>
            <IconExpand size={16} />
          </button>
        )}
        {download}
      </div>
      {notice && (
        <span className="video-notice" role="status">
          Use the video controls to play.
        </span>
      )}
    </div>
  );
}
