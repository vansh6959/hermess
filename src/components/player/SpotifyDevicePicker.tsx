"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Laptop,
  MonitorSpeaker,
  Smartphone,
  Speaker,
  Tv,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { LiquidTooltip } from "@/components/ui/LiquidTooltip";
import { useSpotifyPlayback } from "@/components/providers/SpotifyPlaybackProvider";
import type { SpotifyPlaybackDevice } from "@/lib/spotify/devices";

function DeviceIcon({ type, size }: { type: string; size: number }) {
  switch (type) {
    case "Phone":
    case "Tablet":
      return <Smartphone size={size} aria-hidden />;
    case "Speaker":
    case "Cast":
      return <Speaker size={size} aria-hidden />;
    case "TV":
      return <Tv size={size} aria-hidden />;
    case "Computer":
      return <Laptop size={size} aria-hidden />;
    default:
      return <MonitorSpeaker size={size} aria-hidden />;
  }
}

function deviceDescription(device: SpotifyPlaybackDevice): string {
  if (device.isRestricted) return `${device.type} · not controllable`;
  if (device.isThisDevice) return `${device.type} · this browser`;
  return device.type;
}

/**
 * Lists the account's Spotify Connect devices and hands playback to the chosen
 * one. Spotify owns the list and the transfer; Hermes mirrors both.
 */
export function SpotifyDevicePicker({
  size = 16,
  className,
  tooltipSide = "top",
}: {
  size?: number;
  className?: string;
  tooltipSide?: "top" | "bottom";
}) {
  const {
    devices,
    devicesStatus,
    activeDeviceId,
    transferringDeviceId,
    refreshDevices,
    transferPlayback,
    session,
  } = useSpotifyPlayback();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    void refreshDevices();
  }, [open, refreshDevices]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!session?.connected) return null;

  const current = devices.find((device) => device.id === activeDeviceId);
  const label = current ? `Playing on ${current.name}` : "Connect to a device";

  return (
    <div ref={containerRef} className="relative">
      <LiquidTooltip label={label} side={tooltipSide}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          data-active={Boolean(current && !current.isThisDevice)}
          className={cn("icon-btn", className)}
        >
          <MonitorSpeaker size={size} aria-hidden />
        </button>
      </LiquidTooltip>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Spotify devices"
          className="glass absolute right-0 z-50 mt-2 w-[248px] overflow-hidden rounded-2xl border border-white/10 p-1.5 text-left shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[9.5px] font-medium uppercase tracking-[0.18em] text-white/35">
            Play on
          </p>

          {devicesStatus === "loading" && devices.length === 0 ? (
            <p className="px-2.5 py-2 text-[12px] text-white/45">
              Looking for devices…
            </p>
          ) : null}

          {devicesStatus === "error" && devices.length === 0 ? (
            <div className="px-2.5 py-2">
              <p className="text-[12px] text-white/45">
                Could not read your devices.
              </p>
              <button
                type="button"
                onClick={() => void refreshDevices()}
                className="mt-1 text-[12px] text-[var(--acid)] hover:underline"
              >
                Retry
              </button>
            </div>
          ) : null}

          {devicesStatus === "ready" && devices.length === 0 ? (
            <p className="px-2.5 py-2 text-[12px] leading-snug text-white/45">
              No devices found. Open Spotify on a phone, speaker or desktop and
              they appear here.
            </p>
          ) : null}

          <ul className="flex flex-col">
            {devices.map((device) => {
              const isActive = device.id === activeDeviceId;
              const busy = transferringDeviceId === device.id;
              return (
                <li key={device.id}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    aria-busy={busy || undefined}
                    disabled={device.isRestricted || Boolean(transferringDeviceId)}
                    onClick={() => {
                      if (isActive) {
                        setOpen(false);
                        return;
                      }
                      void transferPlayback(device.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition",
                      "hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40",
                      isActive && "text-[var(--acid)]",
                    )}
                  >
                    <span className="shrink-0">
                      <DeviceIcon type={device.type} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-white/90">
                        {device.name}
                      </span>
                      <span className="block truncate text-[10.5px] text-white/40">
                        {deviceDescription(device)}
                      </span>
                    </span>
                    {isActive ? (
                      <Check size={14} className="shrink-0" aria-hidden />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
