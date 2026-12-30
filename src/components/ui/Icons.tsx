"use client";

import type { ReactNode } from "react";

export type IconName =
  | "pause"
  | "play"
  | "fast"
  | "fastest"
  | "cameraFirst"
  | "cameraThird"
  | "cameraManage"
  | "construct"
  | "machine"
  | "production"
  | "staff"
  | "research"
  | "company"
  | "finance"
  | "contacts"
  | "logistics"
  | "stats"
  | "settings"
  | "close"
  | "menu"
  | "lock"
  | "check"
  | "download"
  | "upload"
  | "save"
  | "trash"
  | "info"
  | "warning"
  | "sound"
  | "volumeOff"
  | "run"
  | "reset"
  | "chevronRight"
  | "map"
  | "clock"
  | "target"
  | "ai";

const FILLED: IconName[] = ["play", "fast", "fastest"];

const PATHS: Record<IconName, ReactNode> = {
  pause: (
    <>
      <path d="M8.5 5v14" />
      <path d="M15.5 5v14" />
    </>
  ),
  play: <path d="M7.5 4.8 19 12 7.5 19.2z" />,
  fast: (
    <>
      <path d="M3.5 5.5 10.5 12 3.5 18.5z" />
      <path d="M11.5 5.5 18.5 12 11.5 18.5z" />
    </>
  ),
  fastest: (
    <>
      <path d="M2.5 6 8 12 2.5 18z" />
      <path d="M8.5 6 14 12 8.5 18z" />
      <path d="M14.5 6 20 12 14.5 18z" />
    </>
  ),
  cameraFirst: (
    <>
      <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  cameraThird: (
    <>
      <circle cx="12" cy="7.5" r="3.2" />
      <path d="M5 20.5v-1.6a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1.6" />
    </>
  ),
  cameraManage: (
    <>
      <ellipse cx="12" cy="12" rx="9.5" ry="4.2" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M12 2.5v3.2" />
      <path d="M19 5.5 17 7.4" />
      <path d="M5 5.5 7 7.4" />
    </>
  ),
  construct: (
    <>
      <path d="M14.5 3.5 20.5 9.5l-2.6 2.6-6-6z" />
      <path d="M4 20l7.6-7.6" />
      <path d="M9.6 16.4l2.5 2.5" />
    </>
  ),
  machine: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.5v3" />
      <path d="M12 18.5v3" />
      <path d="M2.5 12h3" />
      <path d="M18.5 12h3" />
      <path d="M5.2 5.2 7.3 7.3" />
      <path d="M16.7 16.7l2.1 2.1" />
      <path d="M18.8 5.2 16.7 7.3" />
      <path d="M7.3 16.7l-2.1 2.1" />
    </>
  ),
  production: (
    <>
      <path d="M21 8 12 3 3 8l9 5 9-5z" />
      <path d="M3 8v8l9 5 9-5V8" />
      <path d="M12 13v8" />
    </>
  ),
  staff: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1" />
      <circle cx="17.3" cy="9" r="2.3" />
      <path d="M21.5 20v-1a4 4 0 0 0-3-3.8" />
    </>
  ),
  research: (
    <>
      <path d="M9 3h6" />
      <path d="M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
      <path d="M8.2 15h7.6" />
    </>
  ),
  company: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M8 7.5h2M14 7.5h2M8 11.5h2M14 11.5h2M8 15.5h2M14 15.5h2" />
      <path d="M10.5 21v-3h3v3" />
    </>
  ),
  finance: (
    <>
      <rect x="2.8" y="6" width="18.4" height="13" rx="2.2" />
      <path d="M2.8 10h12.4" />
      <path d="M21.2 10h-4.4a2 2 0 0 0 0 4h4.4" />
    </>
  ),
  contacts: (
    <>
      <path d="M3 5.5h11a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H8.5L5 18v-3H3a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2z" />
      <path d="M18.5 9.5h1.5a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-1v3l-3.2-3H11" />
    </>
  ),
  logistics: (
    <>
      <path d="M2 7h11v9H2z" />
      <path d="M13 10h4l4 4v2h-8z" />
      <circle cx="6.5" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  stats: (
    <>
      <path d="M3 20.5h18" />
      <path d="M6 20.5v-8" />
      <path d="M11 20.5V4.5" />
      <path d="M16 20.5v-11" />
    </>
  ),
  settings: (
    <>
      <path d="M3.5 6.5h9" />
      <path d="M17.5 6.5h3" />
      <circle cx="15" cy="6.5" r="2.2" />
      <path d="M3.5 12h3" />
      <path d="M11.5 12h9" />
      <circle cx="9" cy="12" r="2.2" />
      <path d="M3.5 17.5h11" />
      <path d="M19.5 17.5h1" />
      <circle cx="17" cy="17.5" r="2.2" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6.5h16" />
      <path d="M4 12h16" />
      <path d="M4 17.5h16" />
    </>
  ),
  lock: (
    <>
      <rect x="4.8" y="10.5" width="14.4" height="10" rx="2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  download: (
    <>
      <path d="M12 3v12" />
      <path d="M7 10.5 12 15.5 17 10.5" />
      <path d="M4 20.5h16" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16.5V4.5" />
      <path d="M7 9.5 12 4.5 17 9.5" />
      <path d="M4 20.5h16" />
    </>
  ),
  save: (
    <>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 4v5h7V4" />
      <path d="M8 20v-6h8v6" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3" />
      <path d="M6.5 7l1 13h9l1-13" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 11v5.5" />
      <path d="M12 7.6v.4" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5 21.5 20h-19z" />
      <path d="M12 10v4.5" />
      <path d="M12 17.2v.4" />
    </>
  ),
  sound: (
    <>
      <path d="M4 9.5v5h3.6l4.4 3.6V5.9L7.6 9.5z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18 6.5a7.6 7.6 0 0 1 0 11" />
    </>
  ),
  volumeOff: (
    <>
      <path d="M4 9.5v5h3.6l4.4 3.6V5.9L7.6 9.5z" />
      <path d="M16 9.5l5 5" />
      <path d="M21 9.5l-5 5" />
    </>
  ),
  run: (
    <>
      <circle cx="15" cy="4.8" r="2" />
      <path d="M12.5 9.2l2.8-1.4 2.4 3 2.8.9" />
      <path d="M13.2 9.6 9 13l3.2 3.4-.9 4.8" />
      <path d="M9 13 5.4 15.2" />
      <path d="M12.2 16.4l4.4 4.4" />
    </>
  ),
  reset: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4h4" />
    </>
  ),
  chevronRight: <path d="M9 5.5 15.5 12 9 18.5" />,
  map: (
    <>
      <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" />
      <path d="M9 4v13.5" />
      <path d="M15 6.5V20" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.2l3.4 2" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  ai: (
    <>
      <path d="M12 3.2l1.9 4.6 4.6 1.9-4.6 1.9L12 16.2l-1.9-4.6-4.6-1.9 4.6-1.9z" />
      <path d="M18.4 15.2l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </>
  ),
};

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  const filled = FILLED.includes(name);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={filled ? undefined : name === "pause" ? 2.8 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
