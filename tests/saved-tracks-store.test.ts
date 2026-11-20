import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSavedTracksStore } from "@/store/saved-tracks";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(respond: (url: string, init?: RequestInit) => Response) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      urls.push(String(input));
      return respond(String(input), init);
    }),
  );
  return urls;
}

beforeEach(() => {
  useSavedTracksStore.getState().clear();
  vi.unstubAllGlobals();
});

describe("saved tracks store", () => {
  it("collects ids from separate rows into a single request", async () => {
    const urls = stubFetch(() =>
      json({ saved: { aaa: true, bbb: false, ccc: true } }),
    );

    const { ensureStatus } = useSavedTracksStore.getState();
    ensureStatus(["aaa"]);
    ensureStatus(["bbb"]);
    ensureStatus(["ccc"]);

    // Nothing is sent until the collected ids are flushed.
    expect(urls).toHaveLength(0);

    await useSavedTracksStore.getState().flushQueuedStatus();

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("ids=aaa%2Cbbb%2Cccc");
    expect(useSavedTracksStore.getState().saved).toEqual({
      aaa: true,
      bbb: false,
      ccc: true,
    });
  });

  it("does not ask again for a track it already knows", async () => {
    const urls = stubFetch(() => json({ saved: { aaa: true } }));

    useSavedTracksStore.getState().ensureStatus(["aaa"]);
    await useSavedTracksStore.getState().flushQueuedStatus();
    expect(urls).toHaveLength(1);

    useSavedTracksStore.getState().ensureStatus(["aaa"]);
    await useSavedTracksStore.getState().flushQueuedStatus();
    expect(urls).toHaveLength(1);
  });

  it("leaves membership unknown when the lookup fails", async () => {
    stubFetch(() => json({}, 502));

    useSavedTracksStore.getState().ensureStatus(["aaa"]);
    await useSavedTracksStore.getState().flushQueuedStatus();

    expect(useSavedTracksStore.getState().saved.aaa).toBeUndefined();
  });

  it("flips immediately and keeps the value Spotify accepted", async () => {
    stubFetch(() => json({ saved: true }));

    await useSavedTracksStore.getState().toggleSaved("aaa");

    expect(useSavedTracksStore.getState().saved.aaa).toBe(true);
    expect(useSavedTracksStore.getState().pending.aaa).toBeUndefined();
  });

  it("rolls back the optimistic flip when Spotify rejects the change", async () => {
    stubFetch(() =>
      json({ error: { code: "needs_scope", message: "Reconnect." } }, 403),
    );

    await useSavedTracksStore.getState().toggleSaved("aaa");

    // A failed save must not leave the row claiming it is liked.
    expect(useSavedTracksStore.getState().saved.aaa).toBe(false);
    expect(useSavedTracksStore.getState().pending.aaa).toBeUndefined();
  });

  it("sends the track id in the body, with PUT to add and DELETE to remove", async () => {
    const seen: Array<{ method?: string; body?: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
        seen.push({
          method: init?.method,
          body: JSON.parse(String(init?.body)),
        });
        return json({ saved: true });
      }),
    );

    await useSavedTracksStore.getState().toggleSaved("aaa");
    await useSavedTracksStore.getState().toggleSaved("aaa");

    expect(seen[0]).toEqual({ method: "PUT", body: { trackIds: ["aaa"] } });
    expect(seen[1]).toEqual({ method: "DELETE", body: { trackIds: ["aaa"] } });
  });

  it("drops membership for the account that disconnected", async () => {
    stubFetch(() => json({ saved: { aaa: true } }));
    useSavedTracksStore.getState().ensureStatus(["aaa"]);
    await useSavedTracksStore.getState().flushQueuedStatus();
    expect(useSavedTracksStore.getState().saved.aaa).toBe(true);

    useSavedTracksStore.getState().clear();

    expect(useSavedTracksStore.getState().saved).toEqual({});
  });
});
