/** A photo made small enough to keep and send (about 200 KB): at most 1280 px, JPEG. Drawing it again also drops the camera's hidden data, such as its location. */
export async function shrinkPhoto(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", 0.72);
    if (!out.startsWith("data:image/jpeg")) throw new Error("no jpeg");
    return out;
  } finally { URL.revokeObjectURL(url); }
}
