const API_BASE = "https://api.spotify.com/v1";

export const NO_REMOTE_DEVICE_MESSAGE =
  "No Spotify device is available. Open Spotify or Hermes on another device, then try again.";

export interface RemotePlaybackDevice {
  id: string;
  name: string;
  type?: string;
  is_active?: boolean;
  is_restricted?: boolean;
}

interface RemoteImage {
  url: string;
  width?: number | null;
  height?: number | null;
}

interface RemoteItem {
  id?: string | null;
  uri?: string;
  name?: string;
  type?: string;
  duration_ms?: number;
  artists?: { name?: string }[];
  album?: { name?: string; images?: RemoteImage[] };
  show?: { name?: string; images?: RemoteImage[] };
}

interface RemotePlayerBody {
  is_playing?: boolean;
  progress_ms?: number;
  device?: RemotePlaybackDevice;
  item?: RemoteItem | null;
}

interface RemoteQueueBody {
  queue?: RemoteItem[];
}

interface RemoteDevicesBody {
  devices?: RemotePlaybackDevice[];
}

interface RemotePlayerOptions {
  getToken: (force?: boolean) => Promise<string>;
  onDevice?: (device: RemotePlaybackDevice | null) => void;
  fetcher?: typeof fetch;
  /**
   * Control this device instead of auto-picking one. The device picker passes
   * the device the listener chose; without it the player picks as before.
   */
  deviceId?: string | null;
}

export function pickRemoteDevice(
  devices: readonly RemotePlaybackDevice[],
): RemotePlaybackDevice | null {
  const available = devices.filter(
    (device) => Boolean(device.id) && !device.is_restricted,
  );
  return (
    available.find((device) => device.is_active) ??
    available.find((device) => /hermes/i.test(device.name)) ??
    available.find((device) => device.type === "Computer") ??
    available[0] ??
    null
  );
}

function mapRemoteItem(item: RemoteItem): SpotifySdkTrack | null {
  if (!item.id) return null;
  const images = item.album?.images ?? item.show?.images ?? [];
  const artists =
    item.artists
      ?.map((artist) => artist.name)
      .filter((name): name is string => Boolean(name)) ?? [];
  return {
    id: item.id,
    uri: item.uri ?? `spotify:track:${item.id}`,
    name: item.name ?? "Unknown track",
    artists: artists.map((name) => ({ name })),
    album: {
      name: item.album?.name ?? item.show?.name ?? "",
      images,
    },
  };
}

export function createRemotePlayer({
  getToken,
  onDevice,
  fetcher = fetch,
  deviceId: pinnedDeviceId = null,
}: RemotePlayerOptions): SpotifySdkPlayer {
  let deviceId: string | null = pinnedDeviceId;
  let lastPaused = true;
  let queueTracks: SpotifySdkTrack[] = [];
  let queueTrackId: string | null = null;
  let queueReadAt = 0;

  const request = async (path: string, init: RequestInit = {}) => {
    const send = (token: string) =>
      fetcher(`${API_BASE}${path}`, {
        ...init,
        cache: "no-store",
        headers: {
          ...init.headers,
          Authorization: `Bearer ${token}`,
        },
      });
    let token = await getToken(false);
    let response = await send(token);
    if (response.status === 401) {
      token = await getToken(true);
      response = await send(token);
    }
    return response;
  };

  const readDevices = async () => {
    const response = await request("/me/player/devices");
    if (!response.ok) return [];
    const body = (await response.json().catch(() => ({}))) as RemoteDevicesBody;
    return body.devices ?? [];
  };

  const selectDevice = async (force = false) => {
    if (deviceId && !force) return deviceId;
    const devices = await readDevices();
    // A chosen device is re-checked against the list rather than auto-replaced;
    // only when it is really gone does the player fall back to picking one.
    const device =
      (pinnedDeviceId
        ? devices.find((entry) => entry.id === pinnedDeviceId)
        : null) ?? pickRemoteDevice(devices);
    deviceId = device?.id ?? null;
    onDevice?.(device ?? null);
    return deviceId;
  };

  const control = async (
    path: string,
    method: "POST" | "PUT",
  ): Promise<Response | null> => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const id = await selectDevice(attempt > 0);
      if (!id) throw new Error(NO_REMOTE_DEVICE_MESSAGE);
      const separator = path.includes("?") ? "&" : "?";
      const response = await request(
        `${path}${separator}device_id=${encodeURIComponent(id)}`,
        { method },
      );
      if (response.status === 404 && attempt === 0) {
        deviceId = null;
        onDevice?.(null);
        continue;
      }
      return response;
    }
    throw new Error(NO_REMOTE_DEVICE_MESSAGE);
  };

  const getCurrentState = async (): Promise<SpotifySdkPlayerState | null> => {
    const response = await request(
      "/me/player?additional_types=track,episode",
    );
    if (!response.ok) return null;
    if (response.status === 204) return null;
    const body = (await response.json().catch(() => null)) as
      | RemotePlayerBody
      | null;
    if (!body?.item) return null;

    if (body.device?.id && body.device.id !== deviceId) {
      deviceId = body.device.id;
      onDevice?.(body.device);
    }

    const track = mapRemoteItem(body.item);
    if (!track) return null;

    let nextTracks = queueTracks;
    const queueStale =
      (track.id ?? null) !== queueTrackId ||
      Date.now() - queueReadAt > 8_000;
    if (queueStale) {
      try {
        const queueResponse = await request("/me/player/queue");
        if (queueResponse.ok) {
          const queueBody = (await queueResponse.json().catch(() => ({}))) as
            | RemoteQueueBody
            | null;
          nextTracks = (queueBody?.queue ?? [])
            .map(mapRemoteItem)
            .filter((item): item is SpotifySdkTrack => item !== null);
          queueTracks = nextTracks;
          queueTrackId = track.id ?? null;
          queueReadAt = Date.now();
        }
      } catch {
        // The queue is optional; current playback still renders without it.
      }
    }

    lastPaused = !body.is_playing;
    return {
      paused: lastPaused,
      position: Math.max(0, body.progress_ms ?? 0),
      duration: Math.max(0, body.item.duration_ms ?? 0),
      track_window: {
        current_track: track,
        previous_tracks: [],
        next_tracks: nextTracks,
      },
    };
  };

  const pause = async () => {
    const response = await control("/me/player/pause", "PUT");
    if (response && !response.ok && response.status !== 403) {
      throw new Error("Could not pause playback on the remote device.");
    }
    lastPaused = true;
  };

  const resume = async () => {
    const response = await control("/me/player/play", "PUT");
    if (response && !response.ok) {
      throw new Error("Could not resume playback on the remote device.");
    }
    lastPaused = false;
  };

  return {
    async connect() {
      return Boolean(await selectDevice(true));
    },
    disconnect() {
      deviceId = null;
      onDevice?.(null);
    },
    addListener() {
      return true;
    },
    removeListener() {
      return true;
    },
    getCurrentState,
    async togglePlay() {
      const state = await getCurrentState();
      if (!state) throw new Error(NO_REMOTE_DEVICE_MESSAGE);
      if (state.paused) await resume();
      else await pause();
    },
    pause,
    resume,
    async nextTrack() {
      const response = await control("/me/player/next", "POST");
      if (response && !response.ok && response.status !== 404) {
        throw new Error("Could not skip forward on the remote device.");
      }
    },
    async previousTrack() {
      const response = await control("/me/player/previous", "POST");
      if (response && !response.ok && response.status !== 404) {
        throw new Error("Could not skip back on the remote device.");
      }
    },
    async seek(positionMs: number) {
      const position = Math.max(0, Math.round(positionMs));
      const response = await control(
        `/me/player/seek?position_ms=${position}`,
        "PUT",
      );
      if (response && !response.ok && response.status !== 403) {
        throw new Error("Could not seek on the remote device.");
      }
    },
    async setVolume(volume: number) {
      const percent = Math.round(Math.min(1, Math.max(0, volume)) * 100);
      const response = await control(
        `/me/player/volume?volume_percent=${percent}`,
        "PUT",
      );
      // Some Connect devices refuse remote volume control; that is not fatal.
      if (response && !response.ok && response.status !== 403) {
        throw new Error("Could not change the remote device volume.");
      }
    },
  };
}
