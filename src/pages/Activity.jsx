import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import CorezPet from "../components/CorezPet.jsx";
import { useI18n } from "../i18n/index.jsx";
import {
  getAssistantAvatars,
  setAssistantAvatars,
} from "../utils/assistantPreferences.js";
import { fetchActivity } from "../services/activityService.js";
import {
  deleteAssistantMemory,
  fetchAssistantMemories,
  updateAssistantMemory,
  updateAssistantSettings,
} from "../services/assistantService.js";
import "./Activity.css";

const STATUS_KEYS = {
  requested: "common.activity.statusRequested",
  running: "common.activity.statusRunning",
  needs_approval: "common.activity.statusNeedsApproval",
  completed: "common.activity.statusCompleted",
  failed: "common.activity.statusFailed",
  canceled: "common.activity.statusCanceled",
};

function formatTime(value) {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  return new Date(ms).toLocaleString();
}

function ActivityStatus({ status, t }) {
  const key = STATUS_KEYS[status];
  return (
    <span className={`activity-status activity-status-${status}`}>
      {key ? t(key) : status}
    </span>
  );
}

export default function Activity({ onResumeActivity, runningActivityIds }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [activities, setActivities] = useState([]);
  const [memories, setMemories] = useState([]);
  const [crossChatMemory, setCrossChatMemory] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [showAvatars, setShowAvatars] = useState(() =>
    getAssistantAvatars(),
  );

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      fetchActivity({ limit: 50, signal: controller.signal }),
      fetchAssistantMemories(null, { signal: controller.signal }),
    ])
      .then(([activityResult, memoryResult]) => {
        if (cancelled) return;
        setActivities(
          Array.isArray(activityResult?.activities)
            ? activityResult.activities
            : [],
        );
        setMemories(
          Array.isArray(memoryResult?.memories) ? memoryResult.memories : [],
        );
        setCrossChatMemory(memoryResult?.settings?.crossChatMemory !== false);
        setError("");
      })
      .catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        setError(t("common.activity.loadError"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [reloadToken, t]);

  // Work state changes while the page is open; poll quietly so a running job
  // flips to completed without a manual refresh.
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const result = await fetchActivity({ limit: 50 });
        setActivities(Array.isArray(result?.activities) ? result.activities : []);
      } catch {
        /* keep the last known state */
      }
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  const reload = () => setReloadToken((token) => token + 1);

  const groups = useMemo(() => {
    const map = new Map();
    for (const memory of memories) {
      const key = memory.projectId || "unassigned";
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: memory.projectName || t("common.activity.unassigned"),
          items: [],
        });
      }
      map.get(key).items.push(memory);
    }
    return [...map.values()];
  }, [memories, t]);

  const runningCount = activities.filter(
    (activity) => activity.status === "running" || activity.status === "requested",
  ).length;

  const openChat = (chatId) => {
    if (!chatId) return;
    navigate(`/chat/${encodeURIComponent(chatId)}`);
  };

  const toggleCrossChat = async () => {
    const next = !crossChatMemory;
    setBusy("settings");
    setError("");
    try {
      const result = await updateAssistantSettings({ crossChatMemory: next });
      setCrossChatMemory(result?.settings?.crossChatMemory !== false);
    } catch {
      setError(t("common.activity.actionError"));
    } finally {
      setBusy("");
    }
  };

  const startEdit = (memory) => {
    setEditingId(memory.id);
    setDraft(memory.text || "");
    setError("");
  };

  const saveEdit = async (memory) => {
    const text = draft.trim();
    if (!text) return;
    setBusy(memory.id);
    setError("");
    try {
      await updateAssistantMemory(memory.id, { text });
      setEditingId(null);
      reload();
    } catch {
      setError(t("common.activity.actionError"));
    } finally {
      setBusy("");
    }
  };

  const removeMemory = async (memory) => {
    setBusy(memory.id);
    setError("");
    try {
      await deleteAssistantMemory(memory.id);
      reload();
    } catch {
      setError(t("common.activity.actionError"));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="activity-page" aria-labelledby="activity-title">
      <header className="activity-header">
        <div className="activity-heading">
          <h1 id="activity-title">{t("common.activity.title")}</h1>
          <p>{t("common.activity.subtitle")}</p>
        </div>
        <CorezPet mood={runningCount > 0 ? "working" : "idle"} />
      </header>

      <div className="activity-avatar-row">
        <span>{t("common.activity.showAvatars")}</span>
        <button
          type="button"
          role="switch"
          className="activity-switch"
          aria-checked={showAvatars}
          aria-label={t("common.activity.showAvatars")}
          onClick={() => {
            const next = !showAvatars;
            setShowAvatars(next);
            setAssistantAvatars(next);
          }}
        >
          <span className="activity-switch-thumb" aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p className="activity-error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="activity-loading" role="status">
          <Loader2 className="spin-icon" size={15} strokeWidth={1.8} aria-hidden="true" />
          {t("common.activity.loading")}
        </p>
      ) : (
        <>
          <section className="activity-section" aria-labelledby="activity-work-title">
            <h2 id="activity-work-title">{t("common.activity.workTitle")}</h2>
            {activities.length === 0 ? (
              <p className="activity-empty">{t("common.activity.workEmpty")}</p>
            ) : (
              <ul className="activity-list">
                {activities.map((activity) => {
                  const resumable =
                    (activity.status === "running" ||
                      activity.status === "requested") &&
                    Boolean(activity.metadata?.prompt) &&
                    !runningActivityIds?.has?.(activity.id);
                  return (
                    <li className="activity-item" key={activity.id}>
                      <div className="activity-item-head">
                        <ActivityStatus status={activity.status} t={t} />
                        <span className="activity-item-time">
                          {formatTime(activity.updatedAt || activity.createdAt)}
                        </span>
                      </div>
                      <h3>{activity.title}</h3>
                      {activity.detail && (
                        <p className="activity-item-detail">{activity.detail}</p>
                      )}
                      {activity.resultSummary && (
                        <p className="activity-item-result">
                          {activity.resultSummary}
                        </p>
                      )}
                      {activity.error && (
                        <p className="activity-item-error">{activity.error}</p>
                      )}
                      <div className="activity-item-actions">
                        {activity.chatExists && (
                          <button
                            type="button"
                            className="activity-link"
                            onClick={() => openChat(activity.chatId)}
                          >
                            {t("common.activity.openChat")}
                          </button>
                        )}
                        {resumable && typeof onResumeActivity === "function" && (
                          <button
                            type="button"
                            className="activity-link accent"
                            onClick={() => onResumeActivity(activity)}
                          >
                            {t("common.activity.resume")}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="activity-section" aria-labelledby="activity-memory-title">
            <div className="activity-section-head">
              <h2 id="activity-memory-title">{t("common.activity.memoryTitle")}</h2>
              <button
                type="button"
                role="switch"
                aria-checked={crossChatMemory}
                aria-label={t("common.activity.crossChat")}
                className="activity-switch"
                onClick={toggleCrossChat}
                disabled={busy === "settings"}
              >
                <span className="activity-switch-thumb" aria-hidden="true" />
              </button>
            </div>
            <p className="activity-memory-hint">{t("common.activity.crossChatHint")}</p>

            {memories.length === 0 ? (
              <p className="activity-empty">{t("common.activity.memoryEmpty")}</p>
            ) : (
              groups.map((group) => (
                <div className="activity-memory-group" key={group.id}>
                  <h3>{group.name}</h3>
                  <ul className="activity-memory-list">
                    {group.items.map((memory) => {
                      const editing = editingId === memory.id;
                      const isBusy = busy === memory.id;
                      return (
                        <li className="activity-memory-item" key={memory.id}>
                          <div className="activity-memory-meta">
                            <span className="activity-memory-kind">{memory.kind}</span>
                            {memory.sourceChatId && (
                              <button
                                type="button"
                                className="activity-link"
                                onClick={() => openChat(memory.sourceChatId)}
                              >
                                {memory.sourceChatTitle || t("common.activity.openSource")}
                              </button>
                            )}
                          </div>
                          {editing ? (
                            <>
                              <textarea
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                rows={3}
                                aria-label={t("common.activity.memoryText")}
                              />
                              <div className="activity-item-actions">
                                <button
                                  type="button"
                                  className="activity-link accent"
                                  onClick={() => saveEdit(memory)}
                                  disabled={isBusy || !draft.trim()}
                                >
                                  {t("common.activity.save")}
                                </button>
                                <button
                                  type="button"
                                  className="activity-link"
                                  onClick={() => setEditingId(null)}
                                  disabled={isBusy}
                                >
                                  {t("common.activity.cancel")}
                                </button>
                              </div>
                            </>
                          ) : (
                            <>
                              <p>{memory.text}</p>
                              <div className="activity-item-actions">
                                <button
                                  type="button"
                                  className="activity-link"
                                  onClick={() => startEdit(memory)}
                                  disabled={isBusy}
                                >
                                  <Pencil size={12} aria-hidden="true" />
                                  {t("common.activity.edit")}
                                </button>
                                <button
                                  type="button"
                                  className="activity-link danger"
                                  onClick={() => removeMemory(memory)}
                                  disabled={isBusy}
                                >
                                  <Trash2 size={12} aria-hidden="true" />
                                  {t("common.activity.delete")}
                                </button>
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </section>
  );
}
