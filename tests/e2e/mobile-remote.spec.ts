import { expect, test } from "@playwright/test";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
};

const TRACK = {
  id: "sp-track-1",
  name: "Test Track",
  artists: "Test Artist",
  albumName: "Test Album",
  imageUrl: "/artwork/glass-hours.png",
  durationMs: 201000,
  explicit: false,
  spotifyUrl: "https://open.spotify.com/track/sp-track-1",
};

async function mockSession(
  page: import("@playwright/test").Page,
  premium: boolean,
) {
  await page.route("**/api/spotify/session", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        configured: true,
        connected: true,
        profile: {
          id: "test-user",
          displayName: "Phone Listener",
          imageUrl: null,
          product: premium ? "premium" : "free",
          premium,
        },
        scopes: ["streaming", "user-modify-playback-state"],
        canModifyPlaylists: true,
      }),
    }),
  );
}

async function mockShell(page: import("@playwright/test").Page) {
  await page.route("**/api/spotify/token**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        accessToken: "remote-token",
        expiresAt: Date.now() + 60_000,
      }),
    }),
  );
  await page.route("**/api/spotify/discover", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ covers: [] }),
    }),
  );
  await page.route("**/api/spotify/listening", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ artists: [] }),
    }),
  );
  await page.route("**/api/lyrics**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ found: false }),
    }),
  );
  await page.route("**/api/spotify/search**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        provider: "spotify",
        query: "test",
        fetchedAt: new Date().toISOString(),
        tracks: [TRACK],
        albums: [],
        artists: [],
      }),
    }),
  );
}

test.use({ viewport: { width: 390, height: 844 } });

test.describe("phone remote playback", () => {
  test("controls the active Spotify device without loading the SDK", async ({
    page,
  }) => {
    await mockSession(page, true);
    await mockShell(page);
    let playRequest: string | null = null;
    let started = false;

    await page.route("https://api.spotify.com/**", async (route) => {
      const request = route.request();
      const url = request.url();
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: CORS_HEADERS });
        return;
      }
      if (url.includes("/me/player/devices")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS_HEADERS,
          body: JSON.stringify({
            devices: [
              {
                id: "desk",
                name: "Hermes Web Player",
                type: "Computer",
                is_active: true,
              },
            ],
          }),
        });
        return;
      }
      if (url.includes("/me/player/queue")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS_HEADERS,
          body: JSON.stringify({ queue: [] }),
        });
        return;
      }
      if (url.includes("/me/player/play")) {
        playRequest = url;
        started = true;
        await route.fulfill({ status: 204, headers: CORS_HEADERS });
        return;
      }
      if (url.includes("/me/player")) {
        if (!started) {
          await route.fulfill({ status: 204, headers: CORS_HEADERS });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS_HEADERS,
          body: JSON.stringify({
            is_playing: true,
            progress_ms: 12_000,
            device: {
              id: "desk",
              name: "Hermes Web Player",
              type: "Computer",
              is_active: true,
            },
            item: {
              id: TRACK.id,
              uri: `spotify:track:${TRACK.id}`,
              name: TRACK.name,
              artists: [{ name: TRACK.artists }],
              album: {
                name: TRACK.albumName,
                images: [{ url: TRACK.imageUrl }],
              },
              duration_ms: TRACK.durationMs,
            },
          }),
        });
        return;
      }
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
    });

    await page.goto("/search?q=test&mode=remote");
    await page
      .getByRole("button", { name: /Play Test Track by Test Artist/ })
      .click();

    await expect
      .poll(() => playRequest)
      .toContain("/me/player/play?device_id=desk");
    await expect(page.getByText("Test Track").first()).toBeVisible();
    expect(await page.evaluate(() => Boolean(window.Spotify))).toBe(false);
  });

  test("explains when no Spotify device is available", async ({ page }) => {
    await mockSession(page, true);
    await mockShell(page);

    await page.route("https://api.spotify.com/**", async (route) => {
      const request = route.request();
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: CORS_HEADERS });
        return;
      }
      if (request.url().includes("/me/player/devices")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS_HEADERS,
          body: JSON.stringify({ devices: [] }),
        });
        return;
      }
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
    });

    await page.goto("/search?q=test&mode=remote");
    await page
      .getByRole("button", { name: /Play Test Track by Test Artist/ })
      .click();

    await expect(
      page.getByText(/No Spotify device is available/),
    ).toBeVisible();
  });
});
