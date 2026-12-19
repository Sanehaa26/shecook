/**
 * SheCook — Stage 5, Task 3: Multilingual Speech-to-Text Test Suite
 *
 * Tests:
 * 1. Language mappings & normalization (en, hi, mr, gu, auto).
 * 2. Service-level input validation & error guards (empty buffer, missing key).
 * 3. Live Groq Whisper speech transcription across all 4 required languages:
 *    - English: "Add a new Gujarati Thali for 150 rupees."
 *    - Hindi: "मेरे मेन्यू में एक नई गुजराती थाली जोड़ो जिसकी कीमत 150 रुपये है।"
 *    - Marathi: "माझ्या मेनूमध्ये १५० रुपयांची नवीन गुजराती थाळी जोडा."
 *    - Gujarati: "મારા મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો."
 * 4. Mixed-language speech (Hinglish): "Aaj menu mein Gujarati thali add karo 150 rupees mein."
 * 5. Automatic language identification (auto).
 * 6. Silence / inaudible speech detection.
 * 7. HTTP API Route POST /api/seller/assistant/transcribe:
 *    - 401 Unauthenticated guard.
 *    - 403 Role authorization guard (customer rejected).
 *    - 400 Missing audio file.
 *    - 400 Audio payload under min size (<100 bytes).
 *    - 415 Unsupported media format.
 *    - 400 Unsupported language code.
 *    - 200 Authenticated seller transcription.
 *    - Zero API key or secret leakage in responses.
 */

import assert from "node:assert/strict";
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguageCode,
  createAudioTranscription,
  GroqServiceError,
} from "../src/services/groqService.ts";
import { connectDB } from "../src/lib/mongodb.ts";
import { User } from "../src/models/User.ts";
import { Seller } from "../src/models/Seller.ts";
import { createSessionToken, AUTH_COOKIE_NAME } from "../src/lib/auth/session.ts";

let passedCount = 0;
let totalCount = 0;

function it(desc, fn) {
  totalCount++;
  try {
    fn();
    console.log(`  ✓ ${desc}`);
    passedCount++;
  } catch (err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    ${err.message}`);
    throw err;
  }
}

async function itAsync(desc, fn) {
  totalCount++;
  try {
    await fn();
    console.log(`  ✓ ${desc}`);
    passedCount++;
  } catch (err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    ${err.message}`);
    throw err;
  }
}

/**
 * Synthesizes authentic spoken audio for testing via Google TTS endpoint.
 */
async function getTestAudio(text, lang = "hi") {
  const ttsLang = lang === "auto" ? "hi" : lang;
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&tl=" +
    encodeURIComponent(ttsLang) +
    "&client=tw-ob&q=" +
    encodeURIComponent(text);
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) {
    throw new Error(`TTS synthesis failed with status ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Creates a valid PCM WAV buffer containing 1.5 seconds of silence.
 */
function createSilentWavBuffer(durationSeconds = 1.5, sampleRate = 16000) {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = Math.floor(durationSeconds * sampleRate * blockAlign);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  return buffer;
}

async function runTestSuite() {
  console.log("\n=======================================================");
  console.log("SheCook — Stage 5, Task 3: Multilingual STT Test Suite");
  console.log("=======================================================\n");

  // -------------------------------------------------------------------------
  // 1. Language Definitions & Normalization
  // -------------------------------------------------------------------------
  console.log("[1] Language Definitions & Normalization");

  it("SUPPORTED_LANGUAGES defines all 4 required languages + auto", () => {
    assert.ok(SUPPORTED_LANGUAGES.en, "English mapping missing");
    assert.ok(SUPPORTED_LANGUAGES.hi, "Hindi mapping missing");
    assert.ok(SUPPORTED_LANGUAGES.mr, "Marathi mapping missing");
    assert.ok(SUPPORTED_LANGUAGES.gu, "Gujarati mapping missing");
    assert.ok(SUPPORTED_LANGUAGES.auto, "Auto mapping missing");

    assert.strictEqual(SUPPORTED_LANGUAGES.en.whisperCode, "en");
    assert.strictEqual(SUPPORTED_LANGUAGES.hi.whisperCode, "hi");
    assert.strictEqual(SUPPORTED_LANGUAGES.mr.whisperCode, "mr");
    assert.strictEqual(SUPPORTED_LANGUAGES.gu.whisperCode, "gu");
  });

  it("normalizeLanguageCode correctly normalizes inputs and aliases", () => {
    assert.strictEqual(normalizeLanguageCode("en"), "en");
    assert.strictEqual(normalizeLanguageCode("HI"), "hi");
    assert.strictEqual(normalizeLanguageCode("Marathi"), "mr");
    assert.strictEqual(normalizeLanguageCode("GUJARATI"), "gu");
    assert.strictEqual(normalizeLanguageCode("unknown"), "auto");
    assert.strictEqual(normalizeLanguageCode(null), "auto");
  });

  // -------------------------------------------------------------------------
  // 2. Service Input Validation & Error Guards
  // -------------------------------------------------------------------------
  console.log("\n[2] Audio Transcription Input Validation");

  await itAsync("createAudioTranscription throws error on empty audio file", async () => {
    try {
      await createAudioTranscription({
        file: Buffer.alloc(0),
      });
      assert.fail("Should have thrown on 0-byte buffer");
    } catch (err) {
      assert.ok(err instanceof GroqServiceError);
      assert.strictEqual(err.code, "API_ERROR");
      assert.strictEqual(err.statusCode, 400);
    }
  });

  await itAsync("createAudioTranscription throws MISSING_API_KEY when key is missing", async () => {
    const originalKey = process.env.GROQ_API_KEY;
    try {
      delete process.env.GROQ_API_KEY;
      await createAudioTranscription({
        file: Buffer.from("dummy-audio-bytes-at-least-some-content"),
      });
      assert.fail("Should have thrown MISSING_API_KEY");
    } catch (err) {
      assert.ok(err instanceof GroqServiceError);
      assert.strictEqual(err.code, "MISSING_API_KEY");
      assert.strictEqual(err.statusCode, 503);
    } finally {
      process.env.GROQ_API_KEY = originalKey;
    }
  });

  // -------------------------------------------------------------------------
  // 3. Live Multilingual Speech Transcription (All 4 Languages)
  // -------------------------------------------------------------------------
  console.log("\n[3] Live Multilingual Speech Transcription (Groq Whisper)");

  await itAsync("English: transcribes 'Add a new Gujarati Thali for 150 rupees.'", async () => {
    const phrase = "Add a new Gujarati Thali for 150 rupees";
    const audio = await getTestAudio(phrase, "en");
    const result = await createAudioTranscription({
      file: audio,
      filename: "test_en.mp3",
      language: "en",
    });

    assert.ok(typeof result.text === "string" && result.text.length > 0);
    assert.strictEqual(result.isEmpty, false);
    assert.ok(result.latencyMs > 0);
    const lower = result.text.toLowerCase();
    assert.ok(
      lower.includes("gujarati") || lower.includes("thali") || lower.includes("150"),
      `Expected phrase keywords in "${result.text}"`
    );
    console.log(`    English transcript (${result.latencyMs}ms): "${result.text.trim()}"`);
  });

  await itAsync("Hindi: transcribes 'मेरे मेन्यू में एक नई गुजराती थाली जोड़ो जिसकी कीमत 150 रुपये है।'", async () => {
    const phrase = "मेरे मेन्यू में एक नई गुजराती थाली जोड़ो जिसकी कीमत 150 रुपये है";
    const audio = await getTestAudio(phrase, "hi");
    const result = await createAudioTranscription({
      file: audio,
      filename: "test_hi.mp3",
      language: "hi",
    });

    assert.ok(typeof result.text === "string" && result.text.length > 0);
    assert.strictEqual(result.isEmpty, false);
    assert.ok(
      result.text.includes("गुजराती") || result.text.includes("थाली") || result.text.includes("150"),
      `Expected Hindi keywords in "${result.text}"`
    );
    console.log(`    Hindi transcript (${result.latencyMs}ms): "${result.text.trim()}"`);
  });

  await itAsync("Marathi: transcribes 'माझ्या मेनूमध्ये १५० रुपयांची नवीन गुजराती थाळी जोडा.'", async () => {
    const phrase = "माझ्या मेनूमध्ये १५० रुपयांची नवीन गुजराती थाळी जोडा";
    const audio = await getTestAudio(phrase, "mr");
    const result = await createAudioTranscription({
      file: audio,
      filename: "test_mr.mp3",
      language: "mr",
    });

    assert.ok(typeof result.text === "string" && result.text.length > 0);
    assert.strictEqual(result.isEmpty, false);
    assert.ok(
      result.text.includes("गुजराती") || result.text.includes("था") || result.text.includes("मेनू"),
      `Expected Marathi keywords in "${result.text}"`
    );
    console.log(`    Marathi transcript (${result.latencyMs}ms): "${result.text.trim()}"`);
  });

  await itAsync("Gujarati: transcribes 'મારા મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો.'", async () => {
    const phrase = "મારા મેનુમાં 150 રૂપિયાની નવી ગુજરાતી થાળી ઉમેરો";
    const audio = await getTestAudio(phrase, "gu");
    const result = await createAudioTranscription({
      file: audio,
      filename: "test_gu.mp3",
      language: "gu",
    });

    assert.ok(typeof result.text === "string" && result.text.length > 0);
    assert.strictEqual(result.isEmpty, false);
    assert.ok(
      result.text.includes("ગુજરાતી") || result.text.includes("મેનુ") || result.text.includes("થાળી"),
      `Expected Gujarati keywords in "${result.text}"`
    );
    console.log(`    Gujarati transcript (${result.latencyMs}ms): "${result.text.trim()}"`);
  });

  // -------------------------------------------------------------------------
  // 4. Mixed Language Speech (Hinglish)
  // -------------------------------------------------------------------------
  console.log("\n[4] Mixed-Language Speech Support (Hinglish)");

  await itAsync("Hinglish: transcribes mixed Hindi-English phrase with automatic detection", async () => {
    const phrase = "Aaj menu mein Gujarati thali add karo 150 rupees mein";
    const audio = await getTestAudio(phrase, "hi");
    const result = await createAudioTranscription({
      file: audio,
      filename: "test_hinglish.mp3",
      language: "auto",
    });

    assert.ok(typeof result.text === "string" && result.text.length > 0);
    assert.strictEqual(result.isEmpty, false);
    console.log(`    Hinglish transcript (${result.latencyMs}ms): "${result.text.trim()}"`);
  });

  // -------------------------------------------------------------------------
  // 5. Silence Detection
  // -------------------------------------------------------------------------
  console.log("\n[5] Silence & Inaudible Audio Detection");

  await itAsync("Silence audio returns isEmpty: true or empty transcript", async () => {
    const silentWav = createSilentWavBuffer(2);
    const result = await createAudioTranscription({
      file: silentWav,
      filename: "silent.wav",
      language: "auto",
    });

    assert.strictEqual(result.isEmpty, true);
    assert.strictEqual(result.text, "");
  });

  // -------------------------------------------------------------------------
  // 6. Backend API Route End-to-End Authentication & Validation
  // -------------------------------------------------------------------------
  console.log("\n[6] POST /api/seller/assistant/transcribe HTTP Route");

  await connectDB();

  // Find or create test seller and customer accounts for HTTP route testing
  let sellerUser = await User.findOne({ email: "seller_voice_test@shecook.com" });
  if (!sellerUser) {
    sellerUser = await User.create({
      name: "Voice Test Seller",
      email: "seller_voice_test@shecook.com",
      passwordHash: "dummyHashForTestingOnly123456",
      role: "seller",
      accountStatus: "active",
    });
  }

  let sellerProfile = await Seller.findOne({ userId: sellerUser._id });
  if (!sellerProfile) {
    sellerProfile = await Seller.create({
      userId: sellerUser._id,
      displayName: "Voice Test Kitchen",
      description: "Automated test kitchen profile",
      cuisineTypes: ["Gujarati", "North Indian"],
      publicLocation: "Bandra, Mumbai",
      isAvailable: true,
    });
  }

  let customerUser = await User.findOne({ email: "customer_voice_test@shecook.com" });
  if (!customerUser) {
    customerUser = await User.create({
      name: "Voice Test Customer",
      email: "customer_voice_test@shecook.com",
      passwordHash: "dummyHashForTestingOnly123456",
      role: "customer",
      accountStatus: "active",
    });
  }

  const sellerToken = await createSessionToken({
    userId: sellerUser._id.toString(),
    email: sellerUser.email,
    role: "seller",
    name: sellerUser.name,
  });

  const customerToken = await createSessionToken({
    userId: customerUser._id.toString(),
    email: customerUser.email,
    role: "customer",
    name: customerUser.name,
  });

  const { POST: transcribeRoute } = await import(
    "../src/app/api/seller/assistant/transcribe/route.ts"
  );

  await itAsync("Rejects unauthenticated call with 401 UNAUTHORIZED", async () => {
    const formData = new FormData();
    formData.append("file", new Blob([Buffer.from("dummy audio")]), "test.wav");
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 401);
  });

  await itAsync("Rejects customer role with 403 FORBIDDEN", async () => {
    const formData = new FormData();
    formData.append("file", new Blob([Buffer.from("dummy audio")]), "test.wav");
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${customerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 403);
  });

  await itAsync("Rejects missing audio file with 400 MISSING_AUDIO", async () => {
    const formData = new FormData();
    formData.append("language", "hi");
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "MISSING_AUDIO");
  });

  await itAsync("Rejects audio below min size (<100 bytes) with 400 AUDIO_EMPTY", async () => {
    const formData = new FormData();
    formData.append("file", new Blob([Buffer.alloc(10)], { type: "audio/webm" }), "tiny.webm");
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "AUDIO_EMPTY");
  });

  await itAsync("Rejects unsupported format with 415 UNSUPPORTED_FORMAT", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([Buffer.alloc(500)], { type: "image/png" }),
      "picture.png"
    );
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 415);
    const json = await res.json();
    assert.strictEqual(json.error.code, "UNSUPPORTED_FORMAT");
  });

  await itAsync("Rejects unsupported language code with 400 UNSUPPORTED_LANGUAGE", async () => {
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([Buffer.alloc(500)], { type: "audio/webm" }),
      "audio.webm"
    );
    formData.append("language", "fr");
    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, "UNSUPPORTED_LANGUAGE");
  });

  await itAsync("Authenticates seller and transcribes live Hindi audio with 200 OK", async () => {
    const testAudio = await getTestAudio(
      "मेरे मेन्यू में एक नई गुजराती थाली जोड़ो जिसकी कीमत 150 रुपये है",
      "hi"
    );
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([testAudio], { type: "audio/mp3" }),
      "test_order.mp3"
    );
    formData.append("language", "hi");

    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.ok(typeof json.data.transcript === "string" && json.data.transcript.length > 0);
    assert.strictEqual(json.data.isEmpty, false);
    assert.strictEqual("apiKey" in json.data, false);
    assert.strictEqual("apiKey" in json, false);
    console.log(`    Endpoint returned: "${json.data.transcript.trim()}"`);
  });

  await itAsync("Silence audio returns 200 with isEmpty: true and helpful message", async () => {
    const silentWav = createSilentWavBuffer(2);
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([silentWav], { type: "audio/wav" }),
      "silent.wav"
    );

    const req = new Request("http://localhost:3000/api/seller/assistant/transcribe", {
      method: "POST",
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=${sellerToken}`,
      },
      body: formData,
    });

    const res = await transcribeRoute(req);
    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.isEmpty, true);
    assert.ok(json.data.message.includes("No audible speech"));
  });

  // Cleanup test users
  await User.deleteMany({ email: { $in: ["seller_voice_test@shecook.com", "customer_voice_test@shecook.com"] } });
  await Seller.deleteMany({ _id: sellerProfile._id });

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log("\n=======================================================");
  console.log(`All ${passedCount} / ${totalCount} Stage 5 Task 3 assertions passed successfully!`);
  console.log("=======================================================\n");
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\n❌ Test suite failed:", err);
    process.exit(1);
  });
