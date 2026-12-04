/**
 * Uploaded pictures (spec P1): shrink in the browser, upload, and read the url fields the API adds next to
 * the preset keys. Re-encoding through a canvas also drops EXIF data such as the GPS position.
 */
import { api, ClientApiError, errorMessage } from "./api";
import { t } from "./copy";

const MAX_SIDE = 1024;
const QUALITY = 0.85;

/** The url fields are additive to the contract views; a missing or null one means "show the preset". */
export const photoOf = (x: object | null | undefined) => (x as { photoUrl?: string | null } | null | undefined)?.photoUrl ?? null;
export const avatarPicOf = (x: object | null | undefined) => (x as { avatarUrl?: string | null } | null | undefined)?.avatarUrl ?? null;
export const imageOf = (x: object | null | undefined) => (x as { imageUrl?: string | null } | null | undefined)?.imageUrl ?? null;

const badImage = () => new ClientApiError(400, "BAD_IMAGE", t.upload.badImage);
const encode = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, QUALITY));

/** A copy of the picture with its longest side at most 1024 px, as WebP (JPEG where WebP cannot be written). */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw badImage();
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw badImage();
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const webp = await encode(canvas, "image/webp");
  if (webp?.type === "image/webp") return webp;
  // JPEG has no transparency: put white behind the picture first.
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const jpeg = await encode(canvas, "image/jpeg");
  if (!jpeg) throw badImage();
  return jpeg;
}

/** The raw image is the request body; the answer is the url to save with the profile, post or hint. */
export const uploadImage = async (image: Blob) => (await api<{ url: string }>("/api/uploads", { method: "POST", body: image })).url;

/** Why a picture was refused, in plain Thai. Also for the save that follows (BAD_IMAGE_URL). */
export function uploadError(err: unknown): string {
  if (!(err instanceof ClientApiError)) return errorMessage(err);
  if (err.code === "BAD_IMAGE") return t.upload.badImage;
  if (err.code === "IMAGE_TOO_LARGE" || err.status === 413) return t.upload.tooLarge;
  if (err.code === "UPLOAD_LIMIT") return t.upload.limit;
  if (err.code === "BAD_IMAGE_URL") return t.upload.badUrl;
  return errorMessage(err);
}
