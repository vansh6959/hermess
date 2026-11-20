import "server-only";
import { SpotifyApiError } from "./server";

const API = "https://api.spotify.com/v1";
const TIMEOUT_MS = 12_000;

// Spotify accepts at most 50 ids per Liked Songs request.
export const SAVED_TRACKS_BATCH = 50;

function errorForResponse(response: Response): SpotifyApiError {
  if (response.status === 429) {
    const value = Number(response.headers.get("retry-after"));
    const retryAfter =
      Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined;
    return new SpotifyApiError(
      "rate_limited",
      retryAfter
        ? `Spotify is rate-limiting library changes. Try again in ${retryAfter}s.`
        : "Spotify is rate-limiting library changes. Try again shortly.",
      { status: 429, retryAfter },
    );
  }
  if (response.status === 401) {
    return new SpotifyApiError(
      "unauthorized",
      "Your Spotify session expired. Reconnect your account.",
      { status: 401 },
    );
  }
  if (response.status === 403) {
    return new SpotifyApiError(
      "forbidden",
      "Spotify rejected this library change. Reconnect Spotify to grant Liked Songs editing.",
      { status: 403 },
    );
  }
  return new SpotifyApiError(
    "unavailable",
    "Spotify could not complete the Liked Songs change.",
    { status: response.status },
  );
}

async function spotifyFetch(
  token: string,
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", "application/json");

  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new SpotifyApiError(
      "network",
      "Could not reach Spotify. Check the connection and try again.",
    );
  }
  if (!response.ok) throw errorForResponse(response);
  return response;
}

/**
 * Reads whether each track is in the user's Liked Songs. The result maps every
 * requested id, so a caller never has to align two arrays by position.
 */
export async function checkSavedTracks(
  token: string,
  trackIds: readonly string[],
): Promise<Record<string, boolean>> {
  const unique = [...new Set(trackIds)];
  if (unique.length === 0) return {};
  if (unique.length > SAVED_TRACKS_BATCH) {
    throw new SpotifyApiError(
      "invalid_query",
      `At most ${SAVED_TRACKS_BATCH} tracks can be checked at once.`,
    );
  }

  const query = new URLSearchParams({ ids: unique.join(",") });
  const response = await spotifyFetch(
    token,
    `${API}/me/tracks/contains?${query.toString()}`,
  );
  const payload = (await response.json().catch(() => null)) as unknown;
  if (!Array.isArray(payload) || payload.length !== unique.length) {
    throw new SpotifyApiError(
      "invalid_response",
      "Spotify returned an unreadable Liked Songs response.",
    );
  }

  const saved: Record<string, boolean> = {};
  unique.forEach((id, index) => {
    saved[id] = payload[index] === true;
  });
  return saved;
}

async function writeSavedTracks(
  token: string,
  trackIds: readonly string[],
  method: "PUT" | "DELETE",
): Promise<void> {
  const unique = [...new Set(trackIds)];
  if (unique.length === 0) return;
  if (unique.length > SAVED_TRACKS_BATCH) {
    throw new SpotifyApiError(
      "invalid_query",
      `At most ${SAVED_TRACKS_BATCH} tracks can be changed at once.`,
    );
  }

  // The ids go in the body rather than the query string so they are never
  // recorded in a proxy or server access log.
  await spotifyFetch(token, `${API}/me/tracks`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: unique }),
  });
}

export async function saveTracks(
  token: string,
  trackIds: readonly string[],
): Promise<void> {
  await writeSavedTracks(token, trackIds, "PUT");
}

export async function removeSavedTracks(
  token: string,
  trackIds: readonly string[],
): Promise<void> {
  await writeSavedTracks(token, trackIds, "DELETE");
}
