/** Motorcycle icons, one set: superbike, adventure bike, off-road bike. Drawn in currentColor. */
export const BIKE_ICONS = { superbike: "Superbike", adventure: "Adventure bike", offroad: "Off-road bike", classic: "Classic bike" } as const;
export type BikeIconKind = keyof typeof BIKE_ICONS;

/** Colours a rider can pick per bike. White gets a dark outline so it shows on a white card. */
export const BIKE_COLORS: Record<string, { label: string; hex: string }> = {
  orange: { label: "Orange", hex: "#ea580c" }, red: { label: "Red", hex: "#dc2626" }, blue: { label: "Blue", hex: "#2563eb" },
  green: { label: "Green", hex: "#16a34a" }, yellow: { label: "Yellow", hex: "#eab308" }, black: { label: "Black", hex: "#111111" },
  grey: { label: "Grey", hex: "#6b7280" }, white: { label: "White", hex: "#ffffff" },
};
const OUTLINE = "drop-shadow(0 0 0.6px #111) drop-shadow(0 0 0.6px #111) drop-shadow(0 0 0.6px #111)";

const Wheel = ({ cx, knobby, spokes }: { cx: number; knobby?: boolean; spokes?: boolean }) => (
  <>
    {spokes && [0, 45, 90, 135].map((a) => (
      <line key={a} x1={cx + 7 * Math.cos((a * Math.PI) / 180)} y1={30 + 7 * Math.sin((a * Math.PI) / 180)} x2={cx - 7 * Math.cos((a * Math.PI) / 180)} y2={30 - 7 * Math.sin((a * Math.PI) / 180)} stroke="currentColor" strokeWidth={0.9} />
    ))}
    <circle cx={cx} cy={30} r={7.5} fill="none" stroke="currentColor" strokeWidth={3} strokeDasharray={knobby ? "2.4 1.3" : undefined} />
    <circle cx={cx} cy={30} r={1.6} fill="currentColor" />
  </>
);
const Line = ({ d }: { d: string }) => <path d={d} fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />;

export default function BikeIcon({ kind, color, className = "h-6 w-10" }: { kind?: string | null; color?: string | null; className?: string }) {
  const k = (kind && kind in BIKE_ICONS ? kind : "superbike") as BikeIconKind;
  return (
    <svg viewBox="0 0 64 40" className={className} role="img" aria-label={BIKE_ICONS[k]}
      style={color ? { color: (BIKE_COLORS[color] ?? BIKE_COLORS.orange).hex, filter: color === "white" ? OUTLINE : undefined } : undefined}>
      {k === "superbike" && (
        <>
          <Wheel cx={13} /><Wheel cx={51} /><Line d="M24 27 L13 30" /><Line d="M45 22 L51 30" />
          <path d="M3 15 L17 20 L27 18 L32 13 L40 13.5 L44 11 L56 20.5 L51 23 L45 26 L39 30 L25 30 L19 25 L11 21 Z" fill="currentColor" />
        </>
      )}
      {k === "adventure" && (
        <>
          <Wheel cx={13} /><Wheel cx={51} /><Line d="M24 26 L13 30" /><Line d="M46 15 L51 30" />
          <rect x={2} y={9} width={12} height={9} rx={2} fill="currentColor" />
          <path d="M13 19 L28 17 L33 11 L42 10.5 L46 12.5 L56 17.5 L51 19.5 L45 21 L38 26 L23 26.5 L16 23 Z" fill="currentColor" />
          <path d="M41 10.5 L43 2 L47 2.5 L46.5 12 Z" fill="currentColor" />
        </>
      )}
      {k === "offroad" && (
        <>
          <Wheel cx={13} knobby /><Wheel cx={51} knobby /><Line d="M24 24 L13 30" /><Line d="M44 8 L51 30" />
          <path d="M1 13 L18 16.5 L35 14.5 L39 12.5 L43 13.5 L41 18 L35 23 L25 24 L18 20.5 L10 18 Z" fill="currentColor" />
          <path d="M44 15.5 L61 16 L59 18.5 L45 18 Z" fill="currentColor" />
          <path d="M40 7 L47 6 L47.5 8 L41 9 Z" fill="currentColor" />
        </>
      )}
      {k === "classic" && (
        <>
          <Wheel cx={13} spokes /><Wheel cx={51} spokes /><Line d="M25 25 L13 30" /><Line d="M45 16 L51 30" />
          <path d="M3 26 C4 19, 10 17, 17 18.5 L16 21 C11 20, 7 22, 6.5 26 Z" fill="currentColor" />
          <rect x={10} y={17} width={17} height={3.6} rx={1.8} fill="currentColor" />
          <path d="M26 20 C27 14, 33 12.5, 38 13.5 C41 14.2, 42.5 16.5, 42 19.5 Z" fill="currentColor" />
          <rect x={25} y={21} width={13} height={6} rx={1.5} fill="currentColor" />
          <circle cx={47.5} cy={15} r={3.4} fill="currentColor" />
          <Line d="M41 11 L46 10" />
        </>
      )}
    </svg>
  );
}

/** The support vehicle, drawn like the bikes. Blue (Jesse, Dec 22), or with `hole`, the color behind it, in the color of the text. */
export function VanIcon({ className = "h-6 w-10", hole }: { className?: string; hole?: string }) {
  const gap = hole ?? "#fff";
  return (
    <svg viewBox="0 0 64 40" className={className} role="img" aria-label="Support vehicle" style={hole ? undefined : { color: "#2563eb" }}>
      <path d="M2 9 Q2 6 5 6 L42 6 Q45 6 47 8.5 L54 17 L60 19 Q62 20 62 23 L62 28 Q62 30 60 30 L4 30 Q2 30 2 28 Z" fill="currentColor" />
      <path d="M43 9.5 L50.5 18 L43 18 Z" fill={gap} />
      <rect x={30} y={9.5} width={10} height={8.5} rx={1} fill={gap} />
      <rect x={17} y={9.5} width={10} height={8.5} rx={1} fill={gap} />
      <circle cx={13} cy={30} r={10} fill={gap} /><circle cx={51} cy={30} r={10} fill={gap} />
      <Wheel cx={13} /><Wheel cx={51} />
    </svg>
  );
}
