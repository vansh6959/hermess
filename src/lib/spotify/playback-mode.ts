export interface PlaybackModeSignals {
  search?: string;
  coarsePointer?: boolean;
  width?: number;
  capacitor?: boolean;
}

export function resolvePlaybackMode({
  search = "",
  coarsePointer = false,
  width = 1280,
  capacitor = false,
}: PlaybackModeSignals): "remote" | "sdk" {
  const override = new URLSearchParams(search).get("mode");
  if (override === "remote") return "remote";
  if (override === "sdk") return "sdk";
  if (capacitor) return "remote";
  return coarsePointer && width <= 1024 ? "remote" : "sdk";
}

export function shouldUseRemotePlayback(): boolean {
  if (typeof window === "undefined") return false;
  const capacitor = "Capacitor" in (window as Window & { Capacitor?: unknown });
  return (
    resolvePlaybackMode({
      search: window.location.search,
      coarsePointer: window.matchMedia("(pointer: coarse)").matches,
      width: window.innerWidth,
      capacitor,
    }) === "remote"
  );
}
