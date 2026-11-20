import { beforeEach, describe, expect, it, vi } from "vitest";
import { SpotifyApiError } from "@/lib/spotify/server";
import {
  SAVED_TRACKS_BATCH,
  checkSavedTracks,
  removeSavedTracks,
  saveTracks,
} from "@/lib/spotify/saved-tracks";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function ids(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `track${index}`);
}

interface CapturedCall {
  url: string;
  init?: RequestInit;
}

/** Stubs fetch and records what each call was given. */
function captureFetch(respond: () => Response): CapturedCall[] {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return respond();
    }),
  );
  return calls;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("checkSavedTracks", () => {
  it("maps Spotify's positional booleans back onto the requested ids", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([true, false, true])));

    const saved = await checkSavedTracks("token", ["a", "b", "c"]);

    expect(saved).toEqual({ a: true, b: false, c: true });
  });

  it("sends each id once and still reports every requested id", async () => {
    const calls = captureFetch(() => json([true, false]));

    const saved = await checkSavedTracks("token", ["a", "b", "a"]);

    expect(calls[0]?.url).toContain("ids=a%2Cb");
    expect(saved).toEqual({ a: true, b: false });
  });

  it("makes no request for an empty list", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(checkSavedTracks("token", [])).resolves.toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects more ids than Spotify accepts in one call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      checkSavedTracks("token", ids(SAVED_TRACKS_BATCH + 1)),
    ).rejects.toMatchObject({ code: "invalid_query" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a response whose length does not match the request", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([true])));

    await expect(checkSavedTracks("token", ["a", "b"])).rejects.toMatchObject({
      code: "invalid_response",
    });
  });

  it("maps an expired session to unauthorized", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 401)));

    await expect(checkSavedTracks("token", ["a"])).rejects.toMatchObject({
      code: "unauthorized",
      status: 401,
    });
  });
});

describe("saveTracks and removeSavedTracks", () => {
  it("adds tracks with PUT and the ids in the body, never the query string", async () => {
    const calls = captureFetch(() => new Response(null, { status: 200 }));

    await saveTracks("token", ["a", "b"]);

    expect(calls[0]?.url).toBe("https://api.spotify.com/v1/me/tracks");
    expect(calls[0]?.url).not.toContain("ids=");
    expect(calls[0]?.init?.method).toBe("PUT");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      ids: ["a", "b"],
    });
  });

  it("removes tracks with DELETE", async () => {
    const calls = captureFetch(() => new Response(null, { status: 200 }));

    await removeSavedTracks("token", ["a"]);

    expect(calls[0]?.init?.method).toBe("DELETE");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ ids: ["a"] });
  });

  it("surfaces a missing scope as forbidden so the UI can ask for a reconnect", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 403)));

    await expect(saveTracks("token", ["a"])).rejects.toMatchObject({
      code: "forbidden",
      status: 403,
    });
  });

  it("preserves Retry-After when Spotify rate-limits the change", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 429, { "retry-after": "7" })),
    );

    const error = await saveTracks("token", ["a"]).catch((value) => value);
    expect(error).toBeInstanceOf(SpotifyApiError);
    expect(error).toMatchObject({ code: "rate_limited", retryAfter: 7 });
  });

  it("reports an unreachable network as a network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    await expect(saveTracks("token", ["a"])).rejects.toMatchObject({
      code: "network",
    });
  });

  it("makes no request for an empty list", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await saveTracks("token", []);
    await removeSavedTracks("token", []);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
