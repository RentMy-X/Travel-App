/** The distance line's parts, each kept on one line so a phone only wraps between them. */
export default function DistanceLine({ parts, className = "muted block text-sm" }: { parts: string[]; className?: string }) {
  return (
    <span className={className}>
      {parts.map((part, i) => (
        <span key={i}>{i > 0 && " "}<span className="whitespace-nowrap">{part}{i < parts.length - 1 ? "," : ""}</span></span>
      ))}
    </span>
  );
}
