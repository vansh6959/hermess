import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadAlbumQueue,
  loadArtistQueue,
  prefetchAlbumQueue,
  prefetchArtistQueue,
} from "@/lib/spotify/playback-collections";

function track(id: string) {
  return {
    id,
    name: `Track ${id}`,
    artists: "Test Artist",
    albumName: "Test Album",
    imageUrl: null,
    durationMs: 180_000,
    spotifyUrl: `https://open.spotify.com/track/${id}`,
    explicit: false,
  };
}

/** Stubs fetch with a tracks payload and records every requested URL. */
function captureFetch(tracks = [track("one"), track("two")]): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ tracks }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  return urls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

// The cache lives at module scope, so every test uses its own ids.
describe("playback collections", () => {
  it("plays a prefetched album without fetching it again", async () => {
    const urls = captureFetch();
    prefetchAlbumQueue("album-prefetched");
    const queue = await loadAlbumQueue("album-prefetched");

    expect(queue).toHaveLength(2);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("album=album-prefetched");
  });

  it("serves a repeated album play from the cache", async () => {
    const urls = captureFetch();
    await loadAlbumQueue("album-repeat");
    const second = await loadAlbumQueue("album-repeat");

    expect(second.map((item) => item.id)).toEqual(["one", "two"]);
    expect(urls).toHaveLength(1);
  });

  it("shares one request between concurrent loads", async () => {
    const urls = captureFetch();
    const [first, second] = await Promise.all([
      loadAlbumQueue("album-concurrent"),
      loadAlbumQueue("album-concurrent"),
    ]);

    expect(urls).toHaveLength(1);
    expect(first).not.toBe(second);
    expect(first.map((item) => item.id)).toEqual(second.map((item) => item.id));
  });

  it("gives every caller its own queue array", async () => {
    captureFetch();
    const first = await loadAlbumQueue("album-isolated");
    first.pop();
    const second = await loadAlbumQueue("album-isolated");

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
  });

  it("caches a prefetched artist queue", async () => {
    const urls = captureFetch();
    prefetchArtistQueue("artist-prefetched");
    const queue = await loadArtistQueue("artist-prefetched");

    expect(queue).toHaveLength(2);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("id=artist-prefetched");
  });

  it("does not cache an empty collection", async () => {
    const empty = captureFetch([]);
    await expect(loadAlbumQueue("album-empty")).rejects.toThrow(
      "The collection is empty.",
    );
    expect(empty).toHaveLength(1);

    const retry = captureFetch();
    const queue = await loadAlbumQueue("album-empty");
    expect(queue).toHaveLength(2);
    expect(retry).toHaveLength(1);
  });

  it("does not cache a failed request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 502 })),
    );
    await expect(loadAlbumQueue("album-failed")).rejects.toThrow(
      "Could not load the collection.",
    );

    const retry = captureFetch();
    const queue = await loadAlbumQueue("album-failed");
    expect(queue).toHaveLength(2);
    expect(retry).toHaveLength(1);
  });
});
