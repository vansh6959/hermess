"use client";

import { useEffect } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { LiquidTooltip } from "@/components/ui/LiquidTooltip";
import { useSpotifySession } from "@/components/providers/SpotifyPlaybackProvider";
import { useSavedTracksStore } from "@/store/saved-tracks";

/**
 * Adds or removes one track from the connected account's Liked Songs. The
 * control is only rendered when the session actually granted library editing,
 * so a reconnect prompt never masquerades as a working button.
 *
 * `variant: "row"` matches the song-row action cluster (no tooltip, reveal on
 * row hover); the default matches the player transport surfaces.
 */
export function SpotifySaveButton({
  trackId,
  trackLabel,
  size = 16,
  className,
  tooltipSide = "top",
  variant = "player",
}: {
  trackId: string | null | undefined;
  /** Included in the accessible name so rows in a list are distinguishable. */
  trackLabel?: string;
  size?: number;
  className?: string;
  tooltipSide?: "top" | "bottom";
  variant?: "player" | "row";
}) {
  const { session } = useSpotifySession();
  const saved = useSavedTracksStore((state) =>
    trackId ? state.saved[trackId] : undefined,
  );
  const pending = useSavedTracksStore((state) =>
    trackId ? Boolean(state.pending[trackId]) : false,
  );
  const ensureStatus = useSavedTracksStore((state) => state.ensureStatus);
  const toggleSaved = useSavedTracksStore((state) => state.toggleSaved);

  const canModify = Boolean(session?.connected && session.canModifyLibrary);

  useEffect(() => {
    if (!canModify || !trackId) return;
    ensureStatus([trackId]);
  }, [canModify, ensureStatus, trackId]);

  if (!canModify || !trackId) return null;

  const isSaved = saved === true;
  const action = isSaved ? "Remove" : "Add";
  const label = trackLabel
    ? `${action} ${trackLabel} ${isSaved ? "from" : "to"} Liked Songs`
    : `${action} ${isSaved ? "from" : "to"} Liked Songs`;

  const button = (
    <button
      type="button"
      onClick={(event) => {
        // Rows put the play action on the row itself.
        event.stopPropagation();
        void toggleSaved(trackId);
      }}
      aria-label={label}
      aria-pressed={isSaved}
      aria-busy={pending || undefined}
      disabled={pending}
      data-active={isSaved}
      data-saved={isSaved}
      className={cn(
        variant === "row"
          ? "grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/40 transition hover:bg-white/10 hover:text-[#8df0ad]"
          : "icon-btn",
        isSaved && "!text-[var(--acid)]",
        className,
      )}
    >
      <Heart size={size} fill={isSaved ? "currentColor" : "none"} aria-hidden />
    </button>
  );

  // A row already names the track in its own label; a second tooltip in a long
  // list is noise.
  if (variant === "row") return button;

  return (
    <LiquidTooltip label={label} side={tooltipSide}>
      {button}
    </LiquidTooltip>
  );
}
