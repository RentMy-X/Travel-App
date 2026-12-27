/** Small spinning ring, shown inside buttons and next to text while something is working. */
export default function Spinner({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

/** Spinner followed by a label, for busy buttons. */
export function Busy({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex items-center justify-center gap-2"><Spinner />{children}</span>;
}

/** Where a map comes, until it is there. */
export const MapLoading = ({ className }: { className: string }) => <div role="status" aria-label="Loading the map" className={`flex items-center justify-center bg-line text-muted ${className}`}><Spinner className="!size-7 !border-[3px]" /></div>;
