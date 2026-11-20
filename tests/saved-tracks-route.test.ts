import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getRequestSpotifyApi: vi.fn(),
}));

vi.mock("@/lib/spotify/user-api", () => ({
  getRequestSpotifyApi: mocks.getRequestSpotifyApi,
  attachRefreshedTokens: (response: unknown) => response,
}));

import { DELETE, GET, PUT } from "@/app/api/spotify/saved-tracks/route";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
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

function getRequest(query: string) {
  return new NextRequest(
    `http://localhost/api/spotify/saved-tracks${query}`,
  );
}

function writeRequest(method: "PUT" | "DELETE", body: unknown) {
  return new NextRequest("http://localhost/api/spotify/saved-tracks", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
  mocks.getRequestSpotifyApi.mockReset();
  mocks.getRequestSpotifyApi.mockResolvedValue({
    api: {},
    access: { token: "user-token", refreshed: null },
  });
});

describe("GET /api/spotify/saved-tracks", () => {
  it("returns membership keyed by track id", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([true, false])));

    const response = await GET(getRequest("?ids=aaa,bbb"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.saved).toEqual({ aaa: true, bbb: false });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("requires at least one id", async () => {
    const response = await GET(getRequest(""));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("invalid_request");
  });

  it("rejects an id that is not a Spotify id", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(getRequest("?ids=aaa,not-an-id"));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects more than 50 ids without calling Spotify", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const ids = Array.from({ length: 51 }, (_, i) => `track${i}`).join(",");

    const response = await GET(getRequest(`?ids=${ids}`));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for a connection when there is no user session", async () => {
    mocks.getRequestSpotifyApi.mockResolvedValue({ api: null, access: null });

    const response = await GET(getRequest("?ids=aaa"));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.needsConnect).toBe(true);
  });
});

describe("PUT and DELETE /api/spotify/saved-tracks", () => {
  it("saves the posted track ids", async () => {
    const calls = captureFetch(() => new Response(null, { status: 200 }));

    const response = await PUT(writeRequest("PUT", { trackIds: ["aaa"] }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ saved: true, trackIds: ["aaa"] });
    expect(calls[0]?.init?.method).toBe("PUT");
  });

  it("removes the posted track ids", async () => {
    const calls = captureFetch(() => new Response(null, { status: 200 }));

    const response = await DELETE(
      writeRequest("DELETE", { trackIds: ["aaa"] }),
    );
    const body = await response.json();

    expect(body).toEqual({ saved: false, trackIds: ["aaa"] });
    expect(calls[0]?.init?.method).toBe("DELETE");
  });

  it("rejects a body with no track ids", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await PUT(writeRequest("PUT", { trackIds: [] }));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a missing library scope as needs_scope", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 403)));

    const response = await PUT(writeRequest("PUT", { trackIds: ["aaa"] }));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.needsScope).toBe(true);
    expect(body.error.code).toBe("needs_scope");
  });

  it("forwards Retry-After on a rate limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 429, { "retry-after": "5" })),
    );

    const response = await PUT(writeRequest("PUT", { trackIds: ["aaa"] }));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("5");
    expect((await response.json()).error.retryAfter).toBe(5);
  });
});
