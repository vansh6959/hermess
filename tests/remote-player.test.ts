import { describe, expect, it, vi } from "vitest";
import {
  createRemotePlayer,
  NO_REMOTE_DEVICE_MESSAGE,
  pickRemoteDevice,
  type RemotePlaybackDevice,
} from "@/lib/spotify/remote-player";
import { resolvePlaybackMode } from "@/lib/spotify/playback-mode";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const track = {
  id: "t1",
  uri: "spotify:track:t1",
  name: "First Song",
  artists: [{ name: "Artist One" }],
  album: { name: "Album One", images: [{ url: "https://img/one" }] },
  duration_ms: 180_000,
};

const nextTrack = {
  ...track,
  id: "t2",
  uri: "spotify:track:t2",
  name: "Second Song",
};

const device: RemotePlaybackDevice = {
  id: "d1",
  name: "Hermes Web Player",
  type: "Computer",
  is_active: true,
};

describe("playback mode", () => {
  it("uses the SDK on desktop pointers", () => {
    expect(resolvePlaybackMode({ width: 1440 })).toBe("sdk");
  });

  it("uses remote mode on phones and inside Capacitor", () => {
    expect(resolvePlaybackMode({ width: 390, coarsePointer: true })).toBe(
      "remote",
    );
    expect(resolvePlaybackMode({ width: 1440, capacitor: true })).toBe(
      "remote",
    );
  });

  it("honours explicit overrides", () => {
    expect(
      resolvePlaybackMode({
        search: "?mode=sdk",
        width: 390,
        coarsePointer: true,
      }),
    ).toBe("sdk");
    expect(resolvePlaybackMode({ search: "?mode=remote" })).toBe("remote");
  });
});

describe("remote device selection", () => {
  it("prefers the active device, then Hermes, then a computer", () => {
    expect(
      pickRemoteDevice([
        { id: "phone", name: "Pixel", type: "Smartphone" },
        { id: "pc", name: "Hermes Web Player", type: "Computer" },
        { id: "active", name: "Living Room", type: "Speaker", is_active: true },
      ])?.id,
    ).toBe("active");

    expect(
      pickRemoteDevice([
        { id: "phone", name: "Pixel", type: "Smartphone" },
        { id: "pc", name: "Hermes Web Player", type: "Computer" },
      ])?.id,
    ).toBe("pc");
  });

  it("skips restricted devices", () => {
    expect(
      pickRemoteDevice([
        { id: "locked", name: "Locked", is_restricted: true, is_active: true },
        { id: "ok", name: "Speaker", type: "Speaker" },
      ])?.id,
    ).toBe("ok");
  });

  it("returns null when no device is available", () => {
    expect(pickRemoteDevice([])).toBeNull();
  });
});

describe("remote player", () => {
  it("connects to the active device and reports it", async () => {
    const fetcher = vi.fn(async () => json({ devices: [device] }));
    const onDevice = vi.fn();
    const player = createRemotePlayer({
      getToken: async () => "token",
      onDevice,
      fetcher: fetcher as typeof fetch,
    });

    await expect(player.connect()).resolves.toBe(true);
    expect(onDevice).toHaveBeenCalledWith(device);
  });

  it("returns false when no device is available", async () => {
    const fetcher = vi.fn(async () => json({ devices: [] }));
    const player = createRemotePlayer({
      getToken: async () => "token",
      fetcher: fetcher as typeof fetch,
    });

    await expect(player.connect()).resolves.toBe(false);
  });

  it("maps player state and queue into the SDK shape", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/me/player/queue")) {
        return json({ queue: [nextTrack] });
      }
      return json({
        is_playing: true,
        progress_ms: 42_000,
        device,
        item: track,
      });
    });
    const player = createRemotePlayer({
      getToken: async () => "token",
      fetcher: fetcher as typeof fetch,
    });

    const state = await player.getCurrentState();
    expect(state).toMatchObject({
      paused: false,
      position: 42_000,
      duration: 180_000,
      track_window: {
        current_track: {
          id: "t1",
          name: "First Song",
          artists: [{ name: "Artist One" }],
          album: { name: "Album One" },
        },
      },
    });
    expect(state?.track_window.next_tracks?.[0]?.id).toBe("t2");
  });

  it("reuses the queue for repeated state reads", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/me/player/queue")) {
        return json({ queue: [nextTrack] });
      }
      return json({
        is_playing: true,
        progress_ms: 1_000,
        device,
        item: track,
      });
    });
    const player = createRemotePlayer({
      getToken: async () => "token",
      fetcher: fetcher as typeof fetch,
    });

    await player.getCurrentState();
    await player.getCurrentState();

    const queueCalls = fetcher.mock.calls.filter(([input]) =>
      String(input).includes("/me/player/queue"),
    );
    expect(queueCalls).toHaveLength(1);
  });

  it("sends transport controls to the selected device", async () => {
    const calls: { url: string; method?: string }[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method });
      if (url.includes("/me/player/devices")) return json({ devices: [device] });
      return new Response(null, { status: 204 });
    });
    const player = createRemotePlayer({
      getToken: async () => "token",
      fetcher: fetcher as typeof fetch,
    });

    await player.connect();
    await player.nextTrack();
    await player.previousTrack();
    await player.seek(12_500);
    await player.setVolume(0.35);

    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: expect.stringContaining(
            "/me/player/next?device_id=d1",
          ),
          method: "POST",
        }),
        expect.objectContaining({
          url: expect.stringContaining(
            "/me/player/previous?device_id=d1",
          ),
          method: "POST",
        }),
        expect.objectContaining({
          url: expect.stringContaining(
            "/me/player/seek?position_ms=12500&device_id=d1",
          ),
          method: "PUT",
        }),
        expect.objectContaining({
          url: expect.stringContaining(
            "/me/player/volume?volume_percent=35&device_id=d1",
          ),
          method: "PUT",
        }),
      ]),
    );
  });

  it("refreshes the token after a 401", async () => {
    const getToken = vi.fn(async (force?: boolean) =>
      force ? "fresh" : "stale",
    );
    let playCalls = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/me/player/devices")) return json({ devices: [device] });
      if (url.includes("/me/player/next")) {
        playCalls += 1;
        return new Response(null, { status: playCalls === 1 ? 401 : 204 });
      }
      return new Response(null, { status: 204 });
    });
    const player = createRemotePlayer({
      getToken,
      fetcher: fetcher as typeof fetch,
    });

    await player.connect();
    await player.nextTrack();

    expect(getToken).toHaveBeenCalledWith(true);
    expect(playCalls).toBe(2);
  });

  it("reports a clear error when controls run without a device", async () => {
    const fetcher = vi.fn(async () => json({ devices: [] }));
    const player = createRemotePlayer({
      getToken: async () => "token",
      fetcher: fetcher as typeof fetch,
    });

    await expect(player.nextTrack()).rejects.toThrow(NO_REMOTE_DEVICE_MESSAGE);
  });

  describe("a chosen device", () => {
    const speaker: RemotePlaybackDevice = {
      id: "d2",
      name: "Kitchen speaker",
      type: "Speaker",
    };

    it("controls the device the listener picked, not the active one", async () => {
      const controlUrls: string[] = [];
      const fetcher = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/me/player/devices")) {
          return json({ devices: [device, speaker] });
        }
        controlUrls.push(url);
        return json({});
      });

      const player = createRemotePlayer({
        getToken: async () => "token",
        fetcher: fetcher as typeof fetch,
        deviceId: "d2",
      });

      await player.nextTrack();

      // d1 is the active device; the pick must win over it.
      expect(controlUrls[0]).toContain("device_id=d2");
      expect(controlUrls[0]).not.toContain("device_id=d1");
    });

    it("connects to the chosen device even when another is active", async () => {
      const onDevice = vi.fn();
      const fetcher = vi.fn(async () => json({ devices: [device, speaker] }));

      const player = createRemotePlayer({
        getToken: async () => "token",
        onDevice,
        fetcher: fetcher as typeof fetch,
        deviceId: "d2",
      });

      await expect(player.connect()).resolves.toBe(true);
      expect(onDevice).toHaveBeenCalledWith(speaker);
    });

    it("falls back to picking a device when the chosen one is gone", async () => {
      const onDevice = vi.fn();
      const fetcher = vi.fn(async () => json({ devices: [device] }));

      const player = createRemotePlayer({
        getToken: async () => "token",
        onDevice,
        fetcher: fetcher as typeof fetch,
        deviceId: "vanished",
      });

      await expect(player.connect()).resolves.toBe(true);
      expect(onDevice).toHaveBeenCalledWith(device);
    });
  });
});
