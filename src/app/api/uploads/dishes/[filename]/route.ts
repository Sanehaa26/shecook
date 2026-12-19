import { NextRequest } from "next/server";
import { readUploadedDishImage } from "@/lib/imageUpload";

interface RouteContext {
  params: Promise<{ filename: string }>;
}

/**
 * GET /api/uploads/dishes/[filename]
 *
 * Serves uploaded dish photos stored on disk with strict path safety
 * and immutable browser caching.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  const { filename } = await context.params;
  const image = await readUploadedDishImage(filename);

  if (!image) {
    return new Response("Image not found", { status: 404 });
  }

  return new Response(new Uint8Array(image.buffer), {
    status: 200,
    headers: {
      "Content-Type": image.mimeType,
      "Content-Length": image.buffer.length.toString(),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
