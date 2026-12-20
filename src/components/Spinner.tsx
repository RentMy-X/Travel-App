/** Small spinning ring, shown inside buttons and next to text while something is working. */
export default function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

/** Spinner followed by a label, for busy buttons. */
export function Busy({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center justify-center gap-2"><Spinner />{children}</span>;
}
