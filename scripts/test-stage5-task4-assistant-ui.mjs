/**
 * SheCook — Stage 5, Task 4: Seller Voice Assistant Frontend Interface Test Suite
 *
 * Verifies:
 * 1. VoiceAssistantModal component exists and exports a valid React component.
 * 2. Component contains all required UI elements:
 *    - Assistant heading & welcome message.
 *    - Large microphone button with push-to-talk state.
 *    - Sound wave visualization.
 *    - Start, Stop, and Cancel recording controls.
 *    - Transcribed text preview with inline editing before submit.
 *    - Multi-language selector (English, Hindi, Marathi, Gujarati, Auto).
 *    - Text input fallback for environments without microphone access.
 *    - Action confirmation cards ready for subsequent automation tasks.
 * 3. Language preference persistence using local storage key.
 * 4. Integration into Seller Dashboard (src/app/seller/page.tsx).
 * 5. Role isolation: Voice Assistant is embedded only in the authenticated seller portal.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  SUPPORTED_LANGUAGES,
  normalizeLanguageCode,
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
  console.log("SheCook — Stage 5, Task 4: Assistant Interface Test");
  console.log("=======================================================\n");

  const modalPath = path.resolve("src/components/seller/VoiceAssistantModal.tsx");
  const sellerPagePath = path.resolve("src/app/seller/page.tsx");

  // -------------------------------------------------------------------------
  // 1. Component File Existence & Exports
  // -------------------------------------------------------------------------
  console.log("[1] Component Structure & Export Verification");

  it("VoiceAssistantModal file exists at src/components/seller/VoiceAssistantModal.tsx", () => {
    assert.strictEqual(fs.existsSync(modalPath), true);
  });

  const modalContent = fs.readFileSync(modalPath, "utf-8");

  it("VoiceAssistantModal declares 'use client' directive", () => {
    assert.ok(modalContent.startsWith('"use client";') || modalContent.includes('"use client"'));
  });

  it("VoiceAssistantModal exports default component function", () => {
    assert.ok(modalContent.includes("export default function VoiceAssistantModal"));
  });

  // -------------------------------------------------------------------------
  // 2. Multilingual Language Selector Requirements
  // -------------------------------------------------------------------------
  console.log("\n[2] Multilingual Language Selector");

  it("Supports Auto Detect and all 4 vernacular languages (en, hi, mr, gu)", () => {
    assert.ok(modalContent.includes('value="auto"'));
    assert.ok(modalContent.includes('value="en"'));
    assert.ok(modalContent.includes('value="hi"'));
    assert.ok(modalContent.includes('value="mr"'));
    assert.ok(modalContent.includes('value="gu"'));

    assert.ok(modalContent.includes("Auto Detect"));
    assert.ok(modalContent.includes("English"));
    assert.ok(modalContent.includes("हिंदी"));
    assert.ok(modalContent.includes("मराठी"));
    assert.ok(modalContent.includes("ગુજરાતી"));
  });

  it("Language preference is saved to persistent storage key 'shecook_assistant_lang'", () => {
    assert.ok(modalContent.includes('const STORAGE_LANG_KEY = "shecook_assistant_lang"'));
    assert.ok(modalContent.includes("localStorage.setItem(STORAGE_LANG_KEY"));
  });

  // -------------------------------------------------------------------------
  // 3. Audio Recording & Controls
  // -------------------------------------------------------------------------
  console.log("\n[3] Audio Recording Controls & Visual Feedback");

  it("Includes large push-to-talk microphone button with visual state", () => {
    assert.ok(modalContent.includes("handleStartRecording"));
    assert.ok(modalContent.includes("aria-label=\"Start voice recording\""));
    assert.ok(modalContent.includes("w-14 h-14 sm:w-16 sm:h-16")); // Large touch target
  });

  it("Provides Stop and Cancel recording controls during active recording", () => {
    assert.ok(modalContent.includes("handleStopRecording"));
    assert.ok(modalContent.includes("handleCancelRecording"));
    assert.ok(modalContent.includes("Done Speaking"));
    assert.ok(modalContent.includes("Cancel"));
  });

  it("Contains active recording visual feedback (wave animation & timer)", () => {
    assert.ok(modalContent.includes("Listening ("));
    assert.ok(modalContent.includes("animate-bounce")); // Sound wave bars
    assert.ok(modalContent.includes("recordingSeconds")); // Elapsed timer
  });

  it("Requests microphone access only upon user action (never on mount)", () => {
    // Check that getUserMedia is only called inside handleStartRecording
    const startRecordingBlock = modalContent.split("handleStartRecording =")[1]?.split("handleStopRecording")[0];
    assert.ok(startRecordingBlock?.includes("navigator.mediaDevices.getUserMedia"));
    // Ensure no automatic useEffect requests mic permission on mount
    assert.strictEqual(modalContent.includes("useEffect(() => {\n    navigator.mediaDevices.getUserMedia"), false);
  });

  // -------------------------------------------------------------------------
  // 4. Transcription Preview & Edit Before Submission
  // -------------------------------------------------------------------------
  console.log("\n[4] Transcription Preview & Inline Editing");

  it("Renders transcript preview with textarea allowing seller edits before submit", () => {
    assert.ok(modalContent.includes("showPreviewEdit"));
    assert.ok(modalContent.includes("transcriptPreview"));
    assert.ok(modalContent.includes("Verify or edit your transcribed command:"));
    assert.ok(modalContent.includes("Send Command"));
    assert.ok(modalContent.includes("Speak Again"));
    assert.ok(modalContent.includes("Discard"));
  });

  it("Connects to backend transcription endpoint /api/seller/assistant/transcribe", () => {
    assert.ok(modalContent.includes('fetch("/api/seller/assistant/transcribe"'));
  });

  // -------------------------------------------------------------------------
  // 5. Text Input Fallback
  // -------------------------------------------------------------------------
  console.log("\n[5] Text Input Fallback");

  it("Renders accessible typing input fallback when microphone is unavailable", () => {
    assert.ok(modalContent.includes("textInput"));
    assert.ok(modalContent.includes("Or type in English, हिंदी, मराठी, ગુજરાતી..."));
    assert.ok(modalContent.includes("handleSubmitMessage(textInput, false)"));
  });

  it("Handles microphone permission denial gracefully with clear guidance", () => {
    assert.ok(modalContent.includes("micPermissionDenied"));
    assert.ok(modalContent.includes("Mic blocked. You can continue typing commands"));
  });

  // -------------------------------------------------------------------------
  // 6. Action Confirmation Cards Ready for Tasks 5 & 6
  // -------------------------------------------------------------------------
  console.log("\n[6] Action Confirmation Cards");

  it("Includes Action Confirmation Card layout for future tasks", () => {
    assert.ok(modalContent.includes("actionCard"));
    assert.ok(modalContent.includes("Confirm Action"));
    assert.ok(modalContent.includes("actionType"));
  });

  // -------------------------------------------------------------------------
  // 7. Seller Dashboard Integration (src/app/seller/page.tsx)
  // -------------------------------------------------------------------------
  console.log("\n[7] Seller Dashboard Integration");

  const sellerContent = fs.readFileSync(sellerPagePath, "utf-8");

  it("Seller dashboard imports VoiceAssistantModal", () => {
    assert.ok(sellerContent.includes('import VoiceAssistantModal from "@/components/seller/VoiceAssistantModal"'));
  });

  it("Seller dashboard renders VoiceAssistantModal when showVoiceModal is true", () => {
    assert.ok(sellerContent.includes("<VoiceAssistantModal"));
    assert.ok(sellerContent.includes("isOpen={showVoiceModal}"));
    assert.ok(sellerContent.includes("onClose={() => setShowVoiceModal(false)}"));
  });

  it("Seller dashboard features prominent Voice Assistant hero section", () => {
    assert.ok(sellerContent.includes("Your Hands-Free Voice Assistant 🎙️"));
    assert.ok(sellerContent.includes("Open Voice Assistant"));
    assert.ok(sellerContent.includes("Multilingual AI Assistant · Live"));
  });

  // -------------------------------------------------------------------------
  // 8. Role Isolation
  // -------------------------------------------------------------------------
  console.log("\n[8] Role Isolation & Security");

  it("Customer and Admin pages do not render the seller VoiceAssistantModal", () => {
    const customerContent = fs.readFileSync("src/app/customer/page.tsx", "utf-8");
    const adminContent = fs.readFileSync("src/app/admin/page.tsx", "utf-8");

    assert.strictEqual(customerContent.includes("VoiceAssistantModal"), false);
    assert.strictEqual(adminContent.includes("VoiceAssistantModal"), false);
  });

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log("\n=======================================================");
  console.log(`All ${passedCount} / ${totalCount} Stage 5 Task 4 assertions passed successfully!`);
  console.log("=======================================================\n");
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("\n❌ Test suite failed:", err);
    process.exit(1);
  });

