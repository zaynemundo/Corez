import { useEffect, useMemo, useRef } from "react";
import { useChatTurnExecution } from "../hooks/useChatTurnExecution.js";
import { updateActivity } from "../services/activityService.js";

const noop = () => {};

/**
 * Runs one creation turn in a detached hook instance. The foreground chat keeps
 * its own streaming state, so this build can continue while the user reads or
 * talks in another conversation. The resulting messages are appended through
 * the shared `setSessions`, and the sidebar dot is owned by the caller.
 */
export default function BackgroundTurnRunner({
  job,
  sessions,
  setSessions,
  toAssistantMessage,
  onDone,
  registerStop,
}) {
  const activeSessionIdRef = useRef(job.sessionId);
  const streamingThinkingRef = useRef("");
  const thinkingStartedAtRef = useRef(0);
  const chatInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const focusTimeoutRef = useRef(null);
  const userDismissedCanvasRef = useRef(false);
  const expandedCompactIds = useMemo(() => new Set(), []);
  const startedRef = useRef(false);
  const stoppedRef = useRef(false);
  const latestDetailRef = useRef("");
  const lastActivityWriteRef = useRef(0);

  const reportProgress = (event) => {
    if (!job.activityId) return;
    if (event?.type === "phase" && event.phase) {
      latestDetailRef.current = String(event.phase).slice(0, 200);
    } else if (event?.type === "delta" && event.text) {
      const text = `${latestDetailRef.current} ${event.text}`.replace(/\s+/g, " ").trim();
      latestDetailRef.current = text.slice(-300);
    } else {
      return;
    }
    const now = Date.now();
    if (now - lastActivityWriteRef.current < 2_000) return;
    lastActivityWriteRef.current = now;
    updateActivity(job.activityId, {
      status: "running",
      detail: latestDetailRef.current,
    }).catch(() => {});
  };

  const { handleSendMessage, handleStopMessage } = useChatTurnExecution({
    activeSessionId: job.sessionId,
    activeSession: job.session,
    activeSessionIdRef,
    sessions,
    setSessions,
    expandedCompactIds,
    isThinking: false,
    setIsThinking: noop,
    setSwarmVisible: noop,
    setBuildPhase: noop,
    setStreamingSessionId: noop,
    setStreamingContent: noop,
    setStreamingThinking: noop,
    streamingThinkingRef,
    thinkingStartedAtRef,
    setIsThinkingOpen: noop,
    setAttachments: noop,
    setChatInput: noop,
    activeCanvasCode: "",
    setActiveCanvasCode: noop,
    setCanvasOpen: noop,
    setCanvasFullScreen: noop,
    revisionContextCode: "",
    setRevisionContextCode: noop,
    revisionContextSessionId: null,
    setRevisionContextSessionId: noop,
    siteEditDraft: null,
    setSiteEditDraft: noop,
    sendingSiteDraft: false,
    navigate: noop,
    chatInputRef,
    abortControllerRef,
    focusTimeoutRef,
    userDismissedCanvasRef,
    toAssistantMessage,
    locationContext: "",
    persistPendingRequest: false,
    onProgress: reportProgress,
  });

  useEffect(() => {
    if (startedRef.current) return undefined;
    startedRef.current = true;
    const requestStop = () => {
      stoppedRef.current = true;
      handleStopMessage();
    };
    registerStop(job.id, requestStop);
    if (job.activityId) {
      updateActivity(job.activityId, {
        status: "running",
        detail: "Working…",
      }).catch(() => {});
    }
    // StrictMode runs mount → cleanup → mount in development. The first run
    // already started the turn; the second is skipped by startedRef, and the
    // completion callback must still fire so the job (and its dot) clears.
    handleSendMessage(job.prompt, job.attachments)
      .then((response) => {
        if (!job.activityId) return;
        if (stoppedRef.current) {
          updateActivity(job.activityId, {
            status: "canceled",
            error: "Stopped by the user",
          }).catch(() => {});
          return;
        }
        const summary =
          typeof response === "string" ? response.trim().slice(0, 1_000) : "";
        if (!summary) {
          updateActivity(job.activityId, {
            status: "failed",
            error: "The build produced no response.",
          }).catch(() => {});
          return;
        }
        updateActivity(job.activityId, {
          status: "completed",
          detail: null,
          resultSummary: summary,
        }).catch(() => {});
      })
      .finally(() => {
        onDone(job.id);
      });
    return undefined;
    // The job is a one-shot mount; it must not restart when parent state
    // (sessions, callbacks) changes during its own build.
  }, []);

  return null;
}
