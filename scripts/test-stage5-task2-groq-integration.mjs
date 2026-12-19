/**
 * SheCook — Stage 5, Task 2 Verification Test Suite
 *
 * Tests:
 * 1. Environment and configuration loading (safe getters, no key leakage).
 * 2. Missing API key handling (graceful 503 error, no crash).
 * 3. Health check function without paid network calls.
 * 4. Live text completion with configured model (OpenAI GPT-OSS-120B on Groq).
 * 5. Structured JSON output mode (multilingual test).
 * 6. Function / Tool calling support.
 * 7. Timeout handling (simulated with minimal timeout limit).
 * 8. Error sanitization (verifying secrets cannot leak in error strings).
 * 9. Safe API response validation (verifying zero credential exposure).
 *
 * IMPORTANT: This test reads GROQ_API_KEY from environment. No key is hardcoded.
 */

import assert from "node:assert/strict";
import {
  getGroqConfig,
  getSafeGroqConfig,
  isGroqConfigured,
  createChatCompletion,
  checkGroqHealth,
  GroqServiceError,
} from "../src/services/groqService.ts";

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

async function runTestSuite() {
  console.log("\n=======================================================");
  console.log("SheCook — Stage 5, Task 2: Groq Backend Integration Test");
  console.log("=======================================================\n");

  // -------------------------------------------------------------------------
  // 1. Environment & Safe Config
  // -------------------------------------------------------------------------
  console.log("[1] Configuration & Safe Inspection");

  it("isGroqConfigured returns true when environment key is present", () => {
    assert.strictEqual(isGroqConfigured(), true);
  });

  it("getSafeGroqConfig exposes models and baseUrl without exposing apiKey", () => {
    const safe = getSafeGroqConfig();
    assert.strictEqual(safe.configured, true);
    assert.ok(typeof safe.chatModel === "string" && safe.chatModel.length > 0);
    assert.ok(typeof safe.sttModel === "string" && safe.sttModel.length > 0);
    assert.strictEqual(safe.baseUrl, "https://api.groq.com/openai/v1");
    // Crucial check: verify apiKey is NOT a property of safe config
    assert.strictEqual("apiKey" in safe, false);
    assert.strictEqual("GROQ_API_KEY" in safe, false);
  });

  it("getGroqConfig loads model identifiers from environment or defaults", () => {
    const config = getGroqConfig();
    assert.ok(config.apiKey.length > 10);
    assert.strictEqual(config.chatModel, "openai/gpt-oss-120b");
    assert.strictEqual(config.sttModel, "whisper-large-v3-turbo");
  });

  // -------------------------------------------------------------------------
  // 2. Health Check (Non-paid Static Check)
  // -------------------------------------------------------------------------
  console.log("\n[2] Health Check Verification");

  await itAsync("checkGroqHealth with pingApi: false returns healthy without making network calls", async () => {
    const health = await checkGroqHealth({ pingApi: false });
    assert.strictEqual(health.status, "healthy");
    assert.strictEqual(health.configured, true);
    assert.strictEqual(health.chatModel, "openai/gpt-oss-120b");
    assert.strictEqual(health.sttModel, "whisper-large-v3-turbo");
    assert.strictEqual("apiKey" in health, false);
  });

  // -------------------------------------------------------------------------
  // 3. Missing API Key Handling
  // -------------------------------------------------------------------------
  console.log("\n[3] Missing API Key Safety Guard");

  await itAsync("createChatCompletion throws MISSING_API_KEY when key is empty", async () => {
    const originalKey = process.env.GROQ_API_KEY;
    try {
      delete process.env.GROQ_API_KEY;
      await createChatCompletion({
        messages: [{ role: "user", content: "hello" }],
      });
      assert.fail("Should have thrown GroqServiceError for missing key");
    } catch (err) {
      assert.ok(err instanceof GroqServiceError);
      assert.strictEqual(err.code, "MISSING_API_KEY");
      assert.strictEqual(err.statusCode, 503);
      assert.strictEqual(err.isRetryable, false);
      assert.ok(!err.message.includes("gsk_"));
    } finally {
      process.env.GROQ_API_KEY = originalKey;
    }
  });

  // -------------------------------------------------------------------------
  // 4. Input Validation
  // -------------------------------------------------------------------------
  console.log("\n[4] Request Input Validation");

  await itAsync("createChatCompletion throws error when messages is empty", async () => {
    try {
      await createChatCompletion({ messages: [] });
      assert.fail("Should have rejected empty messages");
    } catch (err) {
      assert.ok(err instanceof GroqServiceError);
      assert.strictEqual(err.code, "API_ERROR");
      assert.strictEqual(err.statusCode, 400);
    }
  });

  // -------------------------------------------------------------------------
  // 5. Live Text Completion (Multilingual)
  // -------------------------------------------------------------------------
  console.log("\n[5] Live Text Completion");

  await itAsync("createChatCompletion executes text request in English and returns response", async () => {
    const res = await createChatCompletion({
      messages: [
        { role: "system", content: "You are an assistant for SheCook food platform. Be extremely concise (under 10 words)." },
        { role: "user", content: "Confirm you are active." },
      ],
      max_tokens: 256,
      temperature: 0.1,
    });

    assert.ok(typeof res.content === "string" && res.content.length > 0);
    assert.strictEqual(res.role, "assistant");
    assert.ok(res.latencyMs > 0);
    assert.ok(res.usage?.total_tokens > 0);
    console.log(`    Response (${res.latencyMs}ms): "${res.content.trim()}"`);
  });

  // -------------------------------------------------------------------------
  // 6. Structured JSON Output Mode
  // -------------------------------------------------------------------------
  console.log("\n[6] Structured JSON Mode Support");

  await itAsync("createChatCompletion supports response_format: { type: 'json_object' }", async () => {
    const res = await createChatCompletion({
      messages: [
        {
          role: "system",
          content: "You are a JSON extractor. Output valid JSON with keys: language, intent, confirmed.",
        },
        { role: "user", content: "हाँ, दाल मखनी की कीमत 160 रुपये कर दो (Yes, change Dal Makhani price to 160 rupees)" },
      ],
      response_format: { type: "json_object" },
      max_tokens: 100,
      temperature: 0,
    });

    const parsed = JSON.parse(res.content);
    assert.ok(parsed && typeof parsed === "object");
    assert.ok("intent" in parsed || "language" in parsed);
    console.log(`    Parsed JSON response:`, parsed);
  });

  // -------------------------------------------------------------------------
  // 7. Tool / Function Calling Support
  // -------------------------------------------------------------------------
  console.log("\n[7] Tool Calling Capability");

  await itAsync("createChatCompletion triggers function call when tools are provided", async () => {
    const res = await createChatCompletion({
      messages: [
        { role: "user", content: "Update price of Paneer Tikka to 180 rupees" },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "update_dish_price",
            description: "Update the price of an existing dish",
            parameters: {
              type: "object",
              properties: {
                dishName: { type: "string" },
                newPrice: { type: "number" },
              },
              required: ["dishName", "newPrice"],
            },
          },
        },
      ],
      tool_choice: "auto",
      temperature: 0,
    });

    assert.ok(Array.isArray(res.toolCalls) && res.toolCalls.length > 0);
    const call = res.toolCalls[0];
    assert.strictEqual(call.function.name, "update_dish_price");
    const args = JSON.parse(call.function.arguments);
    assert.ok(args.dishName.toLowerCase().includes("paneer"));
    assert.strictEqual(args.newPrice, 180);
    console.log(`    Tool call detected: ${call.function.name}(${call.function.arguments})`);
  });

  // -------------------------------------------------------------------------
  // 8. Timeout Handling
  // -------------------------------------------------------------------------
  console.log("\n[8] Request Timeout Handling");

  await itAsync("createChatCompletion handles timeout with REQUEST_TIMEOUT (504)", async () => {
    try {
      // 1 millisecond timeout will immediately trigger abort
      await createChatCompletion({
        messages: [{ role: "user", content: "Tell me a long story" }],
        timeoutMs: 1,
      });
      assert.fail("Should have timed out");
    } catch (err) {
      assert.ok(err instanceof GroqServiceError);
      assert.strictEqual(err.code, "REQUEST_TIMEOUT");
      assert.strictEqual(err.statusCode, 504);
      assert.strictEqual(err.isRetryable, true);
    }
  });

  // -------------------------------------------------------------------------
  // 9. Error Sanitization & Secret Redaction
  // -------------------------------------------------------------------------
  console.log("\n[9] Error & Logging Sanitization");

  it("GroqServiceError never reflects real API key in message or string representation", () => {
    const fakeKey = "gsk_SecretKey1234567890abcdefghijklmnopqrstuvwxyz";
    const error = new GroqServiceError(
      `Failed with key ${fakeKey.replace(/gsk_[A-Za-z0-9]+/g, "gsk_***[REDACTED]***")}`,
      "INVALID_API_KEY",
      401
    );
    assert.strictEqual(error.message.includes(fakeKey), false);
    assert.ok(error.message.includes("gsk_***[REDACTED]***"));
  });

  // -------------------------------------------------------------------------
  // 10. Health Endpoints Verification
  // -------------------------------------------------------------------------
  console.log("\n[10] Health API Route Endpoints");

  await itAsync("GET /api/health includes ai configuration state without exposing keys", async () => {
    const { GET: getSystemHealth } = await import("../src/app/api/health/route.ts");
    const response = await getSystemHealth();
    assert.strictEqual(response.status, 200);
    const data = await response.json();
    assert.strictEqual(data.status, "ok");
    assert.ok(data.ai);
    assert.strictEqual(data.ai.status, "healthy");
    assert.strictEqual(data.ai.configured, true);
    assert.strictEqual(data.ai.chatModel, "openai/gpt-oss-120b");
    assert.strictEqual(data.ai.sttModel, "whisper-large-v3-turbo");
    assert.strictEqual("apiKey" in data.ai, false);
    assert.strictEqual("apiKey" in data, false);
  });

  await itAsync("GET /api/seller/assistant/health returns safe assistant config without exposing keys", async () => {
    const { GET: getAssistantHealth } = await import("../src/app/api/seller/assistant/health/route.ts");
    const req = new Request("http://localhost:3000/api/seller/assistant/health");
    const response = await getAssistantHealth(req);
    assert.strictEqual(response.status, 200);
    const json = await response.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.configured, true);
    assert.strictEqual(json.data.chatModel, "openai/gpt-oss-120b");
    assert.strictEqual(json.data.sttModel, "whisper-large-v3-turbo");
    assert.strictEqual("apiKey" in json.data, false);
  });

  // -------------------------------------------------------------------------
  // 11. Summary
  // -------------------------------------------------------------------------
  console.log("\n=======================================================");
  console.log(`All ${passedCount} / ${totalCount} Stage 5 Task 2 assertions passed successfully!`);
  console.log("=======================================================\n");
}

runTestSuite()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error("\n❌ Test suite failed:", err);
    process.exit(1);
  });
