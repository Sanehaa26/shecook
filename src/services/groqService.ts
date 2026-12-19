/**
 * SheCook — Groq AI Backend Service
 *
 * Provides a secure, reusable integration layer for Groq API services.
 * Features:
 *  - Configurable chat and STT models via environment variables.
 *  - Strict server-side execution: API keys are NEVER sent to the client.
 *  - Zero credential leakage in logs or error messages.
 *  - Comprehensive error classification (timeouts, rate limits, network, auth).
 *  - AbortController-driven request timeout handling.
 *  - Safe response parsing supporting text, structured JSON mode, and tool calls.
 *  - Non-intrusive health checks with zero unnecessary paid API calls.
 */

export interface GroqChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  tool_call_id?: string;
}

export interface GroqToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface GroqToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface GroqChatCompletionOptions {
  messages: GroqChatMessage[];
  model?: string;
  temperature?: number;
  max_tokens?: number;
  response_format?: { type: "json_object" | "text" };
  tools?: GroqToolDefinition[];
  tool_choice?: "auto" | "none" | "required" | { type: "function"; function: { name: string } };
  timeoutMs?: number;
}

export interface GroqUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  prompt_time?: number;
  completion_time?: number;
  total_time?: number;
}

export interface GroqChatCompletionResult {
  content: string;
  role: "assistant";
  reasoning?: string;
  toolCalls?: GroqToolCall[];
  model: string;
  finishReason: string;
  usage?: GroqUsage;
  latencyMs: number;
}

export type SupportedLanguage = "en" | "hi" | "mr" | "gu" | "auto";

export interface LanguageDefinition {
  code: SupportedLanguage;
  name: string;
  nativeName: string;
  whisperCode?: string;
  speechSynthesisVoice?: string;
}

export const SUPPORTED_LANGUAGES: Record<SupportedLanguage, LanguageDefinition> = {
  auto: {
    code: "auto",
    name: "Auto Detect",
    nativeName: "स्वचालित (Auto)",
  },
  en: {
    code: "en",
    name: "English",
    nativeName: "English",
    whisperCode: "en",
    speechSynthesisVoice: "en-IN",
  },
  hi: {
    code: "hi",
    name: "Hindi",
    nativeName: "हिंदी",
    whisperCode: "hi",
    speechSynthesisVoice: "hi-IN",
  },
  mr: {
    code: "mr",
    name: "Marathi",
    nativeName: "मराठी",
    whisperCode: "mr",
    speechSynthesisVoice: "mr-IN",
  },
  gu: {
    code: "gu",
    name: "Gujarati",
    nativeName: "ગુજરાતી",
    whisperCode: "gu",
    speechSynthesisVoice: "gu-IN",
  },
};

export function normalizeLanguageCode(code?: string | null): SupportedLanguage {
  if (!code || typeof code !== "string") return "auto";
  const lower = code.trim().toLowerCase();
  if (lower in SUPPORTED_LANGUAGES) {
    return lower as SupportedLanguage;
  }
  if (lower === "hindi") return "hi";
  if (lower === "english") return "en";
  if (lower === "marathi") return "mr";
  if (lower === "gujarati") return "gu";
  return "auto";
}

export interface GroqAudioTranscriptionOptions {
  file: Blob | Buffer | Uint8Array;
  filename?: string;
  model?: string;
  language?: SupportedLanguage | string;
  prompt?: string;
  temperature?: number;
  timeoutMs?: number;
}

export interface GroqTranscriptionSegment {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface GroqTranscriptionResult {
  text: string;
  language: string;
  detectedLanguage?: string;
  duration?: number;
  segments?: GroqTranscriptionSegment[];
  model: string;
  latencyMs: number;
  isEmpty: boolean;
}

export interface SafeGroqConfigInfo {
  configured: boolean;
  chatModel: string;
  sttModel: string;
  baseUrl: string;
  timeoutMs: number;
}

export type GroqErrorCode =
  | "MISSING_API_KEY"
  | "INVALID_API_KEY"
  | "RATE_LIMIT_EXCEEDED"
  | "REQUEST_TIMEOUT"
  | "MODEL_NOT_FOUND"
  | "API_ERROR"
  | "NETWORK_FAILURE"
  | "PARSE_ERROR"
  | "FILE_TOO_LARGE";

export class GroqServiceError extends Error {
  public readonly code: GroqErrorCode;
  public readonly statusCode: number;
  public readonly isRetryable: boolean;
  public readonly details?: unknown;

  constructor(
    message: string,
    code: GroqErrorCode,
    statusCode = 500,
    isRetryable = false,
    details?: unknown
  ) {
    super(message);
    this.name = "GroqServiceError";
    this.code = code;
    this.statusCode = statusCode;
    this.isRetryable = isRetryable;
    this.details = details;
  }
}

// ---------------------------------------------------------------------------
// Security & Configuration Helpers
// ---------------------------------------------------------------------------

const DEFAULT_CHAT_MODEL = "openai/gpt-oss-120b";
const FALLBACK_CHAT_MODEL = "openai/gpt-oss-20b";
let fallbackTo20bUntil: number = 0;
const DEFAULT_STT_MODEL = "whisper-large-v3-turbo";
const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
const DEFAULT_TIMEOUT_MS = 15000;

/**
 * Scrubs any sensitive token patterns or secrets from logging strings.
 */
function sanitizeMessage(msg: string): string {
  return msg
    .replace(/gsk_[A-Za-z0-9_-]+/g, "gsk_***[REDACTED]***")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer ***[REDACTED]***");
}

/**
 * Safe logger that suppresses confidential keys or tokens.
 */
function logGroqEvent(
  level: "info" | "warn" | "error",
  message: string,
  meta?: Record<string, unknown>
): void {
  const safeMsg = `[GroqService] ${sanitizeMessage(message)}`;
  if (level === "error") {
    console.error(safeMsg, meta ? sanitizeMessage(JSON.stringify(meta)) : "");
  } else if (level === "warn") {
    console.warn(safeMsg, meta ? sanitizeMessage(JSON.stringify(meta)) : "");
  } else if (process.env.NODE_ENV !== "production") {
    console.log(safeMsg, meta ? sanitizeMessage(JSON.stringify(meta)) : "");
  }
}

/**
 * Returns raw configuration from server environment.
 */
export function getGroqConfig() {
  const apiKey = process.env.GROQ_API_KEY?.trim() || "";
  const chatModel = process.env.GROQ_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL;
  const sttModel = process.env.GROQ_STT_MODEL?.trim() || DEFAULT_STT_MODEL;
  const baseUrl = process.env.GROQ_BASE_URL?.trim() || DEFAULT_BASE_URL;
  const timeoutMs = Number(process.env.GROQ_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;

  return {
    apiKey,
    chatModel,
    sttModel,
    baseUrl,
    timeoutMs,
  };
}

/**
 * Verifies whether the Groq API key is present in server environment.
 */
export function isGroqConfigured(): boolean {
  const { apiKey } = getGroqConfig();
  return Boolean(apiKey && apiKey.length > 5);
}

/**
 * Returns safe, client-safe configuration details without secret disclosure.
 */
export function getSafeGroqConfig(): SafeGroqConfigInfo {
  const config = getGroqConfig();
  return {
    configured: isGroqConfigured(),
    chatModel: config.chatModel,
    sttModel: config.sttModel,
    baseUrl: config.baseUrl,
    timeoutMs: config.timeoutMs,
  };
}

// ---------------------------------------------------------------------------
// Chat Completion
// ---------------------------------------------------------------------------

/**
 * Executes a chat completion request against Groq API with robust timeout,
 * error classification, and sanitized response handling.
 */
export async function createChatCompletion(
  options: GroqChatCompletionOptions
): Promise<GroqChatCompletionResult> {
  const config = getGroqConfig();

  if (!config.apiKey) {
    throw new GroqServiceError(
      "Groq AI service is not configured. Missing GROQ_API_KEY.",
      "MISSING_API_KEY",
      503,
      false
    );
  }

  if (!options.messages || !Array.isArray(options.messages) || options.messages.length === 0) {
    throw new GroqServiceError(
      "Invalid completion request: 'messages' must be a non-empty array.",
      "API_ERROR",
      400,
      false
    );
  }

  let model = options.model || config.chatModel;
  if (model === DEFAULT_CHAT_MODEL && Date.now() < fallbackTo20bUntil) {
    model = FALLBACK_CHAT_MODEL;
  }
  const timeoutMs = options.timeoutMs ?? config.timeoutMs;

  const requestBody: Record<string, unknown> = {
    model,
    messages: options.messages,
    temperature: typeof options.temperature === "number" ? options.temperature : 0.7,
  };

  // Reasoning models (e.g. gpt-oss-120b) use internal reasoning tokens before generating content.
  // Ensure token budget is at least 256 to prevent reasoning token starvation.
  requestBody.max_tokens = Math.max(256, options.max_tokens ?? 1024);

  if (options.response_format) {
    requestBody.response_format = options.response_format;
  }

  if (options.tools && Array.isArray(options.tools) && options.tools.length > 0) {
    requestBody.tools = options.tools;
    if (options.tool_choice) {
      requestBody.tool_choice = options.tool_choice;
    }
  }

  const maxRetries = 5;
  let attempt = 0;

  while (attempt < maxRetries) {
    attempt++;
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);
    const startTime = Date.now();

    try {
      const endpoint = `${config.baseUrl}/chat/completions`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startTime;

      if (!response.ok) {
        if (response.status === 429 && attempt < maxRetries) {
          const errBody = await response.clone().text().catch(() => "");
          if (
            (errBody.includes("TPD") || errBody.includes("tokens per day")) &&
            model !== FALLBACK_CHAT_MODEL
          ) {
            fallbackTo20bUntil = Date.now() + 10 * 60 * 1000;
            logGroqEvent("warn", `Model ${model} daily token limit reached. Falling back to ${FALLBACK_CHAT_MODEL}...`);
            return await createChatCompletion({
              ...options,
              model: FALLBACK_CHAT_MODEL,
            });
          }

          const retryHeader =
            response.headers.get("retry-after") ||
            response.headers.get("x-ratelimit-reset-tokens");
          let waitMs = (attempt + 1) * 3500;
          if (retryHeader) {
            const trimmed = retryHeader.trim().toLowerCase();
            if (trimmed.endsWith("ms")) {
              const msVal = parseFloat(trimmed);
              if (!isNaN(msVal) && msVal > 0) waitMs = Math.ceil(msVal);
            } else if (trimmed.endsWith("s")) {
              const sVal = parseFloat(trimmed);
              if (!isNaN(sVal) && sVal > 0) waitMs = Math.ceil(sVal * 1000);
            } else {
              const num = parseFloat(trimmed);
              if (!isNaN(num) && num > 0) {
                waitMs = num > 100 ? Math.ceil(num) : Math.ceil(num * 1000);
              }
            }
          }
          // Add 1000ms safety buffer and bound between 3.5s and 12s
          waitMs = Math.min(Math.max(waitMs + 1000, 3500), 12000);
          logGroqEvent("warn", `Groq rate limit (429) hit. Detail: ${errBody.slice(0, 150)}. Retrying in ${waitMs}ms (attempt ${attempt}/${maxRetries})...`);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }

        const errorText = await response.text().catch(() => "");
        let parsedError: Record<string, unknown> | null = null;
        try {
          parsedError = JSON.parse(errorText);
        } catch {
          // Raw text error
        }

        const errorPayload = parsedError?.error as Record<string, unknown> | undefined;
        const rawErrorMessage =
          (typeof errorPayload?.message === "string" ? errorPayload.message : "") ||
          errorText ||
          response.statusText;
        const sanitizedErrorMsg = sanitizeMessage(rawErrorMessage);

        logGroqEvent("warn", `Groq API responded with status ${response.status}`, {
          status: response.status,
          model,
          latencyMs,
        });

        if (response.status === 401) {
          throw new GroqServiceError(
            "Invalid or unauthorized Groq API key.",
            "INVALID_API_KEY",
            401,
            false
          );
        }

        if (response.status === 429) {
          if (model !== FALLBACK_CHAT_MODEL) {
            fallbackTo20bUntil = Date.now() + 10 * 60 * 1000;
            logGroqEvent("warn", `Model ${model} rate limited after retries. Falling back to ${FALLBACK_CHAT_MODEL}...`);
            return await createChatCompletion({
              ...options,
              model: FALLBACK_CHAT_MODEL,
            });
          }
          throw new GroqServiceError(
            "Groq AI service rate limit reached. Please retry in a few moments.",
            "RATE_LIMIT_EXCEEDED",
            429,
            true
          );
        }

        if (
          response.status === 404 ||
          (response.status === 400 && sanitizedErrorMsg.includes("model"))
        ) {
          throw new GroqServiceError(
            `Configured Groq model '${model}' is unavailable or not found.`,
            "MODEL_NOT_FOUND",
            400,
            false
          );
        }

        const isRetryable = response.status >= 500;
        throw new GroqServiceError(
          `Groq API request failed (${response.status}): ${sanitizedErrorMsg}`,
          "API_ERROR",
          response.status >= 500 ? 502 : response.status,
          isRetryable,
          { status: response.status }
        );
      }

      const json = await response.json().catch(() => null);
      if (!json || typeof json !== "object") {
        throw new GroqServiceError(
          "Failed to parse Groq response as JSON.",
          "PARSE_ERROR",
          502,
          true
        );
      }

      const choice = json.choices?.[0];
      const message = choice?.message;
      const content = typeof message?.content === "string" ? message.content : "";
      const toolCalls = Array.isArray(message?.tool_calls)
        ? (message.tool_calls as GroqToolCall[])
        : undefined;

      return {
        content,
        role: "assistant",
        reasoning: typeof message?.reasoning === "string" ? message.reasoning : undefined,
        toolCalls,
        model: typeof json.model === "string" ? json.model : model,
        finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : "stop",
        usage: json.usage as GroqUsage | undefined,
        latencyMs,
      };
    } catch (error: unknown) {
      if (error instanceof GroqServiceError) {
        throw error;
      }

      if (error && typeof error === "object" && "name" in error && error.name === "AbortError") {
        logGroqEvent("error", `Groq request timed out after ${timeoutMs}ms`, { model });
        throw new GroqServiceError(
          `Groq AI request timed out after ${timeoutMs}ms.`,
          "REQUEST_TIMEOUT",
          504,
          true
        );
      }

      const rawMessage = error instanceof Error ? error.message : "Unknown network error";
      logGroqEvent("error", `Network failure reaching Groq: ${rawMessage}`, { model });

      throw new GroqServiceError(
        `Unable to connect to Groq AI service. ${sanitizeMessage(rawMessage)}`,
        "NETWORK_FAILURE",
        502,
        true
      );
    } finally {
      clearTimeout(timeoutTimer);
    }
  }

  throw new GroqServiceError(
    "Groq AI service rate limit reached after retries.",
    "RATE_LIMIT_EXCEEDED",
    429,
    true
  );
}

// ---------------------------------------------------------------------------
// Audio Transcription (Speech-to-Text)
// ---------------------------------------------------------------------------

/**
 * Transcribes audio via Groq Whisper API (whisper-large-v3-turbo).
 * Supports automatic language detection or explicit language selection
 * (English: en, Hindi: hi, Marathi: mr, Gujarati: gu).
 */
export async function createAudioTranscription(
  options: GroqAudioTranscriptionOptions
): Promise<GroqTranscriptionResult> {
  const config = getGroqConfig();

  if (!config.apiKey) {
    throw new GroqServiceError(
      "Groq AI service is not configured. Missing GROQ_API_KEY.",
      "MISSING_API_KEY",
      503,
      false
    );
  }

  if (!options.file) {
    throw new GroqServiceError(
      "Audio transcription requires an audio file.",
      "API_ERROR",
      400,
      false
    );
  }

  const model = options.model || config.sttModel;
  const timeoutMs = options.timeoutMs ?? 25000;
  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => controller.abort(), timeoutMs);

  const startTime = Date.now();

  try {
    const formData = new FormData();

    // Prepare audio Blob
    let audioBlob: Blob;
    if (options.file instanceof Blob) {
      audioBlob = options.file;
    } else if (Buffer.isBuffer(options.file) || options.file instanceof Uint8Array) {
      audioBlob = new Blob([new Uint8Array(options.file)], { type: "audio/webm" });
    } else {
      throw new GroqServiceError(
        "Invalid audio format provided.",
        "API_ERROR",
        400,
        false
      );
    }

    if (audioBlob.size === 0) {
      throw new GroqServiceError(
        "Empty audio file received. Cannot transcribe 0 bytes.",
        "API_ERROR",
        400,
        false
      );
    }

    const filename = options.filename || "speech.webm";
    formData.append("file", audioBlob, filename);
    formData.append("model", model);
    formData.append("response_format", "verbose_json");

    if (typeof options.temperature === "number") {
      formData.append("temperature", options.temperature.toString());
    }

    if (options.prompt && typeof options.prompt === "string" && options.prompt.trim()) {
      formData.append("prompt", options.prompt.trim());
    }

    // Language handling
    const normalizedLang = normalizeLanguageCode(options.language);
    if (normalizedLang !== "auto") {
      const def = SUPPORTED_LANGUAGES[normalizedLang];
      if (def?.whisperCode) {
        formData.append("language", def.whisperCode);
      }
    }
    // If normalizedLang === "auto", omit the "language" parameter so Whisper auto-detects.

    const endpoint = `${config.baseUrl}/audio/transcriptions`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: formData,
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startTime;

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      let parsedError: Record<string, unknown> | null = null;
      try {
        parsedError = JSON.parse(errorText);
      } catch {
        // Raw text error
      }

      const errorPayload = parsedError?.error as Record<string, unknown> | undefined;
      const rawErrorMessage =
        (typeof errorPayload?.message === "string" ? errorPayload.message : "") ||
        errorText ||
        response.statusText;
      const sanitizedErrorMsg = sanitizeMessage(rawErrorMessage);

      logGroqEvent("warn", `Groq transcription failed with status ${response.status}`, {
        status: response.status,
        model,
        latencyMs,
      });

      if (response.status === 401) {
        throw new GroqServiceError(
          "Invalid or unauthorized Groq API key.",
          "INVALID_API_KEY",
          401,
          false
        );
      }

      if (response.status === 413) {
        throw new GroqServiceError(
          "Audio recording exceeds the maximum allowable file size.",
          "FILE_TOO_LARGE",
          413,
          false
        );
      }

      if (response.status === 429) {
        throw new GroqServiceError(
          "Groq transcription rate limit reached. Please retry in a few moments.",
          "RATE_LIMIT_EXCEEDED",
          429,
          true
        );
      }

      const isRetryable = response.status >= 500;
      throw new GroqServiceError(
        `Groq transcription request failed (${response.status}): ${sanitizedErrorMsg}`,
        "API_ERROR",
        response.status >= 500 ? 502 : response.status,
        isRetryable,
        { status: response.status }
      );
    }

    const json = await response.json().catch(() => null);
    if (!json || typeof json !== "object") {
      throw new GroqServiceError(
        "Failed to parse Groq transcription response as JSON.",
        "PARSE_ERROR",
        502,
        true
      );
    }

    const rawText = typeof json.text === "string" ? json.text.trim() : "";
    // Filter known Whisper silence hallucinations on ambient or silent audio
    const normalizedText = rawText.toLowerCase().replace(/^[.\s,!?]+|[.\s,!?]+$/g, "");
    const isSilenceHallucination =
      normalizedText === "thank you" ||
      normalizedText === "thanks for watching" ||
      normalizedText === "subtitles by" ||
      normalizedText === "please subscribe" ||
      normalizedText === "you";

    const text = isSilenceHallucination ? "" : rawText;
    const detectedLanguage = typeof json.language === "string" ? json.language : undefined;
    const duration = typeof json.duration === "number" ? json.duration : undefined;
    const segments = Array.isArray(json.segments) ? (json.segments as GroqTranscriptionSegment[]) : undefined;

    return {
      text,
      language: detectedLanguage || normalizedLang,
      detectedLanguage,
      duration,
      segments,
      model,
      latencyMs,
      isEmpty: text.length === 0,
    };
  } catch (error: unknown) {
    if (error instanceof GroqServiceError) {
      throw error;
    }

    if (error && typeof error === "object" && "name" in error && error.name === "AbortError") {
      logGroqEvent("error", `Groq transcription timed out after ${timeoutMs}ms`, { model });
      throw new GroqServiceError(
        `Groq speech transcription timed out after ${timeoutMs}ms.`,
        "REQUEST_TIMEOUT",
        504,
        true
      );
    }

    const rawMessage = error instanceof Error ? error.message : "Unknown network error";
    logGroqEvent("error", `Network failure reaching Groq transcription: ${rawMessage}`, { model });

    throw new GroqServiceError(
      `Unable to connect to Groq transcription service. ${sanitizeMessage(rawMessage)}`,
      "NETWORK_FAILURE",
      502,
      true
    );
  } finally {
    clearTimeout(timeoutTimer);
  }
}

// ---------------------------------------------------------------------------
// Health & Diagnostics
// ---------------------------------------------------------------------------

export interface GroqHealthResult {
  status: "healthy" | "unconfigured" | "degraded";
  configured: boolean;
  chatModel: string;
  sttModel: string;
  latencyMs?: number;
  message: string;
}

/**
 * Performs a health and configuration check for Groq AI service.
 * By default, checks environment configuration without making paid API calls.
 * If pingApi is true, executes a 1-token test prompt to verify connectivity.
 */
export async function checkGroqHealth(
  options: { pingApi?: boolean } = {}
): Promise<GroqHealthResult> {
  const config = getSafeGroqConfig();

  if (!config.configured) {
    return {
      status: "unconfigured",
      configured: false,
      chatModel: config.chatModel,
      sttModel: config.sttModel,
      message: "Groq AI service is not configured (GROQ_API_KEY missing).",
    };
  }

  // Cost-free static configuration check
  if (!options.pingApi) {
    return {
      status: "healthy",
      configured: true,
      chatModel: config.chatModel,
      sttModel: config.sttModel,
      message: "Groq AI service is configured and ready.",
    };
  }

  // Lightweight active ping (1 token, minimal latency)
  try {
    const result = await createChatCompletion({
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 256,
      temperature: 0,
      timeoutMs: 5000,
    });

    return {
      status: "healthy",
      configured: true,
      chatModel: result.model,
      sttModel: config.sttModel,
      latencyMs: result.latencyMs,
      message: `Groq AI connection verified (${result.latencyMs}ms).`,
    };
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : "Connection failed";
    return {
      status: "degraded",
      configured: true,
      chatModel: config.chatModel,
      sttModel: config.sttModel,
      message: `Groq AI health ping failed: ${sanitizeMessage(errMessage)}`,
    };
  }
}
