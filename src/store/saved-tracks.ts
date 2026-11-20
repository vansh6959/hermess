"use client";

import { create } from "zustand";
import { toast } from "@/store/toast";

const BATCH = 50;

interface SavedTracksState {
  /** Known Liked Songs membership, keyed by Spotify track id. */
  saved: Record<string, boolean>;
  /** Track ids with a save/remove request in flight. */
  pending: Record<string, boolean>;
  ensureStatus: (trackIds: readonly string[]) => void;
  /** Sends one membership request for the ids collected by `ensureStatus`. */
  flushQueuedStatus: () => Promise<void>;
  toggleSaved: (trackId: string) => Promise<void>;
  clear: () => void;
}

// Requests in flight, so two components mounting the same track only ask once.
const inFlight = new Set<string>();

// A result list mounts one button per row, each asking about its own track.
// Collecting a frame's worth of ids turns that into a single request.
const queued = new Set<string>();
const FLUSH_DELAY_MS = 40;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function messageForError(payload: unknown, fallback: string): string {
  const error =
    payload && typeof payload === "object"
      ? (payload as { error?: { code?: string; message?: string } }).error
      : null;
  if (error?.code === "needs_connect") {
    return "Connect Spotify to change your Liked Songs.";
  }
  if (error?.code === "needs_scope") {
    return "Reconnect Spotify to allow Liked Songs changes.";
  }
  return error?.message ?? fallback;
}

export const useSavedTracksStore = create<SavedTracksState>()((set, get) => ({
  saved: {},
  pending: {},

  ensureStatus: (trackIds) => {
    const known = get().saved;
    let added = false;
    for (const id of new Set(trackIds)) {
      if (!id || id in known || inFlight.has(id)) continue;
      queued.add(id);
      added = true;
    }
    if (!added || flushTimer) return;

    flushTimer = setTimeout(() => {
      flushTimer = null;
      void get().flushQueuedStatus();
    }, FLUSH_DELAY_MS);
  },

  flushQueuedStatus: async () => {
    const batch = [...queued].slice(0, BATCH);
    if (batch.length === 0) return;
    for (const id of batch) {
      queued.delete(id);
      inFlight.add(id);
    }

    try {
      const response = await fetch(
        `/api/spotify/saved-tracks?ids=${encodeURIComponent(batch.join(","))}`,
        { cache: "no-store" },
      );
      if (response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          saved?: Record<string, boolean>;
        } | null;
        if (payload?.saved) {
          const confirmed = payload.saved;
          set((state) => ({ saved: { ...state.saved, ...confirmed } }));
        }
      }
    } catch {
      // Reading membership is best-effort; the button stays neutral.
    } finally {
      for (const id of batch) inFlight.delete(id);
    }

    // More rows than one request allows: drain the rest.
    if (queued.size > 0 && !flushTimer) {
      flushTimer = setTimeout(() => {
        flushTimer = null;
        void get().flushQueuedStatus();
      }, FLUSH_DELAY_MS);
    }
  },

  toggleSaved: async (trackId) => {
    if (!trackId || get().pending[trackId]) return;
    const next = !get().saved[trackId];

    // Flip immediately, then let Spotify confirm. A failure rolls back to the
    // previous value instead of leaving an invented state on screen.
    set((state) => ({
      saved: { ...state.saved, [trackId]: next },
      pending: { ...state.pending, [trackId]: true },
    }));

    try {
      const init: RequestInit = {
        method: next ? "PUT" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackIds: [trackId] }),
      };
      const response = await fetch("/api/spotify/saved-tracks", init);
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(
          messageForError(
            payload,
            next
              ? "Could not add this song to Liked Songs."
              : "Could not remove this song from Liked Songs.",
          ),
        );
      }
      toast(
        next ? "Added to Liked Songs" : "Removed from Liked Songs",
        "success",
      );
    } catch (error) {
      set((state) => ({ saved: { ...state.saved, [trackId]: !next } }));
      toast(
        error instanceof Error
          ? error.message
          : "Could not change your Liked Songs.",
        "error",
      );
    } finally {
      set((state) => {
        const pending = { ...state.pending };
        delete pending[trackId];
        return { pending };
      });
    }
  },

  clear: () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    queued.clear();
    inFlight.clear();
    set({ saved: {}, pending: {} });
  },
}));
