"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  Send,
  Square,
  RotateCcw,
  Volume2,
  VolumeX,
  Globe,
  X,
  Check,
  Loader2,
  AlertCircle,
  Sparkles,
  ChefHat,
  Keyboard,
  Edit3,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  SUPPORTED_LANGUAGES,
  SupportedLanguage,
  normalizeLanguageCode,
} from "@/services/groqService";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AssistantMessageSender = "seller" | "assistant" | "system";

export interface AssistantActionCard {
  title: string;
  actionType: string;
  description: string;
  parameters: Record<string, unknown>;
  actionId?: string;
  confirmed?: boolean;
  cancelled?: boolean;
  resultMessage?: string;
}

export interface AssistantMessage {
  id: string;
  sender: AssistantMessageSender;
  text: string;
  timestamp: string;
  language?: string;
  isVoice?: boolean;
  actionCard?: AssistantActionCard;
}

export interface VoiceAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  sellerName?: string;
}

const STORAGE_LANG_KEY = "shecook_assistant_lang";

// ---------------------------------------------------------------------------
// Helpers: Text Sanitization, Voice Matching & Greetings
// ---------------------------------------------------------------------------

/**
 * Strips markdown formatting, emojis, URLs, and excessive whitespace so speech synthesis
 * utters natural words rather than reading asterisks, hashtags, or emoji Unicode names.
 */
export function sanitizeTextForSpeech(text: string): string {
  if (!text) return "";
  return text
    // Remove markdown links [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove markdown formatting like bold, italic, strikethrough, inline code
    .replace(/[*_#`~[\]]/g, " ")
    // Remove emojis (common emoji Unicode blocks)
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    // Normalize repeated whitespace
    .replace(/\s+/g, " ")
    .trim();
}

export interface DeviceVoiceMatch {
  voice: SpeechSynthesisVoice | null;
  isExactMatch: boolean;
  language: string;
}

/**
 * Inspects device voices and returns the best matching voice for a given language code.
 */
export function findBestDeviceVoice(
  voices: SpeechSynthesisVoice[],
  langCode: string
): DeviceVoiceMatch {
  const normalized = normalizeLanguageCode(langCode);
  if (!voices || voices.length === 0) {
    return { voice: null, isExactMatch: false, language: normalized };
  }

  const targetTag = SUPPORTED_LANGUAGES[normalized]?.speechSynthesisVoice || "en-IN";
  const primaryLang = targetTag.split("-")[0].toLowerCase(); // e.g. "hi", "mr", "gu", "en"

  // 1. Try exact match (e.g. "hi-IN", "gu-IN", "mr-IN")
  const exactMatch = voices.find(
    (v) =>
      v.lang.toLowerCase() === targetTag.toLowerCase() ||
      v.lang.toLowerCase().replace("_", "-") === targetTag.toLowerCase()
  );
  if (exactMatch) {
    return { voice: exactMatch, isExactMatch: true, language: normalized };
  }

  // 2. Try prefix match on primary language (e.g. starts with "hi", "mr", "gu")
  const prefixMatch = voices.find((v) =>
    v.lang.toLowerCase().replace("_", "-").startsWith(primaryLang)
  );
  if (prefixMatch) {
    return { voice: prefixMatch, isExactMatch: true, language: normalized };
  }

  // 3. Indian English / English fallback for en / auto
  if (normalized === "en" || normalized === "auto") {
    const enIn = voices.find((v) => v.lang.toLowerCase().includes("en-in"));
    if (enIn) return { voice: enIn, isExactMatch: true, language: "en" };
    const anyEn = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (anyEn) return { voice: anyEn, isExactMatch: false, language: "en" };
  }

  // 4. No voice found for this language
  return { voice: null, isExactMatch: false, language: normalized };
}

/**
 * Returns a warm, respectful localized welcome message.
 */
export function getWelcomeText(lang: string, name: string = "Home Chef"): string {
  switch (lang) {
    case "hi":
      return `नमस्ते ${name}! 🙏 मैं आपकी शेकुक हैंड्स-फ्री किचन साथी हूँ। आप मेन्यू, रसोई या ऑर्डर्स के बारे में हिंदी, मराठी, ગુજરાતી या English में बात कर सकती हैं।`;
    case "mr":
      return `नमस्ते ${name}! 🙏 मी तुमची शेकूक हँड्स-फ्री किचन साथी आहे. तुम्ही मेनू, किचन किंवा ऑर्डर्सबद्दल मराठी, हिंदी, ગુજરાતી किंवा English मध्ये बोलू शकता.`;
    case "gu":
      return `નમસ્તે ${name}! 🙏 હું તમારી શેકુક હેન્ડ્સ-ફ્રી કિચન સાથી છું. તમે મેનુ, રસોડું અથવા ઓર્ડર્સ વિશે ગુજરાતી, हिंदी, मराठी અથવા English માં વાત કરી શકો છો.`;
    default:
      return `Namaste ${name}! 🙏 I am your SheCook Hands-Free Kitchen Assistant. You can speak to me naturally in English, हिंदी, मराठी, or ગુજરાતી.`;
  }
}

// ---------------------------------------------------------------------------
// Main Voice Assistant Modal Component
// ---------------------------------------------------------------------------

export default function VoiceAssistantModal({
  isOpen,
  onClose,
  sellerName = "Home Chef",
}: VoiceAssistantModalProps) {
  // Language state initialized from storage
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedLanguage>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(STORAGE_LANG_KEY);
        if (stored) return normalizeLanguageCode(stored);
      } catch {
        // Storage access not permitted
      }
    }
    return "auto";
  });

  // Unique message counter ref for deterministic key generation
  const messageCounterRef = useRef<number>(100);

  // Conversation history
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: "welcome-1",
      sender: "assistant",
      text: getWelcomeText(selectedLanguage, sellerName),
      timestamp: "Just now",
    },
  ]);

  // Audio recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [isThinking, setIsThinking] = useState<boolean>(false);
  const [micPermissionDenied, setMicPermissionDenied] = useState<boolean>(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);

  // Transcription preview & editing state
  const [transcriptPreview, setTranscriptPreview] = useState<string>("");
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [showPreviewEdit, setShowPreviewEdit] = useState<boolean>(false);

  // Text input fallback
  const [textInput, setTextInput] = useState<string>("");

  // Speech synthesis (TTS) & Device voices state
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(true);
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // References
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);

  // Populate device voices safely on mount
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    const updateVoices = () => {
      const v = window.speechSynthesis.getVoices();
      if (v && v.length > 0) {
        setDeviceVoices(v);
      }
    };

    updateVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  // Save language preference & update greeting if fresh conversation
  const handleLanguageChange = (lang: SupportedLanguage) => {
    setSelectedLanguage(lang);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_LANG_KEY, lang);
      } catch {
        // Ignore storage errors
      }
    }

    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id.startsWith("welcome")) {
        return [
          {
            id: `welcome-${Date.now()}`,
            sender: "assistant",
            text: getWelcomeText(lang, sellerName),
            timestamp: "Just now",
            language: lang !== "auto" ? lang : undefined,
          },
        ];
      }
      return prev;
    });
  };

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTranscribing, showPreviewEdit, isThinking]);

  // Clean up streams & timers on unmount
  const stopAllAudioTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAllAudioTracks();
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAllAudioTracks]);

  // Handle closing modal
  const handleModalClose = () => {
    if (isRecording) {
      handleCancelRecording();
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    onClose();
  };

  // -------------------------------------------------------------------------
  // Speech Synthesis (Audio Read-Aloud with Device Voice Matching)
  // -------------------------------------------------------------------------
  const speakText = useCallback(
    (text: string, langCode: string = selectedLanguage) => {
      if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
        return;
      }

      const clean = sanitizeTextForSpeech(text);
      if (!clean) return;

      window.speechSynthesis.cancel();

      const normalized = normalizeLanguageCode(langCode);
      const { voice } = findBestDeviceVoice(deviceVoices, normalized);

      // If vernacular was requested but no matching voice exists on this device
      if (["hi", "mr", "gu"].includes(normalized) && !voice) {
        const langName = SUPPORTED_LANGUAGES[normalized]?.name || normalized;
        setVoiceNotice(
          `Note: Native ${langName} voice is not installed on this device. Displaying text response.`
        );
        // Fall back cleanly to text; don't speak garbled English accents
        setIsSpeaking(false);
        return;
      } else {
        setVoiceNotice(null);
      }

      try {
        const utterance = new SpeechSynthesisUtterance(clean);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        } else {
          utterance.lang = SUPPORTED_LANGUAGES[normalized]?.speechSynthesisVoice || "en-IN";
        }

        utterance.rate = 0.95;
        utterance.pitch = 1.0;

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => setIsSpeaking(false);
        utterance.onerror = () => setIsSpeaking(false);

        window.speechSynthesis.speak(utterance);
      } catch (err) {
        console.warn("TTS invocation notice:", err);
        setIsSpeaking(false);
      }
    },
    [ttsEnabled, selectedLanguage, deviceVoices]
  );

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  // -------------------------------------------------------------------------
  // Audio Recording Handlers (MediaRecorder)
  // -------------------------------------------------------------------------
  const handleStartRecording = async () => {
    setStatusError(null);
    setTranscriptPreview("");
    setShowPreviewEdit(false);
    setMicPermissionDenied(false);

    if (isSpeaking) {
      stopSpeaking();
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setStatusError("Microphone access is not supported in this browser. Please type your command below.");
      return;
    }

    try {
      // 1. Request microphone permission explicitly upon click
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      // 2. Determine best supported audio container
      let mimeType = "audio/webm";
      if (typeof MediaRecorder !== "undefined") {
        if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
          mimeType = "audio/webm;codecs=opus";
        } else if (MediaRecorder.isTypeSupported("audio/webm")) {
          mimeType = "audio/webm";
        } else if (MediaRecorder.isTypeSupported("audio/mp4")) {
          mimeType = "audio/mp4";
        } else if (MediaRecorder.isTypeSupported("audio/ogg")) {
          mimeType = "audio/ogg";
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];
        stopAllAudioTracks();
        setIsRecording(false);

        if (audioBlob.size > 100) {
          await sendAudioForTranscription(audioBlob);
        }
      };

      recorder.start(250); // Slice chunks every 250ms
      setIsRecording(true);
      setRecordingSeconds(0);

      // Start elapsed timer
      timerIntervalRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      console.error("Microphone access error:", err);
      setIsRecording(false);
      stopAllAudioTracks();

      if (err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        setMicPermissionDenied(true);
        setStatusError(
          "Microphone permission was denied. Please allow microphone access in your browser address bar, or type your request below."
        );
      } else {
        setStatusError("Unable to access microphone. You can type your request below.");
      }
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setIsRecording(false);
  };

  const handleCancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      // Discard recorded chunks before stopping
      audioChunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
    stopAllAudioTracks();
    setIsRecording(false);
    setRecordingSeconds(0);
    setTranscriptPreview("");
    setShowPreviewEdit(false);
    setStatusError(null);
  };

  // -------------------------------------------------------------------------
  // Send Audio to Transcription API
  // -------------------------------------------------------------------------
  const sendAudioForTranscription = async (audioBlob: Blob) => {
    setIsTranscribing(true);
    setStatusError(null);

    try {
      const formData = new FormData();
      formData.append("file", audioBlob, "recording.webm");
      if (selectedLanguage && selectedLanguage !== "auto") {
        formData.append("language", selectedLanguage);
      } else {
        formData.append("language", "auto");
      }

      const res = await fetch("/api/seller/assistant/transcribe", {
        method: "POST",
        body: formData,
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.success) {
        const errorMsg = json?.error?.message || "Transcription failed. Please try speaking again.";
        setStatusError(errorMsg);
        return;
      }

      const { transcript, isEmpty, detectedLanguage } = json.data;

      if (isEmpty || !transcript || !transcript.trim()) {
        setStatusError("No speech detected. Please speak clearly into your microphone and try again.");
        return;
      }

      // Display transcription preview for editing / confirmation
      setTranscriptPreview(transcript.trim());
      setDetectedLang(detectedLanguage || null);
      setShowPreviewEdit(true);
    } catch (err: unknown) {
      console.error("Transcription request error:", err);
      setStatusError("Network error reaching speech transcription. Please check your connection.");
    } finally {
      setIsTranscribing(false);
    }
  };

  // -------------------------------------------------------------------------
  // Submit Final Message (Spoken or Typed)
  // -------------------------------------------------------------------------
  const handleSubmitMessage = async (textToSend: string, isVoice = false) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;

    // Reset preview states
    setTranscriptPreview("");
    setShowPreviewEdit(false);
    setTextInput("");
    setStatusError(null);

    const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    // 1. Add Seller Message
    const nextSellerId = `seller-${messageCounterRef.current++}`;
    const sellerMsg: AssistantMessage = {
      id: nextSellerId,
      sender: "seller",
      text: trimmed,
      timestamp: now,
      isVoice,
      language: selectedLanguage !== "auto" ? selectedLanguage : detectedLang || undefined,
    };

    setMessages((prev) => [...prev, sellerMsg]);
    setIsThinking(true);

    try {
      // Prepare conversation history (up to last 8 turns)
      const conversationHistory = [...messages, sellerMsg].slice(-8).map((m) => ({
        sender: m.sender,
        text: m.text,
        language: m.language,
      }));

      const res = await fetch("/api/seller/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          language: selectedLanguage,
          conversationHistory,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success && data?.data) {
        const aiData = data.data;
        const nextAiId = `assistant-${messageCounterRef.current++}`;
        const aiMsg: AssistantMessage = {
          id: nextAiId,
          sender: "assistant",
          text: aiData.response,
          timestamp: "Just now",
          language: aiData.language,
          actionCard: aiData.confirmationAction
            ? {
                title: aiData.confirmationAction.title,
                actionType: aiData.confirmationAction.actionType,
                description: aiData.confirmationAction.description,
                parameters: aiData.confirmationAction.parameters,
                actionId: aiData.confirmationAction.actionId,
              }
            : undefined,
        };

        setMessages((prev) => [...prev, aiMsg]);
        speakText(aiData.response, (aiData.language as SupportedLanguage) || selectedLanguage);
      } else {
        // Fallback to local assistant acknowledgement if API returns error
        const assistantReply = generateAssistantAcknowledgement(trimmed, selectedLanguage);
        const nextAiId = `assistant-${messageCounterRef.current++}`;
        const aiMsg: AssistantMessage = {
          id: nextAiId,
          sender: "assistant",
          text: assistantReply.text,
          timestamp: "Just now",
          actionCard: assistantReply.actionCard,
        };

        setMessages((prev) => [...prev, aiMsg]);
        speakText(assistantReply.text, selectedLanguage);
      }
    } catch (err: unknown) {
      console.error("Assistant chat error:", err);
      const assistantReply = generateAssistantAcknowledgement(trimmed, selectedLanguage);
      const nextAiId = `assistant-${messageCounterRef.current++}`;
      const aiMsg: AssistantMessage = {
        id: nextAiId,
        sender: "assistant",
        text: assistantReply.text,
        timestamp: "Just now",
        actionCard: assistantReply.actionCard,
      };

      setMessages((prev) => [...prev, aiMsg]);
      speakText(assistantReply.text, selectedLanguage);
    } finally {
      setIsThinking(false);
    }
  };

  // -------------------------------------------------------------------------
  // Confirm and Execute Safe Backend Action (Stage 5, Task 6 & 9)
  // -------------------------------------------------------------------------
  const handleConfirmAction = async (messageId: string, actionId?: string) => {
    if (!actionId) {
      setStatusError("Action ID is missing. Please try requesting the action again.");
      return;
    }

    setExecutingActionId(actionId);
    setStatusError(null);

    try {
      const res = await fetch("/api/seller/assistant/action/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actionId,
          language: selectedLanguage,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        const successMsg = data.data.message || "Action executed successfully.";

        // Update card state in message list
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId && m.actionCard
              ? {
                  ...m,
                  actionCard: {
                    ...m.actionCard,
                    confirmed: true,
                    resultMessage: successMsg,
                  },
                }
              : m
          )
        );

        // Add follow-up assistant confirmation message in selected language
        const nextAiId = `assistant-${messageCounterRef.current++}`;
        const aiMsg: AssistantMessage = {
          id: nextAiId,
          sender: "assistant",
          text: `✅ ${successMsg}`,
          timestamp: "Just now",
          language: selectedLanguage !== "auto" ? selectedLanguage : undefined,
        };
        setMessages((prev) => [...prev, aiMsg]);
        speakText(successMsg, selectedLanguage);
      } else {
        const errorMsg = data?.error?.message || "Failed to execute action.";
        setStatusError(errorMsg);
        speakText(errorMsg, selectedLanguage);
      }
    } catch (err: unknown) {
      console.error("Action execution error:", err);
      setStatusError("Network error while confirming action. Please check your connection.");
    } finally {
      setExecutingActionId(null);
    }
  };

  // -------------------------------------------------------------------------
  // Cancel Pending Action (Stage 5, Task 6 & 9)
  // -------------------------------------------------------------------------
  const handleCancelAction = async (messageId: string, actionId?: string) => {
    if (actionId) {
      try {
        await fetch("/api/seller/assistant/action/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId,
            language: selectedLanguage,
          }),
        });
      } catch (err) {
        console.warn("Error cancelling action:", err);
      }
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.actionCard
          ? {
              ...m,
              actionCard: {
                ...m.actionCard,
                cancelled: true,
              },
            }
          : m
      )
    );

    const cancelReplies: Record<string, string> = {
      hi: "कार्रवाई रद्द कर दी गई है। अगर आपको कुछ और चाहिए तो बताइए!",
      mr: "कृती रद्द करण्यात आली आहे. आपल्याला आणखी काही हवे असल्यास सांगा!",
      gu: "કાર્યવાહી રદ કરવામાં આવી છે. જો તમારે બીજું કંઈ જોઈતું હોય તો જણાવો!",
      en: "Action cancelled. Let me know if you need anything else!",
    };
    const langKey = selectedLanguage !== "auto" ? selectedLanguage : "en";
    const cancelText = cancelReplies[langKey] || cancelReplies.en;

    const nextAiId = `assistant-${messageCounterRef.current++}`;
    const aiMsg: AssistantMessage = {
      id: nextAiId,
      sender: "assistant",
      text: cancelText,
      timestamp: "Just now",
      language: langKey,
    };
    setMessages((prev) => [...prev, aiMsg]);
    speakText(cancelText, langKey);
  };

  // Generate friendly acknowledgement and action card preview
  const generateAssistantAcknowledgement = (
    query: string,
    lang: SupportedLanguage
  ): { text: string; actionCard?: AssistantActionCard } => {
    const lower = query.toLowerCase();

    // Check for price update phrase
    if (lower.includes("price") || lower.includes("कीमत") || lower.includes("रुपये") || lower.includes("रुपया")) {
      const responses: Record<SupportedLanguage, string> = {
        en: `I heard your price update command: "${query}". In the next task, I will confirm and update the price in your menu!`,
        hi: `मैंने आपका मूल्य बदलने का निर्देश सुना: "${query}"। अगले चरण में, मैं इसे आपके मेन्यू में अपडेट करूँगा!`,
        mr: `मी तुमचा किंमत बदलण्याचा आदेश ऐकला: "${query}"। पुढील टप्प्यात, मी तुमच्या मेनूमध्ये ही किंमत अपडेट करेन!`,
        gu: `મેં તમારી કિંમત બદલવાની સૂચના સાંભળી: "${query}"। આગલા પગલામાં હું તમારા મેનુમાં આ ફેરફાર કરીશ!`,
        auto: `I heard your price update command: "${query}". Ready for automated kitchen execution!`,
      };
      return {
        text: responses[lang] || responses.en,
        actionCard: {
          title: "Dish Price Update Detected",
          actionType: "UPDATE_DISH_PRICE",
          description: query,
          parameters: { command: query },
        },
      };
    }

    // Check for kitchen availability toggle
    if (lower.includes("kitchen") || lower.includes("रसोई") || lower.includes("band") || lower.includes("kholo")) {
      const responses: Record<SupportedLanguage, string> = {
        en: `Kitchen availability command detected: "${query}". Hands-free toggle will be confirmed in Task 5!`,
        hi: `रसोई उपलब्धता निर्देश प्राप्त हुआ: "${query}"। टास्क 5 में इसे सीधे लागू किया जाएगा!`,
        mr: `किचन स्थिती बदलण्याचा आदेश मिळाला: "${query}"। टास्क ५ मध्ये हा बदल पूर्ण केला जाईल!`,
        gu: `રસોડાની સ્થિતિ બદલવાનો આદેશ મળ્યો: "${query}"। ટાસ્ક 5 માં આ સુવિધા સક્રિય થશે!`,
        auto: `Kitchen availability command detected: "${query}".`,
      };
      return {
        text: responses[lang] || responses.en,
        actionCard: {
          title: "Kitchen Availability Toggle",
          actionType: "TOGGLE_AVAILABILITY",
          description: query,
          parameters: { command: query },
        },
      };
    }

    // Default polite acknowledgement
    const defaultReplies: Record<SupportedLanguage, string> = {
      en: `Received: "${query}". Speech recognition and audio transcription were successful!`,
      hi: `प्राप्त हुआ: "${query}"। आवाज़ पहचान और ट्रांसक्रिप्शन सफलतापूर्वक पूरा हुआ!`,
      mr: `स्वीकारले: "${query}"। आवाज ओळख आणि भाषांतर यशस्वीरित्या पूर्ण झाले!`,
      gu: `પ્રાપ્ત થયું: "${query}"। અવાજ ઓળખ અને ટ્રાંસ્ક્રિપ્શન સફળતાપૂર્વક પૂર્ણ થયું!`,
      auto: `Received: "${query}". Multilingual speech-to-text transcription successful!`,
    };

    return {
      text: defaultReplies[lang] || defaultReplies.en,
    };
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-900/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-modal-title"
    >
      <div className="bg-white rounded-3xl max-w-2xl w-full border border-[#ECE5DC] shadow-2xl flex flex-col h-[90vh] max-h-[820px] overflow-hidden animate-scale-in">
        {/* ===================================================================
            1. HEADER: Title, Language Selector, Speech Toggle & Close
            =================================================================== */}
        <div className="bg-gradient-to-r from-stone-900 via-[#2E2825] to-[#1F1A18] px-5 py-4 text-white flex items-center justify-between border-b border-stone-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#C85A32] flex items-center justify-center text-white shadow-md">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 id="assistant-modal-title" className="font-bold text-base sm:text-lg">
                  SheCook Voice Assistant
                </h2>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C85A32]/40 text-[#F6D4C7] border border-[#C85A32]/50">
                  Multilingual AI
                </span>
              </div>
              <p className="text-xs text-stone-300">
                Hands-free kitchen companion for home chefs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Audio Read-Aloud Toggle */}
            <button
              type="button"
              onClick={() => {
                if (isSpeaking) stopSpeaking();
                setTtsEnabled(!ttsEnabled);
              }}
              className={`p-2 rounded-xl text-stone-300 hover:text-white transition-colors cursor-pointer ${
                ttsEnabled ? "bg-white/10 text-white" : "text-stone-400 opacity-60"
              }`}
              title={ttsEnabled ? "Voice Speech Output: Enabled" : "Voice Speech Output: Muted"}
              aria-label="Toggle voice responses"
            >
              {ttsEnabled ? (
                <Volume2 className={`w-4 h-4 ${isSpeaking ? "text-[#F6D4C7] animate-pulse" : ""}`} />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            {/* Language Selector Dropdown */}
            <div className="relative">
              <label htmlFor="assistant-language-select" className="sr-only">
                Assistant Language
              </label>
              <div className="flex items-center gap-1.5 bg-white/10 hover:bg-white/15 px-2.5 py-1.5 rounded-xl border border-white/15 text-xs text-stone-200">
                <Globe className="w-3.5 h-3.5 text-[#F6D4C7]" />
                <select
                  id="assistant-language-select"
                  value={selectedLanguage}
                  onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
                  className="bg-transparent text-white font-medium text-xs cursor-pointer focus:outline-none pr-1"
                >
                  <option value="auto" className="bg-stone-900 text-white">
                    🌐 Auto Detect
                  </option>
                  <option value="en" className="bg-stone-900 text-white">
                    English
                  </option>
                  <option value="hi" className="bg-stone-900 text-white">
                    हिंदी (Hindi)
                  </option>
                  <option value="mr" className="bg-stone-900 text-white">
                    मराठी (Marathi)
                  </option>
                  <option value="gu" className="bg-stone-900 text-white">
                    ગુજરાતી (Gujarati)
                  </option>
                </select>
              </div>
            </div>

            {/* Close Modal Button */}
            <button
              type="button"
              onClick={handleModalClose}
              className="p-2 rounded-xl text-stone-400 hover:text-white hover:bg-white/10 cursor-pointer ml-1"
              aria-label="Close assistant"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Active Speaking Indicator with Stop Button */}
        {isSpeaking && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-900 animate-fade-in shrink-0">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#C85A32] animate-pulse shrink-0" />
              <span className="font-medium">Assistant is speaking...</span>
            </div>
            <button
              type="button"
              onClick={stopSpeaking}
              className="px-2.5 py-1 rounded-lg bg-amber-200 hover:bg-amber-300 text-amber-900 font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
              aria-label="Stop audio response"
            >
              <Square className="w-3 h-3 fill-current text-[#C85A32]" />
              <span>Stop Speaking</span>
            </button>
          </div>
        )}

        {/* Voice Fallback Notice (e.g. missing native device voice) */}
        {voiceNotice && (
          <div className="bg-stone-100 border-b border-stone-200 px-4 py-2 text-xs text-stone-700 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <span>{voiceNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setVoiceNotice(null)}
              className="text-stone-400 hover:text-stone-700 font-bold ml-2 cursor-pointer"
              aria-label="Dismiss voice notice"
            >
              ×
            </button>
          </div>
        )}

        {/* ===================================================================
            2. CONVERSATION STREAM: Scrollable Messages
            =================================================================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FAF7F2]/60">
          {messages.map((msg) => {
            const isSeller = msg.sender === "seller";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSeller ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-4 py-3 shadow-sm ${
                    isSeller
                      ? "bg-[#C85A32] text-white rounded-br-sm"
                      : "bg-white text-stone-800 border border-[#ECE5DC] rounded-bl-sm"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[10px] mb-1 opacity-75">
                    <span className="font-semibold flex items-center gap-1">
                      {isSeller ? (
                        <>
                          {msg.isVoice ? <Mic className="w-3 h-3" /> : <Keyboard className="w-3 h-3" />}
                          <span>You ({msg.isVoice ? "Voice" : "Typed"})</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3 text-[#C85A32]" />
                          <span>SheCook Assistant</span>
                        </>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>{msg.timestamp}</span>
                      {!isSeller && (
                        <button
                          type="button"
                          onClick={() => speakText(msg.text, msg.language || selectedLanguage)}
                          className="px-1.5 py-0.5 rounded-md text-stone-600 hover:text-[#C85A32] hover:bg-stone-100 transition-colors flex items-center gap-1 text-[10px] cursor-pointer"
                          title="Replay this response aloud"
                          aria-label="Replay response"
                        >
                          <Volume2 className="w-3 h-3 text-[#C85A32]" />
                          <span>Replay</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>

                  {/* Action Confirmation Card (Ready for Task 5 & 6) */}
                  {msg.actionCard && (
                    <div className="mt-3 p-3 bg-stone-50 rounded-xl border border-stone-200 text-stone-800 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#C85A32] flex items-center gap-1.5">
                          <ChefHat className="w-3.5 h-3.5" />
                          {msg.actionCard.title}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-200 text-stone-700">
                          {msg.actionCard.actionType}
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-600 italic">
                        &quot;{msg.actionCard.description}&quot;
                      </p>
                      <div className="pt-1 border-t border-stone-200/80">
                        {msg.actionCard.confirmed ? (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold py-1">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Action Completed: {msg.actionCard.resultMessage || "Executed successfully"}</span>
                          </div>
                        ) : msg.actionCard.cancelled ? (
                          <div className="flex items-center gap-1.5 text-xs text-stone-500 italic py-1">
                            <X className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>Action Cancelled</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Button
                              variant="primary"
                              size="sm"
                              className="text-xs py-1 px-3 h-auto"
                              disabled={executingActionId === msg.actionCard.actionId}
                              onClick={() => {
                                handleConfirmAction(msg.id, msg.actionCard?.actionId);
                              }}
                            >
                              {executingActionId === msg.actionCard.actionId ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                                  Executing...
                                </>
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                  Confirm Action
                                </>
                              )}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-xs py-1 px-3 h-auto"
                              disabled={executingActionId === msg.actionCard.actionId}
                              onClick={() => {
                                handleCancelAction(msg.id, msg.actionCard?.actionId);
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Transcribing Indicator */}
          {isTranscribing && (
            <div className="flex items-center gap-2 text-stone-600 bg-white border border-[#ECE5DC] rounded-2xl p-3 w-fit shadow-sm animate-pulse">
              <Loader2 className="w-4 h-4 animate-spin text-[#C85A32]" />
              <span className="text-xs font-medium">
                Transcribing your speech with Groq Whisper...
              </span>
            </div>
          )}

          {/* Assistant Reasoning / Thinking Indicator */}
          {isThinking && (
            <div className="flex items-center gap-2 text-stone-600 bg-white border border-[#ECE5DC] rounded-2xl p-3 w-fit shadow-sm animate-pulse">
              <Sparkles className="w-4 h-4 animate-spin text-[#C85A32]" />
              <span className="text-xs font-medium">
                SheCook Assistant is thinking...
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* ===================================================================
            3. STATUS & ERROR ALERTS
            =================================================================== */}
        {statusError && (
          <div className="bg-red-50 border-t border-b border-red-200 px-4 py-2.5 text-xs text-red-800 flex items-start justify-between gap-2 shrink-0">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{statusError}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusError(null)}
              className="text-red-500 hover:text-red-700 font-bold"
            >
              ×
            </button>
          </div>
        )}

        {/* ===================================================================
            4. TRANSCRIPTION PREVIEW & EDIT BEFORE SUBMISSION
            =================================================================== */}
        {showPreviewEdit && (
          <div className="bg-amber-50/90 border-t border-[#ECE5DC] p-3 sm:p-4 space-y-2.5 shrink-0 animate-fade-in">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-900 flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-[#C85A32]" />
                <span>Verify or edit your transcribed command:</span>
              </span>
              {detectedLang && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900">
                  Detected: {detectedLang.toUpperCase()}
                </span>
              )}
            </div>

            <textarea
              value={transcriptPreview}
              onChange={(e) => setTranscriptPreview(e.target.value)}
              rows={2}
              className="w-full text-sm p-2.5 rounded-xl border border-amber-300 focus:outline-none focus:ring-2 focus:ring-[#C85A32] bg-white resize-none text-stone-800 font-medium"
              placeholder="You can edit the transcribed text here..."
            />

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowPreviewEdit(false);
                  setTranscriptPreview("");
                }}
              >
                Discard
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleStartRecording}
                className="text-[#C85A32] border-[#C85A32]/40 hover:bg-[#FBEBE5]"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Speak Again
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleSubmitMessage(transcriptPreview, true)}
                className="bg-[#C85A32] hover:bg-[#B04B25] text-white"
              >
                <Send className="w-3.5 h-3.5 mr-1" />
                Send Command
              </Button>
            </div>
          </div>
        )}

        {/* ===================================================================
            5. ACTIVE RECORDING VISUALIZER & CONTROLS
            =================================================================== */}
        {isRecording && (
          <div className="bg-gradient-to-r from-red-50 via-rose-50 to-orange-50 border-t border-rose-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative">
                <span className="absolute -inset-1 rounded-full bg-red-500/30 animate-ping" />
                <div className="relative w-10 h-10 rounded-full bg-red-600 flex items-center justify-center text-white shadow-md">
                  <Mic className="w-5 h-5 animate-pulse" />
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-red-900 text-sm">
                    Listening ({recordingSeconds}s)...
                  </span>
                  {/* Visual Sound Wave Simulator */}
                  <div className="flex items-center gap-0.5 h-4">
                    <span className="w-1 bg-red-600 rounded-full animate-bounce h-3" />
                    <span className="w-1 bg-red-600 rounded-full animate-bounce h-4 [animation-delay:0.15s]" />
                    <span className="w-1 bg-red-600 rounded-full animate-bounce h-2 [animation-delay:0.3s]" />
                    <span className="w-1 bg-red-600 rounded-full animate-bounce h-4 [animation-delay:0.45s]" />
                    <span className="w-1 bg-red-600 rounded-full animate-bounce h-2 [animation-delay:0.2s]" />
                  </div>
                </div>
                <p className="text-xs text-red-700">
                  Speak your command in {SUPPORTED_LANGUAGES[selectedLanguage]?.name || "any supported language"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCancelRecording}
                className="border-red-300 text-red-700 hover:bg-red-100/60"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleStopRecording}
                className="bg-red-600 hover:bg-red-700 text-white font-bold shadow-md"
              >
                <Square className="w-4 h-4 fill-current mr-1.5" />
                Done Speaking
              </Button>
            </div>
          </div>
        )}

        {/* ===================================================================
            6. BOTTOM BAR: Large Microphone Button & Text Fallback
            =================================================================== */}
        {!isRecording && !showPreviewEdit && (
          <div className="p-3.5 sm:p-4 bg-white border-t border-[#ECE5DC] shrink-0 space-y-3">
            <div className="flex items-center gap-3">
              {/* Large Microphone Push-to-Talk Button */}
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isTranscribing}
                className="relative group shrink-0 flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-[#C85A32] to-[#A33C1A] text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer disabled:opacity-50"
                aria-label="Start voice recording"
                title="Tap to speak your command"
              >
                <span className="absolute -inset-1 rounded-2xl bg-[#C85A32]/25 group-hover:bg-[#C85A32]/40 transition-colors" />
                <Mic className="relative w-6 h-6 sm:w-7 sm:h-7 animate-pulse" />
              </button>

              {/* Text Input Fallback (Typing) */}
              <div className="flex-1 flex items-center gap-2 bg-[#FAF7F2] rounded-2xl border border-[#ECE5DC] px-3.5 py-2.5 focus-within:border-[#C85A32] focus-within:ring-2 focus-within:ring-[#C85A32]/20 transition-all">
                <input
                  ref={textInputRef}
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmitMessage(textInput, false);
                    }
                  }}
                  placeholder="Or type in English, हिंदी, मराठी, ગુજરાતી..."
                  className="w-full bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none"
                  disabled={isTranscribing}
                />
                <button
                  type="button"
                  onClick={() => handleSubmitMessage(textInput, false)}
                  disabled={!textInput.trim() || isTranscribing}
                  className="p-2 rounded-xl bg-[#C85A32] text-white hover:bg-[#B04B25] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0 shadow-sm"
                  aria-label="Send typed message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Helper Prompts (Multilingual) */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 pt-0.5">
              <span className="font-semibold text-stone-600">
                {selectedLanguage === "hi"
                  ? "ऐसे पूछें:"
                  : selectedLanguage === "mr"
                  ? "असे विचारा:"
                  : selectedLanguage === "gu"
                  ? "આ રીતે પૂછો:"
                  : "Try saying:"}
              </span>
              {(
                {
                  hi: [
                    '"5 प्लेट बिरयानी ₹180 जोड़ो"',
                    '"रसोई बंद करो"',
                    '"मेरी नयी आर्डर बताओ"',
                    '"नया व्यंजन कैसे जोड़ें?"',
                  ],
                  mr: [
                    '"5 प्लेट बिर्याणी ₹180 जोडा"',
                    '"किचन बंद करा"',
                    '"नवीन ऑर्डर्स कोणत्या आहेत?"',
                    '"नवीन पदार्थ कसा जोडावा?"',
                  ],
                  gu: [
                    '"5 પ્લેટ બિરયાની ₹180 ઉમેરો"',
                    '"રસોડું બંધ કરો"',
                    '"નવા ઓર્ડર કયા છે?"',
                    '"નવી વાનગી કેવી રીતે ઉમેરવી?"',
                  ],
                  en: [
                    '"Add 5 plate Biryani ₹180"',
                    '"Turn kitchen off"',
                    '"What are my pending orders?"',
                    '"How do I add a new dish?"',
                  ],
                  auto: [
                    '"Add 5 plate Biryani ₹180"',
                    '"रसोई बंद करो"',
                    '"What are my pending orders?"',
                    '"ગુજરાતી થાળી ઉમેરો ₹150"',
                  ],
                }[selectedLanguage] || [
                  '"Add 5 plate Biryani ₹180"',
                  '"Kitchen band karo"',
                  '"What are my pending orders?"',
                  '"ગુજરાતી થાળી ઉમેરો 150 માં"',
                ]
              ).map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => handleSubmitMessage(example.replace(/"/g, ""), false)}
                  className="px-2 py-0.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer transition-colors"
                >
                  {example}
                </button>
              ))}
            </div>

            {micPermissionDenied && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1 pt-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Mic blocked. You can continue typing commands with full functionality!
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
