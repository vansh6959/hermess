import { describe, expect, it } from "vitest";
import {
  activeDeviceId,
  describeDeviceType,
  mapSpotifyDevices,
  sortSpotifyDevices,
  type SpotifyPlaybackDevice,
} from "@/lib/spotify/devices";

function device(
  overrides: Partial<SpotifyPlaybackDevice> & { id: string; name: string },
): SpotifyPlaybackDevice {
  return {
    type: "Computer",
    isActive: false,
    isRestricted: false,
    isThisDevice: false,
    volumePercent: null,
    ...overrides,
  };
}

describe("mapSpotifyDevices", () => {
  it("maps Spotify's payload and marks this browser's device", () => {
    const mapped = mapSpotifyDevices(
      {
        devices: [
          {
            id: "phone",
            name: "Pixel",
            type: "Smartphone",
            is_active: true,
            volume_percent: 70,
          },
          { id: "web", name: "Hermes Web Player", type: "Computer" },
        ],
      },
      "web",
    );

    expect(mapped).toHaveLength(2);
    const web = mapped.find((entry) => entry.id === "web");
    const phone = mapped.find((entry) => entry.id === "phone");
    expect(web?.isThisDevice).toBe(true);
    expect(phone?.isThisDevice).toBe(false);
    expect(phone?.isActive).toBe(true);
    expect(phone?.type).toBe("Phone");
    expect(phone?.volumePercent).toBe(70);
  });

  it("drops devices with no id, since a transfer cannot target them", () => {
    const mapped = mapSpotifyDevices(
      {
        devices: [
          { id: null, name: "Unavailable", type: "Speaker" },
          { id: "ok", name: "Kitchen", type: "Speaker" },
        ],
      },
      null,
    );

    expect(mapped.map((entry) => entry.id)).toEqual(["ok"]);
  });

  it("keeps restricted devices but marks them", () => {
    const mapped = mapSpotifyDevices(
      { devices: [{ id: "tv", name: "Living room", is_restricted: true }] },
      null,
    );

    expect(mapped[0]?.isRestricted).toBe(true);
  });

  it("returns nothing for an unusable payload", () => {
    expect(mapSpotifyDevices(null, null)).toEqual([]);
    expect(mapSpotifyDevices({}, null)).toEqual([]);
    expect(mapSpotifyDevices({ devices: "nope" }, null)).toEqual([]);
  });

  it("names a device with no name rather than rendering an empty row", () => {
    const mapped = mapSpotifyDevices(
      { devices: [{ id: "x", name: "   " }] },
      null,
    );
    expect(mapped[0]?.name).toBe("Unknown device");
  });
});

describe("sortSpotifyDevices", () => {
  it("puts this browser first, then what is playing, then names", () => {
    const sorted = sortSpotifyDevices([
      device({ id: "c", name: "Zen speaker" }),
      device({ id: "b", name: "Phone", isActive: true }),
      device({ id: "a", name: "Alpha" }),
      device({ id: "me", name: "Hermes Web Player", isThisDevice: true }),
    ]);

    expect(sorted.map((entry) => entry.id)).toEqual(["me", "b", "a", "c"]);
  });
});

describe("activeDeviceId", () => {
  it("reports the active device, or nothing when none is", () => {
    expect(
      activeDeviceId([
        device({ id: "a", name: "A" }),
        device({ id: "b", name: "B", isActive: true }),
      ]),
    ).toBe("b");
    expect(activeDeviceId([device({ id: "a", name: "A" })])).toBeNull();
    expect(activeDeviceId([])).toBeNull();
  });
});

describe("describeDeviceType", () => {
  it("uses plain words for Spotify's type codes", () => {
    expect(describeDeviceType("Smartphone")).toBe("Phone");
    expect(describeDeviceType("CastAudio")).toBe("Cast");
    expect(describeDeviceType("automobile")).toBe("Car");
    expect(describeDeviceType("something-new")).toBe("Device");
    expect(describeDeviceType(null)).toBe("Device");
  });
});
