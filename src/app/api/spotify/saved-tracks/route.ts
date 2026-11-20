import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { SpotifyApiError } from "@/lib/spotify/server";
import {
  attachRefreshedTokens,
  getRequestSpotifyApi,
} from "@/lib/spotify/user-api";
import {
  SAVED_TRACKS_BATCH,
  checkSavedTracks,
  removeSavedTracks,
  saveTracks,
} from "@/lib/spotify/saved-tracks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TRACK_ID = /^[A-Za-z0-9]{1,64}$/;

const bodySchema = z.object({
  trackIds: z.array(z.string().regex(TRACK_ID)).min(1).max(SAVED_TRACKS_BATCH),
});

function needsConnect() {
  return NextResponse.json(
    {
      error: {
        code: "needs_connect",
        message: "Connect Spotify to change your Liked Songs.",
      },
      needsConnect: true,
    },
    { status: 401, headers: { "Cache-Control": "no-store" } },
  );
}

function invalidRequest(message: string) {
  return NextResponse.json(
    { error: { code: "invalid_request", message } },
    { status: 400, headers: { "Cache-Control": "no-store" } },
  );
}

function failure(
  error: unknown,
  access: Awaited<ReturnType<typeof getRequestSpotifyApi>>["access"],
  request: NextRequest,
) {
  if (error instanceof SpotifyApiError) {
    const isConnect = error.status === 401 || error.code === "unauthorized";
    const isScope = error.status === 403 || error.code === "forbidden";
    const status = isConnect
      ? 401
      : isScope
        ? 403
        : error.code === "rate_limited"
          ? 429
          : error.code === "invalid_query"
            ? 400
            : 502;
    const response = NextResponse.json(
      {
        error: {
          code: isConnect
            ? "needs_connect"
            : isScope
              ? "needs_scope"
              : error.code,
          message: error.message,
          ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
        },
        ...(isConnect ? { needsConnect: true } : {}),
        ...(isScope ? { needsScope: true } : {}),
      },
      {
        status,
        headers: {
          "Cache-Control": "no-store",
          ...(error.retryAfter
            ? { "Retry-After": String(error.retryAfter) }
            : {}),
        },
      },
    );
    return attachRefreshedTokens(response, access, request);
  }
  return attachRefreshedTokens(
    NextResponse.json(
      {
        error: {
          code: "unavailable",
          message: "Spotify could not complete the Liked Songs request.",
        },
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    ),
    access,
    request,
  );
}

export async function GET(request: NextRequest) {
  const { api, access } = await getRequestSpotifyApi(request);
  if (!api || !access) return needsConnect();

  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  if (ids.length === 0) {
    return invalidRequest("At least one track id is required.");
  }
  if (ids.length > SAVED_TRACKS_BATCH) {
    return invalidRequest(
      `At most ${SAVED_TRACKS_BATCH} track ids can be checked at once.`,
    );
  }
  if (ids.some((id) => !TRACK_ID.test(id))) {
    return invalidRequest("One of the track ids is not a valid Spotify id.");
  }

  try {
    const saved = await checkSavedTracks(access.token, ids);
    return attachRefreshedTokens(
      NextResponse.json(
        { saved },
        { headers: { "Cache-Control": "no-store" } },
      ),
      access,
      request,
    );
  } catch (error) {
    return failure(error, access, request);
  }
}

async function write(request: NextRequest, saved: boolean) {
  const { api, access } = await getRequestSpotifyApi(request);
  if (!api || !access) return needsConnect();

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return invalidRequest("A list of valid Spotify track ids is required.");
  }

  try {
    if (saved) {
      await saveTracks(access.token, parsed.data.trackIds);
    } else {
      await removeSavedTracks(access.token, parsed.data.trackIds);
    }
    return attachRefreshedTokens(
      NextResponse.json(
        { saved, trackIds: parsed.data.trackIds },
        { headers: { "Cache-Control": "no-store" } },
      ),
      access,
      request,
    );
  } catch (error) {
    return failure(error, access, request);
  }
}

export async function PUT(request: NextRequest) {
  return write(request, true);
}

export async function DELETE(request: NextRequest) {
  return write(request, false);
}
