// Shown instantly while a page loads, so a tap always gives feedback.
export default function Loading() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center" aria-label="Loading">
      <span className="size-8 animate-spin rounded-full border-4 border-line border-t-sea" />
    </div>
  );
}
