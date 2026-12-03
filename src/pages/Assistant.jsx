import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import ChatInput from "../components/ChatInput";
import ChatMessage from "../components/ChatMessage";
import { useI18n } from "../i18n/index.jsx";
import {
  askAssistant,
  createAssistantAbortController,
  fetchAssistantMessages,
  fetchAssistantState,
} from "../services/assistantService.js";
import "./Assistant.css";

// The Assistant is text-only: no uploads, no project selector, no memory
// chrome. It reads the account's active project from the server and looks like
// a normal conversation.
const NO_ATTACHMENTS = [];

// Literal keys, not a template: the dictionary coverage test is static and
// must be able to see every string the screen can render.
const EXAMPLE_KEYS = [
  "common.assistant.example1",
  "common.assistant.example2",
  "common.assistant.example3",
];

function friendlyError(error, t) {
  if (!error || error.name === "AbortError") return "";
  const status = Number(error.status);
  if (status === 401 || status === 403) return t("common.assistant.errorAuth");
  if (Number.isFinite(status) && status >= 500) {
    return t("common.assistant.errorServer");
  }
  return t("common.assistant.errorGeneric");
}

function normalizeServerMessage(message, fallback) {
  if (!message || typeof message !== "object") return fallback;
  return {
    id: message.id || fallback.id,
    role: message.role === "assistant" ? "assistant" : "user",
    content:
      typeof message.content === "string" ? message.content : fallback.content,
    createdAt: message.createdAt || fallback.createdAt,
  };
}

/**
 * A plain chat over the account's Corez history. The shell renders it only for
 * `/assistant`; it never enters the canvas, publish or export paths.
 */
export default function Assistant() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const requestedProjectId = searchParams.get("project");

  const [stateLoaded, setStateLoaded] = useState(false);
  const [projectId, setProjectId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamingAnswer, setStreamingAnswer] = useState("");
  const abortRef = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);

  // Resolve the active project once. A `?project=` deep link still works even
  // though the screen no longer shows a selector.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const result = await fetchAssistantState({
          signal: controller.signal,
        });
        if (cancelled) return;
        const projects = Array.isArray(result?.projects) ? result.projects : [];
        const fromUrl =
          requestedProjectId &&
          projects.some((project) => project.id === requestedProjectId)
            ? requestedProjectId
            : null;
        setProjectId(fromUrl || result?.activeProjectId || null);
      } catch (err) {
        if (cancelled || err?.name === "AbortError") return;
        setError(friendlyError(err, t));
      } finally {
        if (!cancelled) setStateLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const loadMessages = useCallback(
    async ({ signal } = {}) => {
      if (!stateLoaded) return false;
      setMessagesLoading(true);
      try {
        const result = await fetchAssistantMessages(projectId, { signal });
        setMessages(Array.isArray(result?.messages) ? result.messages : []);
        return true;
      } catch (err) {
        if (err?.name !== "AbortError") setError(friendlyError(err, t));
        return false;
      } finally {
        setMessagesLoading(false);
      }
    },
    [projectId, stateLoaded, t],
  );

  useEffect(() => {
    if (!stateLoaded) return undefined;
    const controller = new AbortController();
    setError("");
    loadMessages({ signal: controller.signal });
    return () => controller.abort();
  }, [stateLoaded, loadMessages]);

  useEffect(() => {
    if (messages.length === 0 && !streamingAnswer && !loading) return;
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages, streamingAnswer, loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort?.();
      abortRef.current = null;
    };
  }, []);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleSend = async (text) => {
    const query = String(text || "").trim();
    if (!query || loading || !stateLoaded) return;
    const tempId = `assistant-pending-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const thread = messages;
    setError("");
    setInput("");
    setStreamingAnswer("");
    setMessages((previous) => [
      ...previous,
      {
        id: tempId,
        role: "user",
        content: query,
        createdAt,
      },
    ]);
    setLoading(true);

    const handle = createAssistantAbortController();
    abortRef.current = handle;
    try {
      const result = await askAssistant({
        query,
        projectId,
        messages: thread,
        signal: handle.signal,
        onDelta: (delta) => setStreamingAnswer((prev) => prev + delta),
      });
      const nextUser = normalizeServerMessage(result.userMessage, {
        id: `${tempId}-user`,
        role: "user",
        content: query,
        createdAt,
      });
      const nextAssistant = normalizeServerMessage(result.assistantMessage, {
        id: `${tempId}-assistant`,
        role: "assistant",
        content: result.answer,
        createdAt: new Date().toISOString(),
      });
      setMessages((previous) => [
        ...previous.filter((message) => message.id !== tempId),
        nextUser,
        nextAssistant,
      ]);
    } catch (err) {
      if (err?.name === "AbortError" || handle.signal.aborted) {
        setMessages((previous) =>
          previous.filter((message) => message.id !== tempId),
        );
        setInput(query);
      } else {
        setMessages((previous) =>
          previous.filter((message) => message.id !== tempId),
        );
        setError(friendlyError(err, t));
        await loadMessages();
      }
    } finally {
      if (abortRef.current === handle) abortRef.current = null;
      setStreamingAnswer("");
      setLoading(false);
    }
  };

  const useExample = (example) => {
    setInput(example);
    inputRef.current?.focus?.();
  };

  const showEmptyState =
    stateLoaded && !messagesLoading && !loading && messages.length === 0;

  return (
    <section className="assistant-page" aria-label={t("common.assistant.title")}>
      {error && (
        <div className="assistant-error" role="alert">
          {error}
        </div>
      )}

      <div className="assistant-thread">
        {!stateLoaded ? (
          <p className="assistant-state" role="status">
            <Loader2
              className="spin-icon"
              size={15}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            {t("common.assistant.stateLoading")}
          </p>
        ) : messagesLoading ? (
          <p className="assistant-state" role="status">
            <Loader2
              className="spin-icon"
              size={15}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            {t("common.assistant.messagesLoading")}
          </p>
        ) : showEmptyState ? (
          <div className="assistant-empty">
            <h2>{t("common.assistant.emptyTitle")}</h2>
            <ul
              className="assistant-examples"
              aria-label={t("common.assistant.examplesLabel")}
            >
              {EXAMPLE_KEYS.map((key) => (
                <li key={key}>
                  <button
                    type="button"
                    className="assistant-example"
                    onClick={() => useExample(t(key))}
                  >
                    {t(key)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="assistant-messages" role="log">
            {messages.map((message, index) => (
              <div
                className="assistant-message"
                key={message.id || `${message.role}-${index}`}
              >
                <ChatMessage
                  message={{
                    role: message.role,
                    content: message.content,
                  }}
                  readOnly
                />
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div
            className="assistant-streaming"
            aria-live="polite"
            aria-label={t("common.assistant.thinking")}
          >
            <ChatMessage
              message={{
                role: "assistant",
                content: streamingAnswer || t("common.assistant.thinking"),
              }}
              readOnly
            />
          </div>
        )}
        <div ref={endRef} />
      </div>

      {stateLoaded && (
        <div className="assistant-composer">
          <ChatInput
            input={input}
            setInput={setInput}
            onSendMessage={handleSend}
            onStopMessage={handleStop}
            isStreaming={loading}
            textareaRef={inputRef}
            attachments={NO_ATTACHMENTS}
            setAttachments={() => {}}
            attachmentsEnabled={false}
            commandSuggestions={false}
            variant={messages.length === 0 ? "hero" : "composer"}
            placeholder={t("common.assistant.composerPlaceholder")}
          />
        </div>
      )}
    </section>
  );
}
