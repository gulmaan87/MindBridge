"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { ElderView } from "@/app/elder/page";
import { AssistantChat, type ChatTurn } from "@/components/elder/AssistantChat";
import { ElderHelpView } from "@/components/elder/ElderHelpView";
import { ElderMemoriesView } from "@/components/elder/ElderMemoriesView";
import { ElderSettingsView } from "@/components/elder/ElderSettingsView";
import { PatientHomeView } from "@/components/elder/PatientHomeView";
import type { TextScale } from "@/components/elder/ReadingComfortBar";
import { Notice } from "@/components/ui/Notice";
import type {
  AssistantMessageResponse,
  ConsentRead,
  ConsentType,
  MemoryRead,
  ProfileType,
  RelationshipRead,
} from "@/types/api";

interface SpeechRecognitionResultEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface ElderAssistantPanelProps {
  userId: string;
  displayName: string;
  userRole: ProfileType;
  initialView: ElderView;
  initialMemories: MemoryRead[];
  initialConsents: ConsentRead[];
  initialRelationships: RelationshipRead[];
}

const PREFS_STORAGE_KEY = "mindbridge-reading-prefs";

export function ElderAssistantPanel({
  userId,
  displayName,
  userRole,
  initialView,
  initialMemories,
  initialConsents,
  initialRelationships,
}: ElderAssistantPanelProps) {
  const router = useRouter();
  const [view, setView] = useState<ElderView>(initialView);
  const [memories, setMemories] = useState<MemoryRead[]>(initialMemories);
  const [consents, setConsents] = useState<ConsentRead[]>(initialConsents);
  const [relationships, setRelationships] =
    useState<RelationshipRead[]>(initialRelationships);

  // Reading & ADHD Focus Comfort Preferences
  const [textScale, setTextScale] = useState<TextScale>("large");
  const [dyslexiaAid, setDyslexiaAid] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [focusMode, setFocusMode] = useState(false);

  // Assistant Chat & Voice State
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);
  const [adaptiveSpeechRate, setAdaptiveSpeechRate] = useState(0.92);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [enablingEssentials, setEnablingEssentials] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerOk, setBannerOk] = useState<string | null>(null);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const activeConsentMap = new Map<string, ConsentRead>();
  for (const c of consents) {
    if (c.granted && !c.revoked_at) {
      activeConsentMap.set(c.consent_type, c);
    }
  }
  const hasStorageConsent = activeConsentMap.has("MEMORY_STORAGE");
  const hasAiConsent = activeConsentMap.has("AI_PROCESSING");
  const hasVoiceConsent = activeConsentMap.has("VOICE_PROCESSING");
  const hasResearchConsent = activeConsentMap.has("RESEARCH_PARTICIPATION");
  const needsSetup = !hasStorageConsent || !hasAiConsent;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          textScale?: TextScale;
          dyslexiaAid?: boolean;
          highContrast?: boolean;
          focusMode?: boolean;
        };
        if (parsed.textScale) setTextScale(parsed.textScale);
        if (typeof parsed.dyslexiaAid === "boolean") {
          setDyslexiaAid(parsed.dyslexiaAid);
        }
        if (typeof parsed.highContrast === "boolean") {
          setHighContrast(parsed.highContrast);
        }
        if (typeof parsed.focusMode === "boolean") {
          setFocusMode(parsed.focusMode);
        }
      }
    } catch {
      // Ignore storage errors
    }

    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ textScale, dyslexiaAid, highContrast, focusMode })
      );
    } catch {
      // Ignore storage errors
    }
  }, [textScale, dyslexiaAid, highContrast, focusMode]);

  async function refreshData() {
    const [mRes, cRes, rRes] = await Promise.all([
      fetch("/api/memories"),
      fetch("/api/consents"),
      fetch("/api/relationships"),
    ]);
    if (mRes.ok) {
      const mData = await mRes.json();
      setMemories(mData.items ?? []);
    }
    if (cRes.ok) setConsents(await cRes.json());
    if (rRes.ok) setRelationships(await rRes.json());
  }

  async function toggleConsent(type: ConsentType) {
    setBannerError(null);
    setBannerOk(null);
    const existing = activeConsentMap.get(type);
    const res = existing
      ? await fetch(`/api/consents/${existing.id}/revoke`, { method: "POST" })
      : await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: type }),
        });

    const json = await res.json();
    if (!res.ok) {
      setBannerError(json?.error?.message ?? "Could not update that setting.");
      return;
    }
    setBannerOk(existing ? "Permission turned off." : "Permission turned on.");
    await refreshData();
  }

  async function enableEssentialConsents() {
    setEnablingEssentials(true);
    setBannerError(null);
    setBannerOk(null);
    try {
      if (!hasStorageConsent) {
        await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: "MEMORY_STORAGE" }),
        });
      }
      if (!hasAiConsent) {
        await fetch("/api/consents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consent_type: "AI_PROCESSING" }),
        });
      }
      setBannerOk("Talk to Me and Memory Saving are now ready.");
      await refreshData();
    } finally {
      setEnablingEssentials(false);
    }
  }

  async function handleCreateMemory(payload: {
    title?: string;
    memory_type: string;
    content: string;
  }): Promise<boolean> {
    setBannerError(null);
    setBannerOk(null);
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setBannerError(json?.error?.message ?? "Could not save your memory.");
      return false;
    }
    setBannerOk(
      "Memory saved. Your caregiver will confirm it before the assistant shares it."
    );
    await refreshData();
    return true;
  }

  async function handleLinkCaregiver(targetId: string): Promise<boolean> {
    setBannerError(null);
    setBannerOk(null);
    if (!activeConsentMap.has("CAREGIVER_ACCESS")) {
      await fetch("/api/consents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent_type: "CAREGIVER_ACCESS" }),
      });
    }
    const createRes = await fetch("/api/relationships", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        related_user_id: targetId,
        relationship_type: "CAREGIVER",
      }),
    });
    const rel = await createRes.json();
    if (!createRes.ok) {
      setBannerError(rel?.error?.message ?? "Could not connect that caregiver.");
      return false;
    }
    await fetch(`/api/relationships/${rel.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "ACTIVE" }),
    });
    await fetch(`/api/relationships/${rel.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        permissions: [
          "VIEW_MEMORIES",
          "CREATE_MEMORY",
          "VERIFY_MEMORY",
          "ARCHIVE_MEMORY",
          "VIEW_PROGRESS",
          "VIEW_SESSIONS",
          "VIEW_AI_ACTIVITY",
          "VIEW_SAFETY_EVENTS",
        ],
      }),
    });
    setBannerOk("Caregiver connected.");
    await refreshData();
    return true;
  }

  function speakText(text: string, turnId: string, rateOverride?: number) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setBannerError("Read-aloud voice is not available in this browser.");
      return;
    }
    if (speakingTurnId === turnId) {
      window.speechSynthesis.cancel();
      setSpeakingTurnId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rateOverride ?? adaptiveSpeechRate;
    utterance.pitch = 1.0;
    utterance.onend = () => setSpeakingTurnId(null);
    utterance.onerror = () => setSpeakingTurnId(null);
    setSpeakingTurnId(turnId);
    window.speechSynthesis.speak(utterance);
  }

  async function handleMessageFeedback(messageId: string, helpful: boolean) {
    setFeedbackMap((prev) => ({ ...prev, [messageId]: helpful }));
    const res = await fetch(
      `/api/assistant/messages/${encodeURIComponent(messageId)}/feedback`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ helpful }),
      }
    );
    if (res.ok) {
      const json = await res.json();
      if (typeof json.preferred_speech_rate === "number") {
        setAdaptiveSpeechRate(json.preferred_speech_rate);
      }
    }
  }

  function handleVoiceToggle() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    if (!hasVoiceConsent) {
      setBannerError(
        "Voice microphone permission is off. Open Settings to turn it on, or write a question below."
      );
      return;
    }
    if (!hasAiConsent) {
      setBannerError(
        "Please turn on Memory Companion permission in Help or Settings first."
      );
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const RecognitionCtor =
      win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setView("talk");
      router.replace("/elder?view=talk");
      setBannerError(
        "Microphone voice input is unavailable in this browser. You can write a question or choose one below."
      );
      return;
    }

    setBannerError(null);
    const recognition = new RecognitionCtor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim();
      setListening(false);
      if (spoken) {
        setView("talk");
        void submitPrompt(spoken);
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      if (event.error !== "aborted") {
        setBannerError(
          "Could not hear clearly. Please try again or write a question."
        );
      }
    };
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  async function submitPrompt(rawMessage: string) {
    const message = rawMessage.trim();
    if (!message || chatBusy) return;
    setBannerError(null);
    setView("talk");
    setChatBusy(true);

    try {
      let activeSid = sessionId;
      if (!activeSid) {
        const sessRes = await fetch("/api/assistant/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_role: userRole }),
        });
        const sessJson = await sessRes.json();
        if (!sessRes.ok) {
          setBannerError(
            sessJson?.error?.message ??
              "Could not start conversation. Please check Help or Settings."
          );
          return;
        }
        activeSid = sessJson.session_id as string;
        setSessionId(activeSid);
      }

      setChatTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "USER", text: message },
      ]);
      setChatInput("");

      const msgRes = await fetch(
        `/api/assistant/sessions/${activeSid}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, max_retrieved_memories: 5 }),
        }
      );
      const msgJson = await msgRes.json();
      if (!msgRes.ok) {
        setBannerError(
          msgJson?.error?.message ??
            "Could not get an answer right now. Please try again."
        );
        return;
      }

      const data = msgJson as AssistantMessageResponse;
      const metaRaw = data.metadata as Record<string, unknown>;
      const nextRate =
        typeof metaRaw.preferred_speech_rate === "number"
          ? metaRaw.preferred_speech_rate
          : adaptiveSpeechRate;
      setAdaptiveSpeechRate(nextRate);
      setChatTurns((prev) => [
        ...prev,
        {
          id: data.message_id,
          role: "ASSISTANT",
          text: data.response,
          meta: data,
        },
      ]);
      if (
        autoSpeak &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        speakText(data.response, data.message_id, nextRate);
      }
    } finally {
      setChatBusy(false);
    }
  }

  const scaleClass =
    textScale === "xlarge"
      ? "text-lg"
      : textScale === "large"
        ? "text-base"
        : "text-sm";

  const verifiedMemories = memories.filter((m) => m.status === "VERIFIED");

  return (
    <div
      className={`space-y-6 ${scaleClass} ${
        dyslexiaAid ? "reading-dyslexia" : ""
      } ${highContrast ? "reading-high-contrast" : ""} ${
        focusMode ? "patient-focus-mode" : ""
      }`}
    >
      {needsSetup && view !== "help" && (
        <Notice tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Tap Turn On to enable Talk to Me and personal memory saving.
            </span>
            <button
              type="button"
              disabled={enablingEssentials}
              onClick={() => void enableEssentialConsents()}
              className="min-h-[42px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              {enablingEssentials ? "Turning on..." : "Turn On"}
            </button>
          </div>
        </Notice>
      )}

      {bannerError && <Notice tone="error">{bannerError}</Notice>}
      {bannerOk && <Notice tone="success">{bannerOk}</Notice>}

      {view === "talk" ? (
        <AssistantChat
          verifiedMemories={verifiedMemories}
          chatTurns={chatTurns}
          chatInput={chatInput}
          onChangeInput={setChatInput}
          chatBusy={chatBusy}
          hasAiConsent={hasAiConsent}
          listening={listening}
          speakingTurnId={speakingTurnId}
          feedbackMap={feedbackMap}
          inputRef={chatInputRef}
          onSubmitPrompt={submitPrompt}
          onVoiceToggle={handleVoiceToggle}
          onSpeakText={(txt, id) => speakText(txt, id)}
          onFeedback={handleMessageFeedback}
        />
      ) : view === "memories" ? (
        <ElderMemoriesView
          memories={memories}
          hasStorageConsent={hasStorageConsent}
          onCreateMemory={handleCreateMemory}
        />
      ) : view === "help" ? (
        <ElderHelpView
          userId={userId}
          relationships={relationships}
          needsSetup={needsSetup}
          enablingEssentials={enablingEssentials}
          onEnableEssentials={enableEssentialConsents}
          onLinkCaregiver={handleLinkCaregiver}
        />
      ) : view === "settings" ? (
        <ElderSettingsView
          displayName={displayName}
          textScale={textScale}
          onChangeTextScale={setTextScale}
          dyslexiaAid={dyslexiaAid}
          onToggleDyslexiaAid={() => setDyslexiaAid((prev) => !prev)}
          highContrast={highContrast}
          onToggleHighContrast={() => setHighContrast((prev) => !prev)}
          focusMode={focusMode}
          onToggleFocusMode={() => setFocusMode((prev) => !prev)}
          autoSpeak={autoSpeak}
          onToggleAutoSpeak={() => {
            const next = !autoSpeak;
            setAutoSpeak(next);
            if (
              !next &&
              typeof window !== "undefined" &&
              "speechSynthesis" in window
            ) {
              window.speechSynthesis.cancel();
              setSpeakingTurnId(null);
            }
          }}
          hasStorageConsent={hasStorageConsent}
          hasAiConsent={hasAiConsent}
          hasVoiceConsent={hasVoiceConsent}
          hasResearchConsent={hasResearchConsent}
          onToggleConsent={toggleConsent}
        />
      ) : (
        <PatientHomeView
          displayName={displayName}
          listening={listening}
          chatBusy={chatBusy}
          chatInput={chatInput}
          onChangeInput={setChatInput}
          onVoiceToggle={handleVoiceToggle}
          onSubmitAndOpenTalk={submitPrompt}
          verifiedMemories={verifiedMemories}
        />
      )}
    </div>
  );
}
