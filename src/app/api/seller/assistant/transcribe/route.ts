import { NextRequest } from "next/server";
import { authenticate } from "@/lib/auth/guard";
import { apiSuccess, apiError } from "@/lib/apiResponse";
import {
  createAudioTranscription,
  GroqServiceError,
  SUPPORTED_LANGUAGES,
  SupportedLanguage,
  normalizeLanguageCode,
} from "@/services/groqService";

/**
 * Maximum allowed audio payload size: 10 Megabytes.
 * Voice commands under 60-120 seconds typically require < 2 Megabytes.
 */
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

/**
 * Minimum viable audio payload (to filter out 0-byte or corrupted header-only recordings).
 */
const MIN_AUDIO_BYTES = 100;

/**
 * Permitted MIME type patterns for browser audio recording uploads.
 * Includes video/webm because Chrome/Firefox on mobile often package audio-only WebM
 * streams under the 'video/webm' container.
 */
const ALLOWED_MIME_PATTERNS = [
  /^audio\//i,
  /^video\/webm/i,
  /^application\/octet-stream/i, // Permitted when browser drops explicit mime type
];

/**
 * Permitted audio file extensions.
 */
const ALLOWED_EXTENSIONS = [
  ".webm",
  ".wav",
  ".mp3",
  ".m4a",
  ".ogg",
  ".mp4",
  ".aac",
  ".flac",
];

function isSupportedAudioFormat(file: File | Blob, filename: string): boolean {
  const mime = file.type?.toLowerCase().trim() || "";
  const name = filename.toLowerCase().trim();

  // Check MIME type if present
  if (mime) {
    const isMimeAllowed = ALLOWED_MIME_PATTERNS.some((pattern) => pattern.test(mime));
    if (isMimeAllowed) return true;
  }

  // Check file extension if present
  if (name) {
    const isExtAllowed = ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext));
    if (isExtAllowed) return true;
  }

  // If no MIME or extension provided, allow if size > 0 (Whisper detects container)
  if (!mime && !name) {
    return true;
  }

  return false;
}

/**
 * POST /api/seller/assistant/transcribe
 *
 * Authenticated seller endpoint for multilingual voice transcription.
 * Accepts recorded audio via multipart/form-data.
 * Forwards to Groq Whisper API (whisper-large-v3-turbo) with support for:
 *  - English (en)
 *  - Hindi (hi)
 *  - Marathi (mr)
 *  - Gujarati (gu)
 *  - Auto Detection (auto)
 *
 * Audio recordings are processed in-memory and NEVER saved permanently to disk.
 */
export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate Seller
    const auth = await authenticate(request, ["seller"]);
    if (!auth.success) {
      return auth.response;
    }

    if (!auth.context.seller) {
      return apiError("Seller profile not found for this account.", 404, "SELLER_NOT_FOUND");
    }

    // 2. Parse Multipart Form Data
    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return apiError(
        "Invalid request body. Expected multipart/form-data with an audio file.",
        400,
        "INVALID_FORM_DATA"
      );
    }

    // 3. Extract Audio File
    const fileEntry = formData.get("file") || formData.get("audio");
    if (!fileEntry || !(fileEntry instanceof Blob)) {
      return apiError(
        "No audio file received. Please provide an audio recording under form key 'file' or 'audio'.",
        400,
        "MISSING_AUDIO"
      );
    }

    const audioFile = fileEntry as File;
    const filename = audioFile.name || "speech.webm";

    // 4. File Size Validation
    if (audioFile.size < MIN_AUDIO_BYTES) {
      return apiError(
        "Audio recording is empty or too short. Please speak clearly into your microphone.",
        400,
        "AUDIO_EMPTY"
      );
    }

    if (audioFile.size > MAX_AUDIO_BYTES) {
      return apiError(
        `Audio recording exceeds the maximum allowable limit of ${MAX_AUDIO_BYTES / (1024 * 1024)}MB.`,
        413,
        "FILE_TOO_LARGE"
      );
    }

    // 5. Audio Format Validation
    if (!isSupportedAudioFormat(audioFile, filename)) {
      return apiError(
        "Unsupported audio format. Supported formats include WebM, WAV, MP3, M4A, and OGG.",
        415,
        "UNSUPPORTED_FORMAT"
      );
    }

    // 6. Language Code Validation
    const rawLanguage = formData.get("language")?.toString()?.trim() || "";
    let languageCode: SupportedLanguage = "auto";

    if (rawLanguage) {
      const lower = rawLanguage.toLowerCase();
      if (lower !== "auto" && !(lower in SUPPORTED_LANGUAGES)) {
        return apiError(
          `Unsupported language code '${rawLanguage}'. Supported languages are: en (English), hi (Hindi), mr (Marathi), gu (Gujarati), and auto (Auto Detect).`,
          400,
          "UNSUPPORTED_LANGUAGE"
        );
      }
      languageCode = normalizeLanguageCode(lower);
    }

    // 7. In-Memory Audio Buffer Extraction (Zero permanent disk storage)
    const arrayBuffer = await audioFile.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);

    // 8. Execute Whisper Transcription via Groq
    const transcription = await createAudioTranscription({
      file: audioBuffer,
      filename,
      language: languageCode,
    });

    // 9. Handle Inaudible Speech or Silence
    if (transcription.isEmpty || !transcription.text.trim()) {
      return apiSuccess(
        {
          transcript: "",
          isEmpty: true,
          message:
            "No audible speech detected. Please check your microphone and speak clearly.",
          language: transcription.language,
          detectedLanguage: transcription.detectedLanguage,
          durationSeconds: transcription.duration,
          latencyMs: transcription.latencyMs,
        },
        200
      );
    }

    // 10. Return Authoritative Transcription Result
    return apiSuccess({
      transcript: transcription.text,
      language: transcription.language,
      detectedLanguage: transcription.detectedLanguage,
      durationSeconds: transcription.duration,
      latencyMs: transcription.latencyMs,
      isEmpty: false,
    });
  } catch (error: unknown) {
    if (error instanceof GroqServiceError) {
      return apiError(error.message, error.statusCode, error.code);
    }

    console.error("POST /api/seller/assistant/transcribe error:", error);
    return apiError(
      "An unexpected error occurred during audio transcription. Please try again or type your command.",
      500,
      "TRANSCRIPTION_FAILED"
    );
  }
}

