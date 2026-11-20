/**
 * Spotify's repeat state is a device setting with three values. Hermes mirrors
 * it rather than inventing a local loop, exactly as it does for shuffle.
 */
export type SpotifyRepeatMode = "off" | "context" | "track";

const MODES: readonly SpotifyRepeatMode[] = ["off", "context", "track"];

export function isRepeatMode(value: unknown): value is SpotifyRepeatMode {
  return (
    typeof value === "string" && MODES.includes(value as SpotifyRepeatMode)
  );
}

/**
 * The cycle every Spotify client uses: off → repeat the context → repeat this
 * track → off. Cycling is what a single button press means.
 */
export function nextRepeatMode(mode: SpotifyRepeatMode): SpotifyRepeatMode {
  const index = MODES.indexOf(mode);
  return MODES[(index + 1) % MODES.length] ?? "off";
}

export function repeatModeLabel(mode: SpotifyRepeatMode): string {
  switch (mode) {
    case "context":
      return "Repeat on";
    case "track":
      return "Repeat one";
    default:
      return "Repeat";
  }
}

/** The accessible action label: what pressing the button will do next. */
export function repeatActionLabel(mode: SpotifyRepeatMode): string {
  switch (mode) {
    case "off":
      return "Turn on repeat";
    case "context":
      return "Repeat this track only";
    default:
      return "Turn off repeat";
  }
}
