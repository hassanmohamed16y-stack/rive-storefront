/**
 * Makes a phone photo or screenshot small enough to upload (the server takes
 * JPEG/PNG/WEBP up to 4MB): redraws it as a JPEG no wider/taller than 1600px.
 * Falls back to the original file when the browser cannot read it.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

export async function shrinkImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob) return blob;
  } catch {
    // fall through to the original file
  }
  return file;
}

/** Why a picked file cannot be sent, or null when it is fine. */
export function uploadProblem(blob: Blob): string | null {
  if (!ACCEPTED.includes(blob.type)) return "الصورة لازم تكون JPG أو PNG. جربي تبعتي سكرين شوت للتحويل.";
  if (blob.size > MAX_UPLOAD_BYTES) return "الصورة كبيرة أوي (أكتر من 4 ميجا). جربي سكرين شوت بدل الصورة.";
  return null;
}
