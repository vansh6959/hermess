import type { SpotifyNowPlaying } from "./playback-types";
import type { SpotifyTrackResult } from "./types";

// Album and artist plays used to refetch the whole collection on every click,
// so starting one was never faster than a cold round trip. Hovering a card
// warms this cache, which mirrors the album-sheet cache in `album-tracks.ts`.
const TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 40;

const cache = new Map<string, { at: number; tracks: SpotifyNowPlaying[] }>();
const pending = new Map<string, Promise<SpotifyNowPlaying[]>>();

function toNowPlaying(track: SpotifyTrackResult): SpotifyNowPlaying {
  return {
    id: track.id,
    name: track.name,
    artists: track.artists,
    albumName: track.albumName,
    imageUrl: track.imageUrl,
    durationMs: track.durationMs,
    spotifyUrl: track.spotifyUrl,
  };
}

function readCollection(url: string): SpotifyNowPlaying[] | null {
  const entry = cache.get(url);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    cache.delete(url);
    return null;
  }
  // Callers hand the queue to the player, which owns it from then on; each
  // caller gets its own array so a cached collection cannot be mutated.
  return [...entry.tracks];
}

function remember(url: string, tracks: SpotifyNowPlaying[]): void {
  cache.set(url, { at: Date.now(), tracks });
  if (cache.size > MAX_ENTRIES) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) cache.delete(oldest[0]);
  }
}

function loadTracks(url: string): Promise<SpotifyNowPlaying[]> {
  const cached = readCollection(url);
  if (cached) return Promise.resolve(cached);

  const active = pending.get(url);
  if (active) return active.then((tracks) => [...tracks]);

  const request = fetch(url, { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) throw new Error("Could not load the collection.");
      const payload = (await response.json()) as {
        tracks?: SpotifyTrackResult[];
      };
      const tracks = (payload.tracks ?? [])
        .filter((track): track is SpotifyTrackResult => Boolean(track?.id))
        .map(toNowPlaying);
      if (tracks.length === 0) throw new Error("The collection is empty.");
      remember(url, tracks);
      return tracks;
    })
    .finally(() => {
      if (pending.get(url) === request) pending.delete(url);
    });

  pending.set(url, request);
  return request.then((tracks) => [...tracks]);
}

function albumUrl(albumId: string): string {
  return `/api/spotify/album?album=${encodeURIComponent(albumId)}`;
}

function artistUrl(artistId: string): string {
  return `/api/spotify/artist?id=${encodeURIComponent(artistId)}`;
}

export function loadAlbumQueue(albumId: string): Promise<SpotifyNowPlaying[]> {
  return loadTracks(albumUrl(albumId));
}

export function loadArtistQueue(
  artistId: string,
): Promise<SpotifyNowPlaying[]> {
  return loadTracks(artistUrl(artistId));
}

function prefetch(url: string): void {
  if (readCollection(url) || pending.has(url)) return;
  void loadTracks(url).catch(() => undefined);
}

export function prefetchAlbumQueue(albumId: string): void {
  if (!albumId) return;
  prefetch(albumUrl(albumId));
}

export function prefetchArtistQueue(artistId: string): void {
  if (!artistId) return;
  prefetch(artistUrl(artistId));
}
