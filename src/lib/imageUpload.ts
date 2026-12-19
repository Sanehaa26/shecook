import path from "path";
import crypto from "crypto";
import fs from "fs/promises";

export const DISH_UPLOADS_DIR = path.join(process.cwd(), "uploads", "dishes");
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type SupportedImageFormat = {
  ext: "jpg" | "png" | "webp" | "gif" | "avif";
  mimeType: string;
};

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif|avif)$/;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
};

/**
 * Inspects file magic bytes to verify an uploaded buffer is a genuine raster image
 * (JPEG, PNG, WebP, GIF, or AVIF) and rejects SVG/HTML/executables regardless of MIME header.
 */
export function detectImageFormatFromBytes(buffer: Buffer): SupportedImageFormat | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: "png", mimeType: "image/png" };
  }

  // GIF: "GIF87a" or "GIF89a"
  const gifHeader = buffer.subarray(0, 6).toString("ascii");
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { ext: "gif", mimeType: "image/gif" };
  }

  // WebP: "RIFF" .... "WEBP"
  const riffHeader = buffer.subarray(0, 4).toString("ascii");
  const webpHeader = buffer.subarray(8, 12).toString("ascii");
  if (riffHeader === "RIFF" && webpHeader === "WEBP") {
    return { ext: "webp", mimeType: "image/webp" };
  }

  // AVIF: ISO Base Media File Format ("ftypavif" or "ftypavis")
  const ftyp = buffer.subarray(4, 8).toString("ascii");
  const brand = buffer.subarray(8, 12).toString("ascii");
  if (ftyp === "ftyp" && (brand === "avif" || brand === "avis")) {
    return { ext: "avif", mimeType: "image/avif" };
  }

  return null;
}

/**
 * Saves a validated dish image buffer to disk and returns the public API serve URL.
 */
export async function saveUploadedDishImage(
  buffer: Buffer,
  sellerId: string
): Promise<{ filename: string; imageUrl: string; mimeType: string; size: number }> {
  if (buffer.length === 0) {
    throw new Error("Uploaded image file is empty.");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image file size exceeds the 5 MB limit.");
  }

  const format = detectImageFormatFromBytes(buffer);
  if (!format) {
    throw new Error(
      "Unsupported or invalid image file. Please upload a JPG, PNG, WebP, GIF, or AVIF image."
    );
  }

  const safeSellerPrefix = sellerId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "seller";
  const uniqueId = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const filename = `${safeSellerPrefix}-${Date.now()}-${uniqueId}.${format.ext}`;

  await fs.mkdir(DISH_UPLOADS_DIR, { recursive: true });
  const destination = path.join(DISH_UPLOADS_DIR, filename);
  await fs.writeFile(destination, buffer);

  return {
    filename,
    imageUrl: `/api/uploads/dishes/${filename}`,
    mimeType: format.mimeType,
    size: buffer.length,
  };
}

/**
 * Validates a dish upload filename and reads it safely from the uploads directory.
 */
export async function readUploadedDishImage(
  rawFilename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const filename = path.basename(rawFilename || "");
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return null;
  }

  const resolvedRoot = path.resolve(DISH_UPLOADS_DIR);
  const resolvedFile = path.resolve(resolvedRoot, filename);
  if (!resolvedFile.startsWith(resolvedRoot + path.sep)) {
    return null;
  }

  try {
    const buffer = await fs.readFile(resolvedFile);
    const ext = filename.split(".").pop()?.toLowerCase() || "";
    const mimeType = EXT_TO_MIME[ext] || "application/octet-stream";
    return { buffer, mimeType };
  } catch {
    return null;
  }
}
