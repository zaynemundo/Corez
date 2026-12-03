// The in-app notification surface for scheduled reminders.
//
// One provider owns polling and desktop alerts; the bell is rendered in both
// sidebar layouts and only opens the shared panel. Polling is intentionally
// boring (60s + visibility change + the local reminder timer) because the
// server also delivers due reminders opportunistically on every inbox read.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { Bell, BellRing, CheckCheck, Clock3, Trash2, X } from "lucide-react";
import { useI18n } from "../i18n/index.jsx";
import {
  clearReadNotifications,
  deleteSchedule,
  fetchNotifications,
  fetchSchedules,
  markNotificationsRead,
} from "../services/scheduleService.js";
import "./NotificationsBell.css";

const POLL_MS = 60_000;

const NotificationsContext = createContext(null);

export function useNotifications() {
  return useContext(NotificationsContext);
}

function formatDue(dueAt, language) {
  const date = new Date(Number(dueAt));
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(language === "ar" ? "ar" : "en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function currentPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission || "default";
}

export function NotificationsProvider({ children }) {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [permission, setPermission] = useState(currentPermission);
  const seenRef = useRef(null);

  const maybeAlert = useCallback((items) => {
    const ids = new Set((items || []).map((item) => item.id));
    const firstLoad = seenRef.current === null;
    let fresh = [];
    if (!firstLoad) {
      fresh = (items || []).filter(
        (item) => !item.readAt && !seenRef.current.has(item.id),
      );
    }
    seenRef.current = ids;
    if (firstLoad || fresh.length === 0) return;
    if (currentPermission() !== "granted") return;
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      return;
    }
    const newest = fresh[0];
    try {
      const desktop = new Notification(newest.title, {
        body: newest.body || "",
        tag: newest.id,
      });
      desktop.onclick = () => {
        try {
          window.focus();
        } catch {
          // Focusing a tab is best-effort.
        }
        setOpen(true);
        desktop.close?.();
      };
    } catch {
      // A browser that refuses the constructor still has the in-app inbox.
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [inbox, upcoming] = await Promise.all([
        fetchNotifications({ limit: 50 }),
        fetchSchedules({ status: "pending", limit: 50 }),
      ]);
      const items = Array.isArray(inbox.notifications) ? inbox.notifications : [];
      setNotifications(items);
      setUnreadCount(Number(inbox.unreadCount) || 0);
      setSchedules(Array.isArray(upcoming.schedules) ? upcoming.schedules : []);
      setError("");
      maybeAlert(items);
    } catch {
      setError(t("common.notifications.error"));
    }
  }, [maybeAlert, t]);

  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (!cancelled) refresh();
    };
    tick();
    const interval = setInterval(tick, POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    const onChanged = () => tick();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("corez:reminders-changed", onChanged);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("corez:reminders-changed", onChanged);
    };
  }, [refresh]);

  // A reminder due in ten minutes should alert then, not at the next poll.
  useEffect(() => {
    const now = Date.now();
    const dueTimes = schedules
      .map((schedule) => Number(schedule.dueAt) || 0)
      .filter((dueAt) => dueAt > now);
    if (dueTimes.length === 0) return undefined;
    const next = Math.min(...dueTimes);
    const delay = Math.max(1_000, Math.min(next - now + 1_500, 3_600_000));
    const timer = setTimeout(() => refresh(), delay);
    return () => clearTimeout(timer);
  }, [schedules, refresh]);

  const openPanel = useCallback(() => {
    setOpen(true);
    refresh();
  }, [refresh]);

  const closePanel = useCallback(() => setOpen(false), []);

  const enableDesktopAlerts = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    try {
      const result = await Notification.requestPermission();
      setPermission(result || currentPermission());
    } catch {
      setPermission(currentPermission());
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await markNotificationsRead({ all: true });
      const readAt = Date.now();
      setNotifications((previous) =>
        previous.map((item) => ({ ...item, readAt: item.readAt || readAt })),
      );
      setUnreadCount(0);
    } catch {
      setError(t("common.notifications.error"));
    }
  }, [t]);

  const markRead = useCallback(async (id) => {
    if (!id) return;
    try {
      await markNotificationsRead({ ids: [id] });
      setNotifications((previous) =>
        previous.map((item) =>
          item.id === id ? { ...item, readAt: item.readAt || Date.now() } : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch {
      // A failed read receipt is retried on the next poll; do not block the UI.
    }
  }, []);

  const clearRead = useCallback(async () => {
    try {
      await clearReadNotifications({});
      setNotifications((previous) => previous.filter((item) => !item.readAt));
    } catch {
      setError(t("common.notifications.error"));
    }
  }, []);

  const cancelSchedule = useCallback(async (id) => {
    try {
      await deleteSchedule(id);
      setSchedules((previous) => previous.filter((item) => item.id !== id));
    } catch {
      setError(t("common.notifications.error"));
    }
  }, []);

  const openNotification = useCallback(
    (item) => {
      if (!item) return;
      if (!item.readAt) markRead(item.id);
      setOpen(false);
      if (item.link) navigate(item.link);
    },
    [markRead, navigate],
  );

  const value = useMemo(
    () => ({
      notifications,
      schedules,
      unreadCount,
      open,
      error,
      permission,
      openPanel,
      closePanel,
      enableDesktopAlerts,
      markAllRead,
      markRead,
      clearRead,
      cancelSchedule,
      openNotification,
      refresh,
    }),
    [
      notifications,
      schedules,
      unreadCount,
      open,
      error,
      permission,
      openPanel,
      closePanel,
      enableDesktopAlerts,
      markAllRead,
      markRead,
      clearRead,
      cancelSchedule,
      openNotification,
      refresh,
    ],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      <NotificationsPanel language={language} />
    </NotificationsContext.Provider>
  );
}

function NotificationsPanel({ language }) {
  const ctx = useNotifications();
  const { t } = useI18n();
  const panelRef = useRef(null);
  const open = Boolean(ctx?.open);
  const closePanel = ctx?.closePanel;

  // Focus and the Escape handler belong to opening, not to every poll: the
  // provider value changes on each refresh, so depending on `open` only keeps
  // the panel from stealing focus every minute.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") closePanel?.();
    };
    document.addEventListener("keydown", onKeyDown);
    panelRef.current?.focus?.();
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closePanel]);

  if (!ctx?.open) return null;
  const {
    notifications,
    schedules,
    unreadCount,
    error,
    permission,
    enableDesktopAlerts,
    markAllRead,
    clearRead,
    cancelSchedule,
    openNotification,
  } = ctx;

  const hasRead = notifications.some((item) => item.readAt);

  return (
    <>
      <button
        type="button"
        className="notif-backdrop"
        aria-label={t("common.notifications.close")}
        onClick={closePanel}
      />
      <section
        ref={panelRef}
        className="notif-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t("common.notifications.title")}
        tabIndex={-1}
      >
        <header className="notif-header">
          <div className="notif-title">
            <BellRing size={17} strokeWidth={1.7} aria-hidden="true" />
            <h2>{t("common.notifications.title")}</h2>
            {unreadCount > 0 && (
              <span className="notif-count">
                {t("common.notifications.unread", { count: unreadCount })}
              </span>
            )}
          </div>
          <button
            type="button"
            className="notif-icon-btn"
            onClick={closePanel}
            aria-label={t("common.notifications.close")}
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </header>

        {error && (
          <p className="notif-error" role="alert">
            {error}
          </p>
        )}

        {permission !== "granted" && permission !== "unsupported" && (
          <div className="notif-desktop">
            <div>
              <strong>{t("common.notifications.desktopTitle")}</strong>
              <p>
                {permission === "denied"
                  ? t("common.notifications.desktopBlocked")
                  : t("common.notifications.desktopHint")}
              </p>
            </div>
            {permission === "default" && (
              <button
                type="button"
                className="notif-action"
                onClick={enableDesktopAlerts}
              >
                {t("common.notifications.enableDesktop")}
              </button>
            )}
          </div>
        )}

        <div className="notif-body">
          <h3 className="notif-section-title">
            {t("common.notifications.upcoming")}
          </h3>
          {schedules.length === 0 ? (
            <p className="notif-empty">{t("common.notifications.noUpcoming")}</p>
          ) : (
            <ul className="notif-list">
              {schedules.map((schedule) => (
                <li key={schedule.id} className="notif-row notif-row-reminder">
                  <span className="notif-row-icon" aria-hidden="true">
                    <Clock3 size={15} strokeWidth={1.7} />
                  </span>
                  <span className="notif-row-copy">
                    <span className="notif-row-title">{schedule.title}</span>
                    <span className="notif-row-meta">
                      {formatDue(schedule.dueAt, language)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="notif-icon-btn"
                    onClick={() => cancelSchedule(schedule.id)}
                    aria-label={t("common.notifications.cancel", {
                      title: schedule.title,
                    })}
                  >
                    <X size={14} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="notif-section-title">
            {t("common.notifications.inbox")}
          </h3>
          {notifications.length === 0 ? (
            <p className="notif-empty">{t("common.notifications.empty")}</p>
          ) : (
            <ul className="notif-list">
              {notifications.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notif-row notif-row-button${item.readAt ? " is-read" : ""}`}
                    onClick={() => openNotification(item)}
                  >
                    <span
                      className={`notif-dot${item.readAt ? " is-read" : ""}`}
                      aria-hidden="true"
                    />
                    <span className="notif-row-copy">
                      <span className="notif-row-title">{item.title}</span>
                      {item.body && (
                        <span className="notif-row-body">{item.body}</span>
                      )}
                      <span className="notif-row-meta">
                        {formatDue(item.createdAt, language)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="notif-footer">
          <button
            type="button"
            className="notif-action"
            onClick={markAllRead}
            disabled={unreadCount === 0}
          >
            <CheckCheck size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("common.notifications.markAllRead")}
          </button>
          <button
            type="button"
            className="notif-action"
            onClick={clearRead}
            disabled={!hasRead}
          >
            <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
            {t("common.notifications.clearRead")}
          </button>
        </footer>
      </section>
    </>
  );
}

export function NotificationsBell({ variant = "expanded" }) {
  const ctx = useNotifications();
  const { t } = useI18n();
  if (!ctx) return null;
  const { unreadCount, open, openPanel } = ctx;
  const badge =
    unreadCount > 0 ? (
      <span className="notif-badge" aria-hidden="true">
        {unreadCount > 9 ? "9+" : unreadCount}
      </span>
    ) : null;
  const label =
    unreadCount > 0
      ? t("common.notifications.openUnread", { count: unreadCount })
      : t("common.notifications.open");

  if (variant === "rail") {
    return (
      <button
        type="button"
        className="sidebar-rail-action notif-bell-rail"
        onClick={openPanel}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Bell size={20} strokeWidth={1.5} aria-hidden="true" />
        {badge}
      </button>
    );
  }

  return (
    <button
      type="button"
      className="notif-bell"
      onClick={openPanel}
      title={label}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      <Bell size={17} strokeWidth={1.6} aria-hidden="true" />
      <span className="notif-bell-label">
        {t("common.sidebar.notifications")}
      </span>
      {badge}
    </button>
  );
}
