"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  GripVertical,
  Maximize2,
  PictureInPicture2,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useSpotifyPlayback } from "@/components/providers/SpotifyPlaybackProvider";
import { ArtworkImage } from "@/components/ui/ArtworkImage";
import { LiquidTooltip } from "@/components/ui/LiquidTooltip";
import { SiriPlayButton } from "./SiriPlayButton";
import { SpotifyVolumeControl } from "./SpotifyVolumeControl";
import { useMediaQuery } from "@/hooks/useEnvironment";
import { paletteStyle, useArtworkPalette } from "@/lib/palette";
import { clamp, cn, formatTime } from "@/lib/utils";

const CARD_WIDTH = 372;

export function SpotifyFloatingPlayer() {
  const {
    current,
    active,
    view,
    isPlaying,
    positionMs,
    durationMs,
    volume,
    muted,
    floatingPosition,
    setFloatingPosition,
    togglePlay,
    next,
    previous,
    openFullPlayer,
    dockPlayer,
  } = useSpotifyPlayback();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [desktopAvailable, setDesktopAvailable] = useState(false);
  const palette = useArtworkPalette(
    current?.imageUrl ?? undefined,
    { a: "#8fb9a3", b: "#14201a", c: "#070d0a" },
  );

  const cardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    moved: boolean;
    lastX: number;
    lastY: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    setDesktopAvailable(Boolean(window.hermesDesktop?.openFloating));
  }, []);

  useEffect(() => {
    if (!isDesktop || view !== "floating" || floatingPosition) return;
    const height = cardRef.current?.offsetHeight ?? 140;
    setFloatingPosition({
      x: Math.max(16, window.innerWidth - CARD_WIDTH - 28),
      y: Math.max(16, window.innerHeight - height - 118),
    });
  }, [isDesktop, floatingPosition, view, setFloatingPosition]);

  useEffect(() => {
    if (!isDesktop || !floatingPosition) return;
    const handleResize = () => {
      const height = cardRef.current?.offsetHeight ?? 140;
      setFloatingPosition({
        x: clamp(floatingPosition.x, 8, Math.max(8, window.innerWidth - CARD_WIDTH - 8)),
        y: clamp(floatingPosition.y, 8, Math.max(8, window.innerHeight - height - 8)),
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isDesktop, floatingPosition, setFloatingPosition]);

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    const onClickCapture = (event: MouseEvent) => {
      if (suppressClickRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    element.addEventListener("click", onClickCapture, true);
    return () => element.removeEventListener("click", onClickCapture, true);
  }, [view]);

  if (!active || !current || view !== "floating") return null;

  const safeDuration = Math.max(1, durationMs);
  const progress = Math.min(positionMs, safeDuration);
  const positionStyle =
    isDesktop && floatingPosition
      ? { left: floatingPosition.x, top: floatingPosition.y, width: CARD_WIDTH }
      : undefined;

  const onDragPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDesktop || !cardRef.current || event.button !== 0) return;
    // Base the drag on the committed CSS position, NOT on getBoundingClientRect:
    // the card carries a scale-in animation, and a transform makes the measured
    // rect disagree with the layout left/top, which snapped the card diagonally
    // on the first move. floatingPosition is the real left/top; the rect is only
    // a fallback for the frame before it is set.
    const rect = cardRef.current.getBoundingClientRect();
    const baseX = floatingPosition?.x ?? rect.left;
    const baseY = floatingPosition?.y ?? rect.top;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      baseX,
      baseY,
      moved: false,
      lastX: baseX,
      lastY: baseY,
    };
    // Capture is deliberately NOT taken here. While an element has pointer
    // capture the click is dispatched to that element instead of the button
    // under the pointer, which silently killed the cover and title buttons
    // inside this drag region. Capture is taken once a drag really starts.
  };

  const onDragPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !cardRef.current) return;

    const totalDx = event.clientX - drag.startX;
    const totalDy = event.clientY - drag.startY;

    if (!drag.moved) {
      if (Math.hypot(totalDx, totalDy) < 4) return;
      drag.moved = true;
      suppressClickRef.current = true;
      // Now that this is a drag and not a click, keep events coming even when
      // the cursor leaves the handle.
      event.currentTarget.setPointerCapture(event.pointerId);
      cardRef.current.style.cursor = "grabbing";
      cardRef.current.style.userSelect = "none";
      cardRef.current.style.transition = "none";
      // Promote to its own compositor layer so moving the card (with its heavy
      // drop shadow and blurred backing) never leaves a paint trail.
      cardRef.current.style.willChange = "transform";
    } else if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }

    const w = cardRef.current.offsetWidth;
    const h = cardRef.current.offsetHeight;
    const x = clamp(drag.baseX + totalDx, 8, window.innerWidth - w - 8);
    const y = clamp(drag.baseY + totalDy, 8, window.innerHeight - h - 8);
    drag.lastX = x;
    drag.lastY = y;
    // Move with a composited transform relative to the committed base, instead
    // of repainting left/top every frame. The compositor handles this cleanly,
    // so the shadow no longer ghosts behind the card.
    cardRef.current.style.transform = `translate3d(${x - drag.baseX}px, ${y - drag.baseY}px, 0)`;
  };

  const onDragPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    const card = cardRef.current;
    if (card) {
      card.style.cursor = "";
      card.style.userSelect = "";
      card.style.transition = "";
      if (drag.moved) {
        // Write the final left/top and drop the transform in the same frame, so
        // the card never flashes back to its start position before React
        // re-renders with the committed floatingPosition.
        card.style.left = `${drag.lastX}px`;
        card.style.top = `${drag.lastY}px`;
      }
      card.style.transform = "";
      card.style.willChange = "";
    }
    if (drag.moved) {
      setFloatingPosition({ x: drag.lastX, y: drag.lastY });
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 180);
    }
  };

  return (
    <div
      ref={cardRef}
      suppressHydrationWarning
      style={{ ...positionStyle, ...paletteStyle(palette) }}
      className={cn(
        "liquid-raised rim grain fixed z-[60] overflow-hidden rounded-[22px] p-3 shadow-[0_36px_90px_-30px_rgba(0,0,0,0.95)] animate-fade-in",
        isDesktop
          ? "cursor-default"
          : "inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] w-auto",
      )}
      aria-label="Floating player"
      role="region"
      data-testid="spotify-floating-player"
    >
      <div
        className="pointer-events-none absolute -left-10 -top-14 h-36 w-36 rounded-full opacity-30 blur-3xl"
        style={{ background: palette.a }}
        aria-hidden
      />

      <div className="relative flex items-start gap-2.5">
        <div
          className={cn(
            "flex min-w-0 flex-1 items-start gap-2.5",
            isDesktop && "cursor-grab",
          )}
          onPointerDown={onDragPointerDown}
          onPointerMove={onDragPointerMove}
          onPointerUp={onDragPointerUp}
          onPointerCancel={onDragPointerUp}
          onDragStart={(event) => event.preventDefault()}
        >
          <button
            type="button"
            onClick={openFullPlayer}
            className="artwork-shell player-artwork h-[52px] w-[52px] shrink-0 rounded-xl"
            aria-label="Open full player"
          >
            <ArtworkImage
              artwork={{
                src: current.imageUrl ?? "",
                alt: current.albumName || current.name,
                palette,
              }}
              alt=""
              loading="eager"
            />
          </button>

          <div className="min-w-0 flex-1 py-0.5">
            <button
              type="button"
              onClick={openFullPlayer}
              className="block min-h-6 max-w-full truncate py-0.5 text-left text-[12.5px] font-semibold tracking-tight text-white hover:underline underline-offset-4 decoration-white/30"
            >
              {current.name}
            </button>
            <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-mute)]">
              {current.artists}
            </p>
            <div className="mt-1.5 flex items-center gap-2 text-[9px] tabular-nums text-white/35">
              <span>{formatTime(Math.round(progress / 1000))}</span>
              <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <span
                  className="block h-full rounded-full bg-[var(--acid)] transition-[width] duration-200"
                  style={{ width: `${(progress / safeDuration) * 100}%` }}
                />
              </span>
              <span>
                -{formatTime(Math.max(0, Math.round((durationMs - progress) / 1000)))}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <SpotifyVolumeControl
            revealOnHover
            className="mr-0.5"
            sliderClassName="w-[52px] xl:w-[68px]"
          />
          {isDesktop && (
            <span className="mr-0.5 hidden text-white/20 xl:block" aria-hidden>
              <GripVertical size={14} />
            </span>
          )}
          {desktopAvailable && (
            <button
              type="button"
              onClick={() => {
                void window.hermesDesktop?.openFloating?.();
                dockPlayer();
              }}
              className="icon-btn h-7 w-7"
              aria-label="Pop out always on top"
            >
              <PictureInPicture2 size={13} />
            </button>
          )}
          <LiquidTooltip label="Open full player">
            <button
              type="button"
              onClick={openFullPlayer}
              className="icon-btn h-7 w-7"
              aria-label="Open full player"
            >
              <Maximize2 size={13} />
            </button>
          </LiquidTooltip>
          <LiquidTooltip label="Dock player">
            <button
              type="button"
              onClick={dockPlayer}
              className="icon-btn h-7 w-7"
              aria-label="Dock player"
            >
              <ChevronDown size={14} />
            </button>
          </LiquidTooltip>
        </div>
      </div>

      <div className="mt-1 flex items-center justify-center gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void previous()}
            className="icon-btn h-8 w-8"
            aria-label="Previous track"
          >
            <SkipBack size={14} fill="currentColor" />
          </button>
          <SiriPlayButton
            size="compact"
            playing={isPlaying}
            level={muted ? 0 : volume}
            trackId={current.id}
            onToggle={() => void togglePlay()}
          />
          <button
            type="button"
            onClick={() => void next()}
            className="icon-btn h-8 w-8"
            aria-label="Next track"
          >
            <SkipForward size={14} fill="currentColor" />
          </button>
        </div>
      </div>
    </div>
  );
}
