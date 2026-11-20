import { describe, expect, it } from "vitest";
import {
  isRepeatMode,
  nextRepeatMode,
  repeatActionLabel,
  repeatModeLabel,
  type SpotifyRepeatMode,
} from "@/lib/spotify/repeat";

describe("repeat mode", () => {
  it("cycles off → context → track → off like every Spotify client", () => {
    expect(nextRepeatMode("off")).toBe("context");
    expect(nextRepeatMode("context")).toBe("track");
    expect(nextRepeatMode("track")).toBe("off");
  });

  it("returns to the starting mode after three presses", () => {
    const start: SpotifyRepeatMode = "off";
    const after = nextRepeatMode(nextRepeatMode(nextRepeatMode(start)));
    expect(after).toBe(start);
  });

  it("accepts only Spotify's three repeat states", () => {
    expect(isRepeatMode("off")).toBe(true);
    expect(isRepeatMode("context")).toBe(true);
    expect(isRepeatMode("track")).toBe(true);
    expect(isRepeatMode("all")).toBe(false);
    expect(isRepeatMode("")).toBe(false);
    expect(isRepeatMode(undefined)).toBe(false);
    expect(isRepeatMode(null)).toBe(false);
    expect(isRepeatMode(true)).toBe(false);
  });

  it("names the current state and the next action distinctly", () => {
    expect(repeatModeLabel("off")).toBe("Repeat");
    expect(repeatModeLabel("context")).toBe("Repeat on");
    expect(repeatModeLabel("track")).toBe("Repeat one");

    // The accessible label describes what the press will do, not the state.
    expect(repeatActionLabel("off")).toBe("Turn on repeat");
    expect(repeatActionLabel("context")).toBe("Repeat this track only");
    expect(repeatActionLabel("track")).toBe("Turn off repeat");
  });
});
