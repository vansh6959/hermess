"use client";

import { Repeat, Repeat1 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LiquidTooltip } from "@/components/ui/LiquidTooltip";
import { useSpotifyPlayback } from "@/components/providers/SpotifyPlaybackProvider";
import { repeatActionLabel, repeatModeLabel } from "@/lib/spotify/repeat";

/**
 * Mirrors Spotify's device repeat mode. One press cycles
 * off → repeat context → repeat track, and the button only moves after
 * Spotify accepts the change.
 */
export function SpotifyRepeatToggle({
  size = 16,
  className,
  tooltipSide = "top",
}: {
  size?: number;
  className?: string;
  tooltipSide?: "top" | "bottom";
}) {
  const { repeat, repeatAvailable, repeatBusy, cycleRepeat } =
    useSpotifyPlayback();

  const active = repeat !== "off";
  const Icon = repeat === "track" ? Repeat1 : Repeat;

  return (
    <LiquidTooltip
      label={repeatAvailable ? repeatModeLabel(repeat) : "Repeat unavailable"}
      side={tooltipSide}
    >
      <button
        type="button"
        onClick={() => void cycleRepeat()}
        aria-label={repeatActionLabel(repeat)}
        aria-pressed={active}
        aria-busy={repeatBusy || undefined}
        disabled={!repeatAvailable || repeatBusy}
        data-active={active}
        data-repeat={repeat}
        className={cn("icon-btn", className)}
      >
        <Icon size={size} />
      </button>
    </LiquidTooltip>
  );
}
