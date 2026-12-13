import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { PanelLeft, Loader2 } from "lucide-react";
import {
  BrowserRouter,
  Routes,
  Route,
  useNavigate,
  useLocation,
  Navigate,
} from "react-router-dom";
import Sidebar from "./components/Sidebar";
import ChatMessage from "./components/ChatMessage";
import ThinkingPanel from "./components/ThinkingPanel.jsx";
import ChatInput from "./components/ChatInput";
import NewChatStarters from "./components/NewChatStarters";
import CanvasPreview from "./components/CanvasPreview";
import SettingsModal from "./components/SettingsModal";
import ChatShareModal from "./components/ChatShareModal";
import DropZoneOverlay from "./components/DropZoneOverlay";
import Login from "./pages/Login";
import Admin from "./pages/Admin";
import Sites from "./pages/Sites";
import Assistant from "./pages/Assistant";
import Activity from "./pages/Activity";
import { NotificationsProvider } from "./components/NotificationsBell.jsx";
import { PaymentSuccess } from "./pages/PaymentStatus";
import Pricing from "./pages/Pricing";
import Legal from "./pages/Legal";
import SharedChat from "./pages/SharedChat";
import Film from "./pages/Film";
import CookieConsent from "./components/CookieConsent";
import { startAnalytics, trackPageView } from "./services/analytics";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import {
  dropChatPrefetches,
  prefetchChat,
  prefetchChatList,
} from "./services/chatPrefetch";
import { buildPhaseLabel } from "./utils/buildPhaseLabel";
import { applyRouteMeta } from "./utils/seo";
import { buildSiteRevisionContext } from "./utils/siteRevisionContext.js";
import { shouldAnchorToLatest, shouldFollowNewMessage } from "./utils/chatScrollAnchor.js";
import CompactedBanner from "./components/CompactedBanner";
import { useI18n } from "./i18n/index.jsx";
import {
  isStreamVisibleForSession,
  isStreamActiveElsewhere,
} from "./utils/streamSession";
import { useSessionOrganization } from "./hooks/useSessionOrganization.js";
import { useGlobalFileDrop } from "./hooks/useGlobalFileDrop.js";
import { usePendingTurnRecovery } from "./hooks/usePendingTurnRecovery.js";
import {
  isCreationPrompt,
  useChatTurnExecution,
} from "./hooks/useChatTurnExecution.js";
import { useConversationTurnExecution } from "./hooks/useConversationTurnExecution.js";
import BackgroundTurnRunner from "./components/BackgroundTurnRunner.jsx";
import { createChat, getChatFull } from "./services/chatService.js";
import { createActivity, updateActivity } from "./services/activityService.js";
import ConversationSetupModal from "./components/ConversationSetupModal.jsx";
import LocationPermission from "./components/LocationPermission.jsx";

const DEFAULT_CONVERSATION_PERSONAS = [
  {
    id: "p1",
    name: "John",
    handle: "john",
    instructions:
      "Nerdy, endlessly curious and funny. Shares geeky details and asks natural questions.",
  },
  {
    id: "p2",
    name: "Scarlett",
    handle: "scarlett",
    instructions:
      "The smart one in the group: nonchalant, cool and serious. Short, direct replies.",
  },
];

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function toAssistantMessage(response, thinking = "", thinkingSeconds = 0) {
  // The reasoning is attached to the message so the collapsed "Thought for Ns"
  // disclosure survives after the turn completes, exactly like the streaming
  // panel that produced it. It is display-only: never part of `content`.
  const withThinking = (message) => {
    const text = typeof thinking === "string" ? thinking.trim() : "";
    if (!text) return message;
    const seconds = Number(thinkingSeconds);
    return Number.isFinite(seconds) && seconds > 0
      ? { ...message, thinking: text, thinkingSeconds: Math.round(seconds) }
      : { ...message, thinking: text };
  };
  if (typeof response === "string") {
    return withThinking({ role: "assistant", content: response });
  }
  if (isObject(response)) {
    return withThinking({
      role: "assistant",
      content: typeof response.content === "string" ? response.content : "",
    });
  }
  return { role: "assistant", content: "" };
}

function isDuplicateAssistantMessage(message, candidate) {
  return (
    message?.role === "assistant" && message?.content === candidate.content
  );
}

// Extract chatId from URL path /chat/:id
function useChatIdFromUrl() {
  const location = useLocation();
  return useMemo(() => {
    const m = location.pathname.match(/^\/chat\/([A-Za-z0-9_-]+)\/?$/);
    return m ? m[1] : null;
  }, [location.pathname]);
}

function MainApp() {
  const navigate = useNavigate();
  const location = useLocation();
  // The shell hosts three screens: the conversation, the Sites list and the
  // Assistant. The URL is the source of truth so a refresh or a shared link
  // lands on the right one.
  const isSitesView = location.pathname === "/sites";
  const isAssistantView = location.pathname === "/assistant";
  const isActivityView = location.pathname === "/activity";
  const chatIdFromUrl = useChatIdFromUrl();
  const { user } = useAuth();
  const { t } = useI18n();
  // Appearance lives in ThemeProvider; the shell only mirrors the effective
  // tone to the parts of the interface that still take it as a prop (Sidebar).
  const { mode: themeMode, setMode: setThemeMode } = useTheme();

  const [activeView, setActiveView] = useState("chat");
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return true;
    return !window.matchMedia("(max-width: 767px)").matches;
  });
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [canvasFullScreen, setCanvasFullScreen] = useState(false);
  const [activeCanvasCode, setActiveCanvasCode] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shareChatId, setShareChatId] = useState(null);
  const [isThinking, setIsThinking] = useState(false);
  const [streamingContent, setStreamingContent] = useState(null);
  const [streamingThinking, setStreamingThinking] = useState("");
  const streamingThinkingRef = useRef("");
  const thinkingStartedAtRef = useRef(0);
  const liveThinkingStartedAtRef = useRef(0);
  const [thinkingElapsedMs, setThinkingElapsedMs] = useState(0);
  const [isThinkingOpen, setIsThinkingOpen] = useState(true);
  const [streamingSessionId, setStreamingSessionId] = useState(null);
  const [streamingSpeaker, setStreamingSpeaker] = useState(null);
  // Creation builds run in detached runner components so this shell stays
  // interactive. Each job owns its own hook instance and abort handle; the
  // sidebar shows a small working dot for its chat.
  const [backgroundJobs, setBackgroundJobs] = useState([]);
  const backgroundStopsRef = useRef(new Map());
  const registerBackgroundStop = useCallback((jobId, stop) => {
    backgroundStopsRef.current.set(jobId, stop);
  }, []);
  const finishBackgroundJob = useCallback((jobId) => {
    backgroundStopsRef.current.delete(jobId);
    setBackgroundJobs((prev) => prev.filter((job) => job.id !== jobId));
  }, []);
  const [conversationDraft, setConversationDraft] = useState(null);
  const [conversationSetupOpen, setConversationSetupOpen] = useState(false);
  const [locationContext, setLocationContext] = useState("");
  const [swarmVisible, setSwarmVisible] = useState(false);
  const [buildPhase, setBuildPhase] = useState(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return false;
    return window.matchMedia("(max-width: 767px)").matches;
  });
  const [attachments, setAttachments] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [revisionContextCode, setRevisionContextCode] = useState("");
  const [revisionContextSessionId, setRevisionContextSessionId] =
    useState(null);
  const [siteEditDraft, setSiteEditDraft] = useState(null);

  const messagesEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const abortControllerRef = useRef(null);
  const focusTimeoutRef = useRef(null);
  const userDismissedCanvasRef = useRef(false);

  const activeSessionId = chatIdFromUrl;
  const activeSessionIdRef = useRef(activeSessionId);
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const activeBackgroundJob = useMemo(
    () =>
      backgroundJobs.find((job) => job.sessionId === activeSessionId) || null,
    [backgroundJobs, activeSessionId],
  );
  const workingSessionIds = useMemo(() => {
    const ids = new Set(backgroundJobs.map((job) => job.sessionId));
    if (isThinking && streamingSessionId) ids.add(streamingSessionId);
    return ids;
  }, [backgroundJobs, isThinking, streamingSessionId]);

  const {
    sessions,
    setSessions,
    sessionsLoaded,
    projects,
    manualLists,
    chatLoading,
    expandedCompactIds,
    handleExpandCompact,
    handleCollapseCompact,
    handleDeleteSession,
    handleClearAllHistory,
    handleCreateProject,
    handleRenameProject,
    handleDeleteProject,
    handleMoveSessionToProject,
    handleTogglePinSession,
    handleReorderSession,
    handleNewChatInProject,
  } = useSessionOrganization({
    user,
    activeSessionId,
    navigate,
    setActiveView,
    setCanvasOpen,
    setCanvasFullScreen,
    setActiveCanvasCode,
    setRevisionContextCode,
    setSettingsOpen,
  });

  const {
    isDraggingOver,
    handleOverlayDrop,
    handleOverlayDragLeave,
    handleOverlayDragOver,
  } = useGlobalFileDrop({ chatInputRef, setAttachments });

  usePendingTurnRecovery({
    chatIdFromUrl,
    navigate,
    activeSessionIdRef,
    abortControllerRef,
    streamingThinkingRef,
    thinkingStartedAtRef,
    setIsThinking,
    setSwarmVisible,
    setBuildPhase,
    setStreamingSessionId,
    setStreamingThinking,
    setIsThinkingOpen,
    setStreamingContent,
    setActiveCanvasCode,
    setCanvasOpen,
    setSessions,
    toAssistantMessage,
    isDuplicateAssistantMessage,
  });

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId],
  );
  const isConversationChat = activeSession?.chatMode === "conversation";
  const isConversationDraft =
    Boolean(conversationDraft) &&
    (!activeSession || activeSession.messages.length === 0);
  const conversationMode = isConversationChat || isConversationDraft;
  const conversationPersonas = isConversationChat
    ? activeSession?.personas || []
    : conversationDraft || DEFAULT_CONVERSATION_PERSONAS;
  const conversationTyping =
    conversationMode && isThinking && !String(streamingContent || "").trim();

  const liveThinkingChars =
    String(streamingThinking || "").length +
    String(streamingContent || "").length;
  const liveThinkingTokens = liveThinkingChars / 4;
  const liveThinkingRate =
    thinkingElapsedMs > 0
      ? liveThinkingTokens / (thinkingElapsedMs / 1000)
      : 0;

  useEffect(() => {
    if (!isThinking) {
      liveThinkingStartedAtRef.current = 0;
      setThinkingElapsedMs(0);
      return undefined;
    }
    liveThinkingStartedAtRef.current = Date.now();
    setThinkingElapsedMs(0);
    const timer = setInterval(() => {
      if (!liveThinkingStartedAtRef.current) return;
      setThinkingElapsedMs(Date.now() - liveThinkingStartedAtRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [isThinking]);

  useEffect(() => {
    setActiveView(
      isActivityView
        ? "activity"
        : isAssistantView
          ? "assistant"
          : isSitesView
            ? "sites"
            : "chat",
    );
  }, [isActivityView, isAssistantView, isSitesView]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return;
    const mobileQuery = window.matchMedia("(max-width: 767px)");
    const syncSidebarWithViewport = (event) => {
      setIsMobileViewport(event.matches);
      if (event.matches) {
        setSidebarOpen(false);
      }
    };
    setIsMobileViewport(mobileQuery.matches);
    mobileQuery.addEventListener?.("change", syncSidebarWithViewport);
    return () =>
      mobileQuery.removeEventListener?.("change", syncSidebarWithViewport);
  }, []);

  useEffect(() => {
    const closeSidebarWithEscape = (event) => {
      if (event.key === "Escape" && isMobileViewport && sidebarOpen) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("keydown", closeSidebarWithEscape);
    return () => window.removeEventListener("keydown", closeSidebarWithEscape);
  }, [isMobileViewport, sidebarOpen]);

  // The chat theme card (and any other surface that cannot reach the data
  // flow) asks the shell to open Settings with this event.
  useEffect(() => {
    const openSettings = () => setSettingsOpen(true);
    window.addEventListener("corez:open-settings", openSettings);
    return () => window.removeEventListener("corez:open-settings", openSettings);
  }, []);

  // Scroll anchoring for the thread. Two rules:
  //   1. a thread lands instantly on its latest message the first time it has
  //      content. On a cold load of /chat/:id the messages arrive after the
  //      shell paints, so this waits for real content instead of assuming the
  //      scroller is already filled;
  //   2. later messages are only followed when the reader is already near the
  //      bottom, so scrolling back through history is never yanked away.
  const scrollAnchorRef = useRef(null);
  useEffect(() => {
    if (activeView !== "chat") return undefined;
    const sessionId = activeSessionId || null;
    if (!sessionId) return undefined;

    const anchorIfReady = () => {
      const el = document.querySelector(".messages-scroll");
      if (!el) return false;
      const ready = shouldAnchorToLatest({
        anchoredSessionId: scrollAnchorRef.current,
        sessionId,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
      });
      if (!ready) return false;
      el.scrollTop = el.scrollHeight;
      scrollAnchorRef.current = sessionId;
      return true;
    };

    if (anchorIfReady()) return undefined;
    // Content has not painted yet. Watch the pane until it does, then stop.
    const target = document.querySelector(".chat-pane") || document.body;
    const observer = new MutationObserver(() => {
      if (anchorIfReady()) observer.disconnect();
    });
    observer.observe(target, { childList: true, subtree: true });
    const timer = setTimeout(() => observer.disconnect(), 5000);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [activeSessionId, activeView]);

  useEffect(() => {
    if (activeView !== "chat") return;
    const el = document.querySelector(".messages-scroll");
    if (!el) return;
    if (
      shouldFollowNewMessage({
        scrollHeight: el.scrollHeight,
        scrollTop: el.scrollTop,
        clientHeight: el.clientHeight,
      })
    ) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeSession?.messages, isThinking, activeView]);

  const handleSelectSession = (id) => {
    navigate(`/chat/${id}`);
    setActiveView("chat");
    setConversationDraft(null);
    setCanvasOpen(false);
    setCanvasFullScreen(false);
    setActiveCanvasCode(null);
    setRevisionContextCode("");
    setRevisionContextSessionId(null);
    if (siteEditDraft) {
      setSiteEditDraft(null);
      setChatInput("");
    }
  };

  const handleNewChat = () => {
    navigate("/");
    setActiveView("chat");
    setConversationDraft(null);
    setCanvasOpen(false);
    setCanvasFullScreen(false);
    setRevisionContextCode("");
    setRevisionContextSessionId(null);
    setSiteEditDraft(null);
    setChatInput("");
    setActiveCanvasCode(null);
  };

  const handleNewConversation = () => {
    handleNewChat();
    setConversationDraft(
      DEFAULT_CONVERSATION_PERSONAS.map((persona) => ({ ...persona })),
    );
  };

  const handleEditSite = async (page) => {
    const siteContext = buildSiteRevisionContext(page);
    if (!siteContext) throw new Error(t("common.sites.editChatError"));

    const siteTitle =
      (typeof page.title === "string" && page.title.trim()) || page.slug;
    const title = t("common.sites.editChatTitle", { title: siteTitle });
    const editPrompt = t("common.sites.editChatPrompt");

    setSiteEditDraft({
      title,
      siteTitle,
      slug: page.slug,
      html: page.html,
    });
    setRevisionContextCode(siteContext);
    setRevisionContextSessionId(null);
    setActiveView("chat");
    setAttachments([]);
    setChatInput(editPrompt);
    setActiveCanvasCode(page.html);
    setCanvasOpen(true);
    setCanvasFullScreen(false);
    userDismissedCanvasRef.current = false;
    navigate("/");

    if (focusTimeoutRef.current) clearTimeout(focusTimeoutRef.current);
    focusTimeoutRef.current = setTimeout(() => {
      if (!chatInputRef.current) return;
      chatInputRef.current.focus();
      chatInputRef.current.setSelectionRange(editPrompt.length, editPrompt.length);
    }, 80);

    return true;
  };

  const sendingSiteDraft = Boolean(siteEditDraft) && !activeSessionId;
  const {
    handleCloseCanvas,
    handleRunInCanvas,
    handleStopMessage,
    handleSendMessage,
    handleReviseCode,
    handleStarterSelect,
  } = useChatTurnExecution({
    activeSessionId,
    activeSession,
    activeSessionIdRef,
    sessions,
    setSessions,
    expandedCompactIds,
    isThinking,
    setIsThinking,
    setSwarmVisible,
    setBuildPhase,
    setStreamingSessionId,
    setStreamingContent,
    setStreamingThinking,
    streamingThinkingRef,
    thinkingStartedAtRef,
    setIsThinkingOpen,
    setAttachments,
    setChatInput,
    activeCanvasCode,
    setActiveCanvasCode,
    setCanvasOpen,
    setCanvasFullScreen,
    revisionContextCode,
    setRevisionContextCode,
    revisionContextSessionId,
    setRevisionContextSessionId,
    siteEditDraft,
    setSiteEditDraft,
    sendingSiteDraft,
    navigate,
    chatInputRef,
    abortControllerRef,
    focusTimeoutRef,
    userDismissedCanvasRef,
    toAssistantMessage,
    locationContext,
  });

  const {
    handleSendMessage: handleConversationSendMessage,
    handleStopMessage: handleConversationStopMessage,
  } = useConversationTurnExecution({
    activeSessionId,
    activeSession,
    setSessions,
    isThinking,
    setIsThinking,
    setSwarmVisible,
    setBuildPhase,
    setStreamingSessionId,
    setStreamingContent,
    setStreamingThinking,
    streamingThinkingRef,
    setStreamingSpeaker,
    thinkingStartedAtRef,
    setIsThinkingOpen,
    setAttachments,
    setChatInput,
    navigate,
    abortControllerRef,
    newConversationPersonas: conversationPersonas,
    locationContext,
  });
  const activeSendMessage = conversationMode
    ? handleConversationSendMessage
    : handleSendMessage;
  const activeStopMessage = conversationMode
    ? handleConversationStopMessage
    : handleStopMessage;

  const spawnBackgroundCreation = useCallback(
    async (text, attachments = []) => {
      const files = Array.isArray(attachments) ? attachments : [];
      let sessionId = activeSessionId;
      let session = activeSession;
      if (!sessionId) {
        const provisionalTitle =
          String(text || "").trim().slice(0, 70) ||
          files[0]?.name ||
          "New Conversation";
        try {
          const created = await createChat({ title: provisionalTitle });
          session = { ...created, messages: [], _loaded: true };
          sessionId = created.id;
          setSessions((prev) => [
            session,
            ...prev.filter((item) => item.id !== created.id),
          ]);
          navigate(`/chat/${sessionId}`);
        } catch {
          return false;
        }
      }
      if (!sessionId || !session) return false;
      const title =
        String(text || "").trim().slice(0, 120) ||
        files[0]?.name ||
        "Project build";
      let activityId = null;
      try {
        const createdActivity = await createActivity({
          chatId: sessionId,
          projectId: session.projectId || null,
          kind: "build",
          title,
          status: "requested",
          metadata: {
            prompt: String(text || "").slice(0, 800),
            attachments: files.map((file) => file.name).slice(0, 12),
          },
        });
        activityId = createdActivity?.activity?.id || null;
      } catch {
        // Activity recording is best-effort; the build itself still runs.
      }
      const job = {
        id: `bg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        sessionId,
        session: { ...session, messages: [...(session.messages || [])] },
        prompt: String(text || ""),
        attachments: files,
        activityId,
      };
      setBackgroundJobs((prev) => [...prev, job]);
      return true;
    },
    [activeSession, activeSessionId, navigate, setSessions],
  );

  const handleSendWithBackground = useCallback(
    (text, attachments = []) => {
      const files = Array.isArray(attachments) ? attachments : [];
      if (conversationMode) return activeSendMessage(text, files);

      if (isCreationPrompt(text)) {
        // A build in this chat is already running: the composer shows its stop
        // control instead of accepting another prompt.
        if (activeBackgroundJob) return undefined;
        if (isThinking && streamingSessionId === activeSessionId) {
          return activeSendMessage(text, files);
        }
        void spawnBackgroundCreation(text, files).then((started) => {
          if (!started && !isThinking) activeSendMessage(text, files);
        });
        return undefined;
      }

      // A normal chat turn is still serialized behind any foreground stream,
      // but a background creation never blocks chatting in another chat.
      if (isThinking || activeBackgroundJob) return undefined;
      return activeSendMessage(text, files);
    },
    [
      activeBackgroundJob,
      activeSessionId,
      activeSendMessage,
      conversationMode,
      isThinking,
      spawnBackgroundCreation,
      streamingSessionId,
    ],
  );

  const handleStopActiveTurn = useCallback(() => {
    if (activeBackgroundJob) {
      backgroundStopsRef.current.get(activeBackgroundJob.id)?.();
      return;
    }
    activeStopMessage();
  }, [activeBackgroundJob, activeStopMessage]);

  const resumeActivity = useCallback(
    async (activity) => {
      if (!activity?.chatId || !activity?.metadata?.prompt) return false;
      let session = sessions.find((item) => item.id === activity.chatId);
      if (!session) {
        try {
          const full = await getChatFull(activity.chatId);
          session = {
            id: full.id,
            title: full.title,
            messages: Array.isArray(full.messages) ? full.messages : [],
            projectId: full.projectId || null,
            createdAt: full.createdAt,
            updatedAt: full.updatedAt,
            _loaded: true,
          };
          setSessions((prev) => [
            session,
            ...prev.filter((item) => item.id !== session.id),
          ]);
        } catch {
          return false;
        }
      }
      await updateActivity(activity.id, {
        status: "running",
        detail: "Resuming…",
      }).catch(() => {});
      const job = {
        id: `bg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        sessionId: activity.chatId,
        session: { ...session, messages: [...(session.messages || [])] },
        prompt: activity.metadata.prompt,
        attachments: [],
        activityId: activity.id,
      };
      setBackgroundJobs((prev) => [...prev, job]);
      navigate(`/chat/${activity.chatId}`);
      return true;
    },
    [navigate, sessions, setSessions],
  );

  const sidebarSessions = useMemo(() => {
    const filtered = sessions.filter((s) => {
      if (s.id === activeSessionId) return true;
      if (s._loaded === false) return true;
      return Array.isArray(s.messages) && s.messages.length > 0;
    });
    return [...filtered].sort(
      (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    );
  }, [sessions, activeSessionId]);

  const isNewChat =
    sessionsLoaded &&
    !chatLoading &&
    (!activeSession || activeSession.messages.length === 0);
  const isSiteEditChat = isNewChat && Boolean(siteEditDraft);

  return (
    <div className="app-container">
      <DropZoneOverlay
        isDragging={isDraggingOver}
        onDrop={handleOverlayDrop}
        onDragLeave={handleOverlayDragLeave}
        onDragOver={handleOverlayDragOver}
      />

      <Sidebar
        isOpen={sidebarOpen}
        sessions={sidebarSessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        onNewConversation={handleNewConversation}
        onOpenSites={() => {
          if (siteEditDraft) {
            setSiteEditDraft(null);
            setRevisionContextCode("");
            setRevisionContextSessionId(null);
            setChatInput("");
            setCanvasOpen(false);
            setCanvasFullScreen(false);
            setActiveCanvasCode("");
          }
          navigate("/sites");
          if (isMobileViewport) setSidebarOpen(false);
        }}
        onOpenAssistant={() => {
          navigate("/assistant");
          setActiveView("assistant");
          if (isMobileViewport) setSidebarOpen(false);
        }}
        onOpenActivity={() => {
          navigate("/activity");
          setActiveView("activity");
          if (isMobileViewport) setSidebarOpen(false);
        }}
        onDeleteSession={handleDeleteSession}
        onShareSession={setShareChatId}
        onOpenSettings={() => setSettingsOpen(true)}
        activeView={activeView}
        theme={themeMode}
        onToggleTheme={() =>
          setThemeMode(themeMode === "dark" ? "light" : "dark")
        }
        onCloseSidebar={() => setSidebarOpen(false)}
        onOpenSidebar={() => setSidebarOpen(true)}
        projects={projects}
        onCreateProject={handleCreateProject}
        onRenameProject={handleRenameProject}
        onDeleteProject={handleDeleteProject}
        onMoveSessionToProject={handleMoveSessionToProject}
        onNewChatInProject={handleNewChatInProject}
        onTogglePinSession={handleTogglePinSession}
        onReorderSession={handleReorderSession}
        manualLists={manualLists}
        workingSessionIds={workingSessionIds}
      />

      {isMobileViewport && sidebarOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label={t("common.shell.closeSidebar")}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="main-content">
        {!sidebarOpen && isMobileViewport && (
          <button
            type="button"
            className="sidebar-toggle-btn"
            onClick={() => setSidebarOpen(true)}
            title={t("common.shell.openSidebar")}
            aria-label={t("common.shell.openSidebar")}
          >
            <PanelLeft size={16} strokeWidth={1.5} />
          </button>
        )}

        {isSitesView ? (
          <Sites
            onOpenChat={() => navigate("/")}
            onEditSite={handleEditSite}
          />
        ) : isActivityView ? (
          <Activity
            onResumeActivity={resumeActivity}
            runningActivityIds={
              new Set(
                backgroundJobs
                  .map((job) => job.activityId)
                  .filter(Boolean),
              )
            }
          />
        ) : isAssistantView ? (
          <Assistant user={user} />
        ) : (
          <>
            <div
              className={`chat-pane ${canvasOpen ? "canvas-active" : ""}${
                isNewChat ? " new-chat" : ""
              }`}
            >
              <div className="messages-scroll">
                {isStreamActiveElsewhere({
                  isThinking,
                  streamingSessionId,
                  activeSessionId,
                }) && (
                  <div
                    className="stream-elsewhere-banner"
                    role="status"
                    aria-label={t("common.shell.streamingElsewhere")}
                  >
                    <span>
                      {t("common.shell.respondingIn", {
                        title:
                          sessions.find((s) => s.id === streamingSessionId)
                            ?.title || t("common.shell.anotherChat"),
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/chat/${streamingSessionId}`)}
                    >
                      {t("common.shell.view")}
                    </button>
                  </div>
                )}
                {!sessionsLoaded ? (
                  <div className="welcome-container">
                    <h1 className="welcome-title">COREZ</h1>
                  </div>
                ) : chatLoading ? (
                  <div className="welcome-container">
                    <h1 className="welcome-title">COREZ</h1>
                  </div>
                ) : !activeSession || activeSession.messages.length === 0 ? (
                  <div className="new-chat-hero">
                    <h1 className="new-chat-hero-title">
                      {isSiteEditChat
                        ? t("common.sites.editChatHeading")
                        : isConversationDraft
                          ? "Are you ready to have Conversation?"
                          : t("common.newChat.title")}
                    </h1>
                    {isSiteEditChat && (
                      <p className="new-chat-hero-hint">
                        {t("common.sites.editChatHint")}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="messages-inner">
                    {activeSession?.messages.map((msg, idx) => {
                      if (msg?._compactMeta?.isCompactSummary) {
                        const isExpanded =
                          expandedCompactIds.has(activeSessionId);
                        return (
                          <CompactedBanner
                            key={`compact-${idx}`}
                            meta={msg._compactMeta}
                            isExpanded={isExpanded}
                            onExpand={handleExpandCompact}
                            onCollapse={handleCollapseCompact}
                          />
                        );
                      }
                      return (
                        <ChatMessage
                          key={idx}
                          message={msg}
                          onRunInCanvas={handleRunInCanvas}
                          onReviseCode={handleReviseCode}
                        />
                      );
                    })}
                    {isStreamVisibleForSession({
                      isThinking,
                      streamingSessionId,
                      activeSessionId,
                    }) && (
                      <div
                        className={`message-wrapper ai${
                          conversationMode ? " conversation" : ""
                        }`}
                      >
                        <div className="message-body">
                          {streamingSpeaker && !conversationTyping ? (
                            <div className="message-speaker">
                              <span className="message-speaker-avatar" aria-hidden="true">
                                {String(streamingSpeaker.name || "AI")
                                  .split(/\s+/)
                                  .map((part) => part[0])
                                  .join("")
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </span>
                              <span className="message-speaker-name">
                                {streamingSpeaker.name}
                              </span>
                            </div>
                          ) : null}
                          {conversationTyping && (
                            <div
                              className="message-content message-typing-content"
                              role="status"
                              aria-live="polite"
                              aria-label={
                                streamingSpeaker?.name
                                  ? `${streamingSpeaker.name} is typing`
                                  : "AI is typing"
                              }
                            >
                              <span
                                className="message-typing-dots"
                                aria-hidden="true"
                              >
                                <span />
                                <span />
                                <span />
                              </span>
                            </div>
                          )}
                          {(buildPhaseLabel(buildPhase) || swarmVisible) && (
                            <span
                              className="sr-only"
                              role="status"
                              aria-live="polite"
                            >
                              {buildPhaseLabel(buildPhase) ||
                                t("common.phase.swarmPlanning")}
                            </span>
                          )}
                          {!conversationMode && (
                            <ThinkingPanel
                              text={streamingThinking}
                              output={streamingContent || ""}
                              live
                              expanded={isThinkingOpen}
                              onToggle={() => setIsThinkingOpen((prev) => !prev)}
                              bodyId="corez-thinking-body"
                              placeholder={t("common.thinking.working")}
                              elapsedMs={thinkingElapsedMs}
                              tokensPerSecond={liveThinkingRate}
                            />
                          )}
                          {conversationMode && streamingContent && (
                            <div
                              className="message-content streaming-text"
                              role="status"
                              aria-label={t("common.shell.responding")}
                            >
                              {streamingContent}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>

              {activeBackgroundJob && (
                <div className="background-build-status" role="status">
                  <span className="background-build-dot" aria-hidden="true" />
                  {t("common.shell.backgroundBuild")}
                </div>
              )}

              <ChatInput
                input={chatInput}
                setInput={setChatInput}
                textareaRef={chatInputRef}
                onSendMessage={handleSendWithBackground}
                onStopMessage={handleStopActiveTurn}
                isStreaming={isThinking || Boolean(activeBackgroundJob)}
                attachments={attachments}
                setAttachments={setAttachments}
                placeholder={conversationMode ? "" : undefined}
                commandSuggestions={!conversationMode}
                variant={isNewChat ? "hero" : "composer"}
                footer={
                  isConversationDraft ? (
                    <div className="conversation-persona-footer">
                      <button
                        type="button"
                        className="conversation-edit-personas"
                        onClick={() => setConversationSetupOpen(true)}
                      >
                        Edit personas
                      </button>
                    </div>
                  ) : isNewChat && !isSiteEditChat && !conversationMode ? (
                    <NewChatStarters
                      hidden={
                        Boolean(chatInput.trim()) || attachments.length > 0
                      }
                      onSelect={handleStarterSelect}
                    />
                  ) : null
                }
              />
              <LocationPermission onResolved={setLocationContext} />
            </div>

            {canvasOpen && (
              <CanvasPreview
                code={activeCanvasCode}
                title={
                  activeSession?.title ||
                  t("common.shell.untitledApplication")
                }
                onClose={handleCloseCanvas}
                isFullScreen={canvasFullScreen}
                onToggleFullScreen={() =>
                  setCanvasFullScreen((prev) => !prev)
                }
                sessionId={activeSession?.id || null}
                isStreaming={isThinking}
              />
            )}
          </>
        )}
      </main>

      {conversationSetupOpen && (
        <ConversationSetupModal
          personas={conversationPersonas}
          onClose={() => setConversationSetupOpen(false)}
          onSave={(next) => {
            setConversationDraft(next);
            setConversationSetupOpen(false);
          }}
        />
      )}

      {shareChatId && (
        <ChatShareModal
          chatId={shareChatId}
          onClose={() => setShareChatId(null)}
        />
      )}

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onClearAllHistory={handleClearAllHistory}
      />

      {backgroundJobs.map((job) => (
        <BackgroundTurnRunner
          key={job.id}
          job={job}
          sessions={sessions}
          setSessions={setSessions}
          toAssistantMessage={toAssistantMessage}
          onDone={finishBackgroundJob}
          registerStop={registerBackgroundStop}
        />
      ))}
    </div>
  );
}

const PUBLIC_ROUTES =
  /^\/(?:login|admin|pricing|film|payment\/success|privacy|terms|cookies|refunds|privacy-policy|terms-and-conditions|cookie-policy|refund-policy|share\/chat\/[^/]+)\/?$/;

function legalRoutes() {
  return [
    <Route key="privacy" path="/privacy" element={<Legal docId="privacy" />} />,
    <Route key="terms" path="/terms" element={<Legal docId="terms" />} />,
    <Route key="cookies" path="/cookies" element={<Legal docId="cookies" />} />,
    <Route key="refunds" path="/refunds" element={<Legal docId="refunds" />} />,
    <Route
      key="privacy-alias"
      path="/privacy-policy"
      element={<Navigate to="/privacy" replace />}
    />,
    <Route
      key="terms-alias"
      path="/terms-and-conditions"
      element={<Navigate to="/terms" replace />}
    />,
    <Route
      key="cookies-alias"
      path="/cookie-policy"
      element={<Navigate to="/cookies" replace />}
    />,
    <Route
      key="refunds-alias"
      path="/refund-policy"
      element={<Navigate to="/refunds" replace />}
    />,
  ];
}

function RouteAnalytics() {
  const location = useLocation();
  useEffect(() => {
    trackPageView(location.pathname);
  }, [location.pathname]);
  return null;
}

function AppInner() {
  const { user, loading, sessionCheckFailed, refresh } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  useEffect(() => startAnalytics(), []);

  const prefetchChatId = useChatIdFromUrl();
  useEffect(() => {
    if (PUBLIC_ROUTES.test(location.pathname)) return;
    prefetchChatList();
    prefetchChat(prefetchChatId);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) dropChatPrefetches();
  }, [loading, user]);

  useEffect(() => {
    applyRouteMeta(location.pathname, { signedIn: Boolean(user) });
  }, [location.pathname, user]);

  const onPublicRoute = PUBLIC_ROUTES.test(location.pathname);
  if (!onPublicRoute && loading) {
    return (
      <div className="auth-loading" role="status" aria-live="polite">
        <Loader2
          className="spin-icon"
          size={22}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>{t("common.status.loadingCorez")}</span>
      </div>
    );
  }
  if (!onPublicRoute && sessionCheckFailed) {
    return (
      <div className="auth-loading" role="alert">
        <span className="auth-loading-title">
          {t("common.status.sessionFailedTitle")}
        </span>
        <span className="auth-loading-body">
          {t("common.status.sessionFailedBody")}
        </span>
        <button
          type="button"
          className="auth-loading-retry"
          onClick={() => refresh()}
        >
          {t("common.action.retry")}
        </button>
      </div>
    );
  }
  if (!user) {
    // Keep the query string: an older reset email points at "/?token=..." and
    // the token must survive the redirect to the sign-in screen.
    const loginTarget = { pathname: "/login", search: location.search };
    return (
      <Routes>
        <Route path="/" element={<Navigate to={loginTarget} replace />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/film" element={<Film />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/share/chat/:token" element={<SharedChat />} />
        {legalRoutes()}
        <Route path="*" element={<Navigate to={loginTarget} replace />} />
      </Routes>
    );
  }
  // A password-reset link must still open the reset form when a session
  // already exists; otherwise the signed-in route table would bounce it home.
  if (
    location.pathname === "/login" &&
    new URLSearchParams(location.search).has("token")
  ) {
    return <Login />;
  }
  return (
    <NotificationsProvider>
      <Routes>
        <Route path="/" element={<MainApp />} />
        <Route path="/chat/:chatId" element={<MainApp />} />
        <Route path="/sites" element={<MainApp />} />
        <Route path="/assistant" element={<MainApp />} />
        <Route path="/activity" element={<MainApp />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/film" element={<Film />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/share/chat/:token" element={<SharedChat />} />
        {legalRoutes()}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </NotificationsProvider>
  );
}

// The operator console is a private internal tool: do not cover it with the
// public cookie banner.
function AppCookieConsent() {
  const location = useLocation();
  // /film is a first-party marketing page with no non-essential storage: the
  // analytics tracker stays consent-gated, the two videos are same-origin, and
  // the banner would cover the film on first visit. The next route shows it.
  if (location.pathname === "/admin" || location.pathname === "/film") {
    return null;
  }
  return <CookieConsent />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <AppInner />
          <RouteAnalytics />
          <AppCookieConsent />
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
