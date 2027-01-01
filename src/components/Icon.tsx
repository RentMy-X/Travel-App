import { SCENIC_ICON } from "@/lib/scenic";

/** Line icons of the new look, one weight and one size grid. */
const PATHS = {
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  route: <><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="5" r="2.5" /><path d="M8.5 19H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5" /></>,
  bag: <><path d="M6 8h12l1 12H5L6 8z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
  info: <path d="M4 6h16M4 12h16M4 18h10" />,
  edit: <path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20zM13.5 7l3.5 3.5" />,
  more: <><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>,
  fuel: <path d="M4 20V5a1.5 1.5 0 0 1 1.5-1.5h7A1.5 1.5 0 0 1 14 5v15M3 20h12M4 10h10M14 13h2a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 0 3 0V9l-3-3" />,
  bed: <><path d="M3 6v13M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6" /><circle cx="7" cy="11.5" r="1.8" /></>,
  flag: <path d="M6 21V4h11l-2 4 2 4H6" />,
  nav: <path d="M4 11l16-7-7 16-2-7-7-2z" />,
  wind: <path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7" />,
  map: <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />,
  expand: <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  gear: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></>,
  stats: <path d="M3 20h18M5 20v-8M12 20V4M19 20v-5" />,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
  send: <path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7" />,
  pdf: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14" />,
  cal: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  ferry: <path d="M4 14l8-3 8 3-2 5H6l-2-5zM7 12.8V8h10v4.8M12 8V4M3 21.5c1.5 0 1.5-1 3-1s1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1" />,
  border: <path d="M6 21V4M18 21V4M6 7h12v5H6M9 7l-2.5 5M13.5 7L11 12M18 7l-2.5 5" />,
  bend: <path d="M3 19l6-11 4 7 2.5-4L21 19H3z" />,
  gravel: <><path d="M2.5 19h19" /><circle cx="7.5" cy="15" r="2.5" /><circle cx="16" cy="14.5" r="3" /><circle cx="11.5" cy="8.5" r="2.5" /></>,
  ask: <><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8" /><circle cx="12" cy="16.5" r=".4" /></>,
  scenic: <g stroke="none" dangerouslySetInnerHTML={{ __html: SCENIC_ICON }} />,
  view: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  food: <path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-7h-2.5V7c0-2.5 1-4 2.5-4v11" />,
  warn: <><path d="M12 4 2.8 19.5h18.4L12 4zM12 10v4.5" /><circle cx="12" cy="17" r=".4" /></>,
  tip: <><path d="M12 21.5s7-6.3 7-11.5a7 7 0 1 0-14 0c0 5.2 7 11.5 7 11.5z" /><path d="M12 7v6M9 10h6" /></>,
  camera: <><path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z" /><path d="M10 21h4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.5 3.5-7 8-7s8 2.5 8 7" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
  sort: <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  skip: <><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>,
} as const;
export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 22, className = "", width = 2 }: { name: IconName; size?: number; className?: string; width?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
