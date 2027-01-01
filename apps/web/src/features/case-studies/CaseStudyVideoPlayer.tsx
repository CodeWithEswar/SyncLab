import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Tooltip,
  cn,
} from '@synclab/ui';
import { formatTimeSeconds } from './case-studies-api';

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export interface CaseStudyVideoPlayerHandle {
  readonly seekTo: (seconds: number, options?: { readonly autoPlay?: boolean }) => void;
  readonly getCurrentTime: () => number;
}

export interface CaseStudyVideoPlayerProps {
  readonly title: string;
  readonly videoUrl: string;
  readonly posterUrl: string;
  readonly captionsUrl?: string;
  readonly hasAudio?: boolean;
  readonly initialPositionSec?: number;
  readonly durationHintSec?: number;
  readonly onTimeChange?: (currentTimeSec: number, durationSec: number) => void;
  readonly onProgressPersist?: (currentTimeSec: number, completed: boolean) => void;
  readonly className?: string;
}

type MediaStatus = 'idle' | 'loading' | 'ready' | 'buffering' | 'ended' | 'error';

/**
 * Accessible, responsive 16:9 HTML5 video player reusing `@synclab/ui` tokens
 * and primitives. Never recreates the `<video>` element on theme switches.
 */
export const CaseStudyVideoPlayer = forwardRef<
  CaseStudyVideoPlayerHandle,
  CaseStudyVideoPlayerProps
>(function CaseStudyVideoPlayer(
  {
    title,
    videoUrl,
    posterUrl,
    captionsUrl,
    hasAudio = false,
    initialPositionSec = 0,
    durationHintSec = 0,
    onTimeChange,
    onProgressPersist,
    className,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastPersistRef = useRef(0);
  const resumeAppliedRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);

  const [mediaStatus, setMediaStatus] = useState<MediaStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationHintSec);
  const [muted, setMuted] = useState(!hasAudio);
  const [volume, setVolume] = useState(1);
  const [speed, setSpeed] = useState<number>(1);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mediaAttempt, setMediaAttempt] = useState(0);

  const pipSupported = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document;
  const fullscreenSupported = typeof document !== 'undefined' && 'fullscreenEnabled' in document;

  useEffect(() => {
    resumeAppliedRef.current = false;
    setMediaStatus('idle');
    setErrorMessage(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(durationHintSec);
    setMuted(!hasAudio);
  }, [durationHintSec, hasAudio, videoUrl]);

  const applySeek = useCallback(
    (seconds: number, autoPlay?: boolean) => {
      const video = videoRef.current;
      const clamped = Math.max(
        0,
        duration > 0 ? Math.min(seconds, Math.max(0, duration - 0.1)) : seconds,
      );
      setCurrentTime(clamped);
      if (!video) return;
      if (video.readyState >= 1) {
        video.currentTime = clamped;
        pendingSeekRef.current = null;
      } else {
        pendingSeekRef.current = clamped;
      }
      if (autoPlay) {
        void video.play().catch(() => {
          // Browser autoplay policy may require explicit user interaction.
        });
      }
      onTimeChange?.(clamped, video.duration || duration);
    },
    [duration, onTimeChange],
  );

  useImperativeHandle(
    ref,
    () => ({
      seekTo: (seconds, options) => applySeek(seconds, options?.autoPlay),
      getCurrentTime: () => videoRef.current?.currentTime ?? currentTime,
    }),
    [applySeek, currentTime],
  );

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || mediaStatus === 'error') return;
    if (video.ended) {
      video.currentTime = 0;
      setCurrentTime(0);
      void video.play().catch(() => {
        setErrorMessage('Playback could not start. Click play again to retry.');
      });
      return;
    }
    if (video.paused) {
      void video.play().catch(() => {
        setErrorMessage('Playback could not start. Try reloading the media.');
        setMediaStatus('error');
      });
    } else {
      video.pause();
    }
  }, [mediaStatus]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && volume === 0) {
      video.volume = 0.8;
      setVolume(0.8);
    }
  }, [muted, volume]);

  const handleSpeedChange = useCallback((nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  }, []);

  const toggleCaptions = useCallback(() => {
    const next = !captionsEnabled;
    setCaptionsEnabled(next);
    const video = videoRef.current;
    if (!video?.textTracks) return;
    for (const track of Array.from(video.textTracks)) {
      track.mode = next ? 'showing' : 'hidden';
    }
  }, [captionsEnabled]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection cleanly.
    }
  }, [pipSupported]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el || !fullscreenSupported) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection cleanly.
    }
  }, [fullscreenSupported]);

  const handleRetry = useCallback(() => {
    const savedTime = videoRef.current?.currentTime ?? currentTime;
    pendingSeekRef.current = savedTime > 0 ? savedTime : null;
    setErrorMessage(null);
    setMediaStatus('loading');
    setMediaAttempt((prev) => prev + 1);
    const video = videoRef.current;
    if (video) {
      video.load();
    }
  }, [currentTime]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Sync text track mode whenever captions toggle or metadata finishes loading.
  useEffect(() => {
    const video = videoRef.current;
    if (!video?.textTracks) return;
    for (const track of Array.from(video.textTracks)) {
      track.mode = captionsEnabled ? 'showing' : 'hidden';
    }
  }, [captionsEnabled, mediaStatus]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    switch (event.key.toLowerCase()) {
      case ' ':
      case 'k':
        event.preventDefault();
        togglePlay();
        break;
      case 'arrowleft':
        event.preventDefault();
        applySeek(currentTime - 5);
        break;
      case 'arrowright':
        event.preventDefault();
        applySeek(currentTime + 5);
        break;
      case 'm':
        event.preventDefault();
        toggleMute();
        break;
      case 'f':
        event.preventDefault();
        void toggleFullscreen();
        break;
      case 'c':
        if (captionsUrl) {
          event.preventDefault();
          toggleCaptions();
        }
        break;
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`${title} video player`}
      className={cn(
        'group flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
        isFullscreen && 'rounded-none border-0 bg-[var(--background)]',
        className,
      )}
    >
      {/* Stable 16:9 media stage preserving exact recording aspect ratio */}
      <div className="relative aspect-video w-full overflow-hidden bg-black">
        <video
          key={`${videoUrl}::${mediaAttempt}`}
          ref={videoRef}
          src={videoUrl}
          poster={posterUrl}
          preload="metadata"
          playsInline
          muted={muted}
          onClick={togglePlay}
          aria-label={`${title} recording`}
          className="h-full w-full cursor-pointer object-contain"
          onLoadStart={() => setMediaStatus('loading')}
          onLoadedMetadata={(e) => {
            const video = e.currentTarget;
            const nextDuration =
              Number.isFinite(video.duration) && video.duration > 0
                ? video.duration
                : durationHintSec;
            setDuration(nextDuration);
            video.playbackRate = speed;
            video.volume = volume;
            video.muted = muted;

            if (pendingSeekRef.current !== null) {
              video.currentTime = Math.min(pendingSeekRef.current, Math.max(0, nextDuration - 0.1));
              pendingSeekRef.current = null;
            } else if (
              !resumeAppliedRef.current &&
              initialPositionSec > 1 &&
              initialPositionSec < nextDuration - 2
            ) {
              resumeAppliedRef.current = true;
              video.currentTime = initialPositionSec;
              setCurrentTime(initialPositionSec);
            }
            setMediaStatus('ready');
          }}
          onCanPlay={() => {
            if (mediaStatus === 'loading' || mediaStatus === 'buffering') {
              setMediaStatus('ready');
            }
          }}
          onPlaying={() => {
            setIsPlaying(true);
            setMediaStatus('ready');
          }}
          onPause={() => {
            setIsPlaying(false);
            const t = videoRef.current?.currentTime ?? 0;
            onProgressPersist?.(t, false);
          }}
          onWaiting={() => setMediaStatus('buffering')}
          onStalled={() => setMediaStatus('buffering')}
          onSeeking={() => setMediaStatus('buffering')}
          onSeeked={(e) => {
            setMediaStatus(e.currentTarget.paused ? 'ready' : 'ready');
            const t = e.currentTarget.currentTime;
            setCurrentTime(t);
            onTimeChange?.(t, e.currentTarget.duration || duration);
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            const d = e.currentTarget.duration || duration;
            setCurrentTime(t);
            onTimeChange?.(t, d);
            const now = Date.now();
            if (now - lastPersistRef.current >= 5_000) {
              lastPersistRef.current = now;
              onProgressPersist?.(t, d > 0 && t >= d - 2);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setMediaStatus('ended');
            onProgressPersist?.(duration, true);
          }}
          onError={() => {
            setIsPlaying(false);
            setMediaStatus('error');
            setErrorMessage(
              'Recording media could not be loaded. Verify local media serving or configured storage URL and retry.',
            );
          }}
        >
          {captionsUrl ? (
            <track
              kind="captions"
              src={captionsUrl}
              srcLang="en"
              label="English"
              default={captionsEnabled}
            />
          ) : null}
        </video>

        {/* Buffering / initial loading spinner overlay */}
        {mediaStatus === 'buffering' ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45"
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-medium text-white">
              <Icon name="loading" size={14} className="animate-spin" />
              Buffering…
            </span>
          </div>
        ) : null}

        {/* Centered play/replay affordance when paused */}
        {!isPlaying && mediaStatus !== 'error' && mediaStatus !== 'buffering' ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={mediaStatus === 'ended' ? 'Replay video' : 'Play video'}
            className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/25 transition-colors hover:bg-black/35 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
          >
            <span className="grid size-14 place-items-center rounded-full border border-white/25 bg-black/70 text-white shadow-lg transition-transform hover:scale-105">
              <Icon name={mediaStatus === 'ended' ? 'refresh' : 'play'} size={22} />
            </span>
          </button>
        ) : null}

        {/* Playback error overlay keeping page engineering content usable */}
        {mediaStatus === 'error' ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 text-center"
          >
            <span className="grid size-10 place-items-center rounded-full border border-white/15 bg-white/10 text-white">
              <Icon name="warning" size={18} />
            </span>
            <p className="max-w-md text-xs leading-relaxed text-zinc-200">{errorMessage}</p>
            <Button
              size="sm"
              variant="outline"
              leadingIcon={<Icon name="refresh" size={14} />}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20"
              onClick={handleRetry}
            >
              Retry playback
            </Button>
          </div>
        ) : null}
      </div>

      {/* Control bar (accessible, single-line responsive) */}
      <div className="flex flex-col gap-1.5 border-t border-[var(--border)] bg-[var(--card)] px-2.5 py-2 sm:gap-2 sm:px-4 sm:py-2.5">
        {/* Seek range slider */}
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label="Seek timeline"
            min={0}
            max={Math.max(duration, 1)}
            step={0.1}
            value={Math.min(currentTime, Math.max(duration, 1))}
            onChange={(e) => applySeek(Number(e.currentTarget.value))}
            disabled={mediaStatus === 'error'}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--border)] accent-[var(--interactive-outline)] disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: `linear-gradient(to right, var(--interactive-outline) ${progressPercent}%, var(--border) ${progressPercent}%)`,
            }}
          />
        </div>

        <div className="flex flex-nowrap items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
            <Tooltip
              content={mediaStatus === 'ended' ? 'Replay' : isPlaying ? 'Pause (K)' : 'Play (K)'}
            >
              <Button
                variant="icon"
                size="compact"
                aria-label={mediaStatus === 'ended' ? 'Replay' : isPlaying ? 'Pause' : 'Play'}
                disabled={mediaStatus === 'error'}
                onClick={togglePlay}
                className="size-8 rounded-full"
              >
                <Icon
                  name={mediaStatus === 'ended' ? 'refresh' : isPlaying ? 'pause' : 'play'}
                  size={15}
                />
              </Button>
            </Tooltip>

            <Tooltip content={muted ? 'Unmute (M)' : 'Mute (M)'}>
              <Button
                variant="icon"
                size="compact"
                aria-label={muted ? 'Unmute' : 'Mute'}
                disabled={mediaStatus === 'error'}
                onClick={toggleMute}
                className="size-8 rounded-full"
              >
                <Icon name={muted ? 'volumeMute' : 'volume'} size={15} />
              </Button>
            </Tooltip>

            <span className="ml-0.5 font-mono text-[11px] whitespace-nowrap text-[var(--foreground-muted)] tabular-nums sm:ml-1 sm:text-xs">
              {formatTimeSeconds(currentTime)} / {formatTimeSeconds(duration)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <span className="hidden rounded-full border border-[var(--border)] bg-[var(--sidebar)] px-2 py-0.5 text-[10px] font-medium text-[var(--foreground-muted)] md:inline">
              {hasAudio ? 'Narrated' : 'Silent capture'}
            </span>

            {captionsUrl ? (
              <Tooltip content={captionsEnabled ? 'Hide captions (C)' : 'Show captions (C)'}>
                <Button
                  variant={captionsEnabled ? 'outline' : 'ghost'}
                  size="compact"
                  aria-label={captionsEnabled ? 'Hide captions' : 'Show captions'}
                  aria-pressed={captionsEnabled}
                  onClick={toggleCaptions}
                  className="h-7 rounded-full px-2 font-mono text-[11px]"
                >
                  CC
                </Button>
              </Tooltip>
            ) : null}

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="compact"
                  aria-label={`Playback speed ${speed}x`}
                  className="h-7 rounded-full px-2 font-mono text-[11px]"
                >
                  {speed}×
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[6.5rem]">
                {PLAYBACK_SPEEDS.map((option) => (
                  <DropdownMenuItem
                    key={option}
                    onSelect={() => handleSpeedChange(option)}
                    className="justify-between font-mono text-xs"
                  >
                    <span>{option}×</span>
                    {option === speed ? <Icon name="check" size={13} /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {pipSupported ? (
              <Tooltip content="Picture in picture">
                <Button
                  variant="icon"
                  size="compact"
                  aria-label="Toggle picture in picture"
                  onClick={() => void togglePip()}
                  className="hidden size-8 rounded-full sm:inline-flex"
                >
                  <Icon name="externalLink" size={14} />
                </Button>
              </Tooltip>
            ) : null}

            {fullscreenSupported ? (
              <Tooltip content={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}>
                <Button
                  variant="icon"
                  size="compact"
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  onClick={() => void toggleFullscreen()}
                  className="size-8 rounded-full"
                >
                  <Icon name={isFullscreen ? 'close' : 'expand'} size={14} />
                </Button>
              </Tooltip>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
});
