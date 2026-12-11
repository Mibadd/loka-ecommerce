import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { put } from "@vercel/blob";
import { AppError } from "@/lib/errors";

export type ImagePurpose = "product" | "store-logo" | "store-banner";
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

type ImageType = "image/jpeg" | "image/png" | "image/webp";
const EXT: Record<ImageType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function startsWith(bytes: Uint8Array, sig: number[], offset = 0) {
  return bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);
}

export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

export async function saveImage(bytes: Uint8Array, purpose: ImagePurpose): Promise<{ url: string }> {
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new AppError("IMAGE_TOO_LARGE", "Ukuran gambar maksimal 2 MB", 413);
  }
  const type = detectImageType(bytes);
  if (!type) throw new AppError("IMAGE_TYPE", "Format gambar harus JPG, PNG, atau WebP", 415);
  const name = `${randomUUID()}.${EXT[type]}`;

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    const blob = await put(`${purpose}/${name}`, Buffer.from(bytes), {
      access: "public",
      contentType: type,
      token,
    });
    return { url: blob.url };
  }
  if (process.env.NODE_ENV === "production") {
    throw new AppError("STORAGE_NOT_CONFIGURED", "Penyimpanan gambar belum dikonfigurasi", 503);
  }

  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const root = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "public", "uploads");
  const folder = path.join(root, yyyy, mm);
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, name), bytes);
  return { url: `/uploads/${yyyy}/${mm}/${name}` };
}

const LOCAL_IMAGE = /^\/(uploads|assets)(\/[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)*)+$/;

/**
 * Allowed image sources: local /uploads|/assets paths with plain segments, or https Vercel Blob URLs.
 * With BLOB_PUBLIC_HOST set, only that exact host is accepted; unset, any store host (dev/portfolio).
 */
export function isAllowedImageUrl(url: string): boolean {
  if (url.startsWith("/")) {
    if (/[%?#\\]/.test(url) || !LOCAL_IMAGE.test(url)) return false;
    try {
      return new URL(url, "http://x").pathname === url;
    } catch {
      return false;
    }
  }
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
    const pinned = process.env.BLOB_PUBLIC_HOST?.trim().toLowerCase();
    if (pinned) return u.hostname === pinned;
    return /^[a-z0-9-]+\.public\.blob\.vercel-storage\.com$/i.test(u.hostname);
  } catch {
    return false;
  }
}
