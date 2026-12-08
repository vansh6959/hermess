/**
 * Spotify Connect devices, as Hermes shows them in the device picker.
 *
 * Spotify owns the device list and which one is active; Hermes only mirrors it
 * and asks for a transfer. Nothing here invents a device or a state.
 */
export interface SpotifyPlaybackDevice {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  /** Restricted devices accept no Web API control, so they cannot be chosen. */
  isRestricted: boolean;
  /** True for the Web Playback SDK device this browser tab owns. */
  isThisDevice: boolean;
  volumePercent: number | null;
}

interface RawDevice {
  id?: string | null;
  name?: string | null;
  type?: string | null;
  is_active?: boolean | null;
  is_restricted?: boolean | null;
  volume_percent?: number | null;
}

function label(type: string | null | undefined): string {
  switch ((type ?? "").toLowerCase()) {
    case "computer":
      return "Computer";
    case "smartphone":
      return "Phone";
    case "tablet":
      return "Tablet";
    case "speaker":
      return "Speaker";
    case "tv":
    case "castvideo":
      return "TV";
    case "castaudio":
      return "Cast";
    case "automobile":
      return "Car";
    case "gameconsole":
      return "Console";
    default:
      return "Device";
  }
}

export function describeDeviceType(type: string | null | undefined): string {
  return label(type);
}

/**
 * Maps Spotify's `/me/player/devices` payload. Devices without an id cannot be
 * targeted by a transfer, so they are dropped rather than shown as dead rows.
 */
export function mapSpotifyDevices(
  payload: unknown,
  thisDeviceId: string | null,
): SpotifyPlaybackDevice[] {
  const raw =
    payload && typeof payload === "object"
      ? (payload as { devices?: unknown }).devices
      : null;
  if (!Array.isArray(raw)) return [];

  const devices: SpotifyPlaybackDevice[] = [];
  for (const entry of raw as RawDevice[]) {
    if (!entry || typeof entry !== "object") continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!id) continue;
    devices.push({
      id,
      name: entry.name?.trim() || "Unknown device",
      type: label(entry.type),
      isActive: entry.is_active === true,
      isRestricted: entry.is_restricted === true,
      isThisDevice: Boolean(thisDeviceId) && id === thisDeviceId,
      volumePercent:
        typeof entry.volume_percent === "number" ? entry.volume_percent : null,
    });
  }

  return sortSpotifyDevices(devices);
}

/**
 * This browser first, then whatever is playing, then by name. The device the
 * listener is sitting at is the one they most often want.
 */
export function sortSpotifyDevices(
  devices: readonly SpotifyPlaybackDevice[],
): SpotifyPlaybackDevice[] {
  return [...devices].sort((a, b) => {
    if (a.isThisDevice !== b.isThisDevice) return a.isThisDevice ? -1 : 1;
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function activeDeviceId(
  devices: readonly SpotifyPlaybackDevice[],
): string | null {
  return devices.find((device) => device.isActive)?.id ?? null;
}
