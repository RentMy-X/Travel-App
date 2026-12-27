/** What went wrong, in words for the rider. Anything else (no connection) is up to the screen. */
export class FileError extends Error {}

/** Gets a file the app makes and saves it on the phone. Resolves once the phone has it, so the screen can show a spinner until then. */
export async function saveFile(address: string, type: string, fallback: string) {
  const r = await fetch(address);
  if (!r.ok || !r.headers.get("content-type")?.includes(type)) {
    const said = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
    throw said ? new FileError(said) : new Error("no file");
  }
  const cd = r.headers.get("content-disposition") ?? "", name = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1], plain = /filename="([^"]+)"/.exec(cd)?.[1];
  const url = URL.createObjectURL(await r.blob()), a = document.createElement("a");
  a.href = url; a.download = name ? decodeURIComponent(name) : plain ?? fallback;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
