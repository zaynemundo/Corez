import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import ChatInput from "../components/ChatInput";
import ChatMessage from "../components/ChatMessage";
import CorezPet from "../components/CorezPet.jsx";
import { useI18n } from "../i18n/index.jsx";
import {
  getAssistantAvatars,
  onAssistantAvatarsChange,
} from "../utils/assistantPreferences.js";
import {
  askAssistant,
  createAssistantAbortController,
  fetchAssistantMessages,
  fetchAssistantState,
  postAssistantMessage,
} from "../services/assistantService.js";
import { createSchedule, notifyRemindersChanged } from "../services/scheduleService.js";
import {
  formatReminderDue,
  isReminderRequest,
  parseReminder,
} from "../services/reminderParser.js";
import "./Assistant.css";

// The Assistant is text-only plus attachments: it reads the account's active
// project from the server and looks like a normal conversation.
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
    attachments: Array.isArray(message.attachments)
      ? message.attachments
      : fallback.attachments || [],
    createdAt: message.createdAt || fallback.createdAt,
  };
}

/**
 * A plain chat over the account's Corez history. The shell renders it only for
 * `/assistant`; it never enters the canvas, publish or export paths.
 */
export default function Assistant({ user = null }) {
  const { t, language } = useI18n();
  const [searchParams] = useSearchParams();
  const requestedProjectId = searchParams.get("project");
  const [showAvatars, setShowAvatars] = useState(() => getAssistantAvatars());
  const userInitial = String(user?.email || "You").trim().charAt(0).toUpperCase() || "Y";

  const [stateLoaded, setStateLoaded] = useState(false);
  const [projectId, setProjectId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState([]);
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

  useEffect(() => onAssistantAvatarsChange(setShowAvatars), []);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  // A "/remind ..." (or "remind me ...") message schedules a real reminder
  // instead of calling the model. The answer is deterministic, so the time and
  // title can never be hallucinated; both turns are still saved to the thread.
  const handleReminder = async (typed) => {
    const parsed = parseReminder(typed);
    const tempId = `assistant-reminder-${Date.now()}`;
    const createdAt = new Date().toISOString();
    setError("");
    setInput("");
    setStreamingAnswer("");
    setMessages((previous) => [
      ...previous,
      { id: tempId, role: "user", content: typed, attachments: [], createdAt },
    ]);

    let answer;
    if (!parsed.ok) {
      answer =
        parsed.reason === "past"
          ? t("common.reminder.past")
          : t("common.reminder.missingTime");
    } else {
      setLoading(true);
      try {
        await createSchedule({
          title: parsed.title,
          dueAt: new Date(parsed.dueAt).toISOString(),
          projectId,
          source: "assistant",
        });
        answer = t("common.reminder.set", {
          title: parsed.title,
          time: formatReminderDue(parsed.dueAt, language),
        });
        notifyRemindersChanged();
      } catch (err) {
        setMessages((previous) =>
          previous.filter((message) => message.id !== tempId),
        );
        setError(friendlyError(err, t));
        setLoading(false);
        return;
      } finally {
        setLoading(false);
      }
    }

    try {
      const userResult = await postAssistantMessage({
        projectId,
        role: "user",
        content: typed,
      });
      const assistantResult = await postAssistantMessage({
        projectId,
        role: "assistant",
        content: answer,
      });
      setMessages((previous) => [
        ...previous.filter((message) => message.id !== tempId),
        normalizeServerMessage(userResult?.message, {
          id: `${tempId}-user`,
          role: "user",
          content: typed,
          attachments: [],
          createdAt,
        }),
        normalizeServerMessage(assistantResult?.message, {
          id: `${tempId}-assistant`,
          role: "assistant",
          content: answer,
          createdAt: new Date().toISOString(),
        }),
      ]);
    } catch {
      // The reminder itself may already exist; keep the local turns visible and
      // say plainly that the thread copy was not saved.
      setMessages((previous) => [
        ...previous.filter((message) => message.id !== tempId),
        {
          id: `${tempId}-user`,
          role: "user",
          content: typed,
          attachments: [],
          createdAt,
        },
        {
          id: `${tempId}-assistant`,
          role: "assistant",
          content: answer,
          createdAt: new Date().toISOString(),
        },
      ]);
      setError(t("common.reminder.saveFailed"));
    }
  };

  const handleSend = async (text, filesArg = []) => {
    const typed = String(text || "").trim();
    const files = Array.isArray(filesArg) ? filesArg : [];
    if ((!typed && files.length === 0) || loading || !stateLoaded) return;
    if (files.length === 0 && isReminderRequest(typed)) {
      await handleReminder(typed);
      return;
    }
    const query = typed || "Describe the attached image(s).";
    const displayFiles = files.map(
      ({ id, name, type, size, thumb, assetUrl, assetKey, content }) => ({
        ...(id ? { id } : {}),
        name,
        type,
        size,
        ...(thumb ? { thumb } : {}),
        ...(assetUrl ? { assetUrl } : {}),
        ...(assetKey ? { assetKey } : {}),
        ...(content ? { content } : {}),
      }),
    );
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
        attachments: displayFiles,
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
        attachments: files,
        signal: handle.signal,
        onDelta: (delta) => setStreamingAnswer((prev) => prev + delta),
      });
      const nextUser = normalizeServerMessage(result.userMessage, {
        id: `${tempId}-user`,
        role: "user",
        content: query,
        attachments: displayFiles,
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
        setInput(typed);
        setAttachments(files);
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
    <section className="assistant-page" aria-labelledby="zayne-title">
      <header className="assistant-header">
        <div className="assistant-heading">
          <h1 id="zayne-title">{t("common.assistant.title")}</h1>
          <p>{t("common.assistant.subtitle")}</p>
        </div>
      </header>

      {error && (
        <div className="assistant-error" role="alert">
          <span>{error}</span>
          {stateLoaded && (
            <button
              type="button"
              className="assistant-error-retry"
              onClick={() => loadMessages()}
            >
              {t("common.action.retry")}
            </button>
          )}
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
                className={`assistant-message${showAvatars ? " has-avatar" : ""} ${message.role}`}
                key={message.id || `${message.role}-${index}`}
              >
                {showAvatars && (
                  <span
                    className={`assistant-avatar ${message.role}`}
                    aria-hidden="true"
                  >
                    {message.role === "assistant" ? (
                      <CorezPet still />
                    ) : (
                      userInitial
                    )}
                  </span>
                )}
                <div className="assistant-message-content">
                  <ChatMessage
                    message={{
                      role: message.role,
                      content: message.content,
                      attachments: message.attachments || [],
                    }}
                    readOnly
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div
            className={`assistant-streaming${showAvatars ? " has-avatar" : ""}`}
            aria-live="polite"
            aria-label={t("common.assistant.thinking")}
          >
            {showAvatars && (
              <span className="assistant-avatar assistant" aria-hidden="true">
                <CorezPet still mood="working" />
              </span>
            )}
            <div className="assistant-message-content">
              <ChatMessage
                message={{
                  role: "assistant",
                  content: streamingAnswer || t("common.assistant.thinking"),
                }}
                readOnly
              />
            </div>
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
            attachments={attachments}
            setAttachments={setAttachments}
            commandSuggestions={false}
            variant={messages.length === 0 ? "hero" : "composer"}
            placeholder={t("common.assistant.composerPlaceholder")}
            streamingPlaceholder={t("common.assistant.composerStreaming")}
            ariaLabel={t("common.assistant.composerAria")}
          />
        </div>
      )}
    </section>
  );
}
