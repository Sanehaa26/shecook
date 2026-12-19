import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import { MAX_IMAGE_BYTES, saveUploadedDishImage } from "@/lib/imageUpload";

/**
 * POST /api/seller/upload
 *
 * Authenticated seller endpoint for uploading real dish image files
 * via drag-and-drop or file selection (multipart/form-data).
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found for this account.", 404, "SELLER_NOT_FOUND");
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return apiError("Invalid form data. Expected multipart/form-data.", 400, "INVALID_FORM_DATA");
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || typeof fileEntry === "string" || typeof fileEntry.arrayBuffer !== "function") {
      return apiError("Image file is required under the 'file' field.", 400, "FILE_REQUIRED");
    }

    if (fileEntry.size === 0) {
      return apiError("Uploaded image file is empty.", 400, "EMPTY_FILE");
    }

    if (fileEntry.size > MAX_IMAGE_BYTES) {
      return apiError("Image size cannot exceed 5 MB.", 413, "FILE_TOO_LARGE");
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    try {
      const saved = await saveUploadedDishImage(buffer, auth.context.seller.id);
      return apiSuccess(saved, 201);
    } catch (validationErr: unknown) {
      const message =
        validationErr instanceof Error ? validationErr.message : "Invalid image file.";
      return apiError(message, 400, "INVALID_IMAGE");
    }
  } catch (error: unknown) {
    console.error("POST /api/seller/upload error:", error);
    return apiError("Failed to upload image.", 500, "UPLOAD_FAILED");
  }
}
