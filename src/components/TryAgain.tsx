"use client";

/** Back to the page that couldn't be opened. */
export default function TryAgain() {
  return (
    <button type="button" className="btn w-full" onClick={() => {
      const from = new URLSearchParams(location.search).get("from") ?? "/";
      location.replace(from.startsWith("/") && !from.startsWith("//") && !from.startsWith("/offline") ? from : "/");
    }}>Try again</button>
  );
}
