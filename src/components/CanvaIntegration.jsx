import { useCallback, useEffect, useMemo, useState } from "react";

// Settings → Integrations → Canva.
//
// One connect action, no chat-layout changes and no tool buttons in chat. The
// only capability is looking up designs by title; the card states that plainly.
// Every dictionary key is a literal so tests/i18n-coverage.test.jsx can see it.

const API = "/api/integrations/canva";

function readReturnState() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("settings") !== "integrations") return null;
    const outcome = params.get("canva");
    if (!outcome) return null;
    return { outcome, code: params.get("code") };
  } catch {
    return null;
  }
}

export default function CanvaIntegration({ t }) {
  const [state, setState] = useState({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const returned = useMemo(() => readReturnState(), []);

  const TEXT = {
    title: t("settings.integrations.title"),
    connect: t("settings.integrations.canvaConnect"),
    connected: t("settings.integrations.canvaConnected"),
    needsReconnect: t("settings.integrations.canvaNeedsReconnect"),
    loading: t("settings.integrations.canvaLoading"),
    loadError: t("settings.integrations.canvaLoadError"),
    disabled: t("settings.integrations.canvaDisabled"),
    describe: t("settings.integrations.canvaDescribe"),
    scope: t("settings.integrations.canvaScope"),
    expired: t("settings.integrations.canvaExpired"),
    reconnect: t("settings.integrations.canvaReconnect"),
    reauthorise: t("settings.integrations.canvaReauthorise"),
    disconnect: t("settings.integrations.canvaDisconnect"),
    modelNote: t("settings.integrations.canvaModelNote"),
    connectedNotice: t("settings.integrations.canvaConnectedNotice"),
    deniedNotice: t("settings.integrations.canvaDeniedNotice"),
    errorNotice: t("settings.integrations.canvaErrorNotice")
  };

  const show = (value, fallback) =>
    value && String(value).trim() && !String(value).startsWith("settings.") ? value : fallback;

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { credentials: "same-origin", headers: { accept: "application/json" } });
      if (!res.ok) {
        setState({ phase: "error", code: res.status === 401 ? "auth_required" : "status_failed" });
        return;
      }
      setState({ phase: "ready", status: await res.json() });
    } catch {
      setState({ phase: "error", code: "network_error" });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const connect = useCallback(() => {
    // Full-page navigation: Canva must receive a top-level request.
    window.location.href = `${API}/start`;
  }, []);

  const disconnect = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/disconnect`, {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json" }
      });
      if (res.ok) await load();
      else setState({ phase: "error", code: "disconnect_failed" });
    } catch {
      setState({ phase: "error", code: "network_error" });
    } finally {
      setBusy(false);
    }
  }, [load]);

  const status = state.phase === "ready" ? state.status : null;
  const notice = returned?.outcome
    ? show(
        returned.outcome === "connected"
          ? TEXT.connectedNotice
          : returned.outcome === "denied"
            ? TEXT.deniedNotice
            : TEXT.errorNotice,
        returned.outcome === "connected"
          ? "Canva is connected."
          : returned.outcome === "denied"
            ? "Permission was not granted, so Canva was not connected."
            : "The connection could not be completed."
      )
    : null;

  return (
    <div className="settings-section">
      <div className="settings-section-label">{show(TEXT.title, "Integrations")}</div>

      {notice && (
        <p className={`settings-integration-notice ${returned.outcome === "connected" ? "is-ok" : "is-warn"}`} role="status">
          {notice}
        </p>
      )}

      <div className="settings-integration-card">
        <div className="settings-integration-head">
          <span className="settings-integration-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M8 12h8M12 8v8" />
            </svg>
          </span>
          <span className="settings-integration-name">Canva</span>
          {status?.status === "connected" && (
            <span className="settings-integration-pill is-ok">{show(TEXT.connected, "Connected")}</span>
          )}
          {status?.status === "needs_reconnect" && (
            <span className="settings-integration-pill is-warn">{show(TEXT.needsReconnect, "Reconnect needed")}</span>
          )}
        </div>

        {state.phase === "loading" && (
          <p className="settings-integration-copy">{show(TEXT.loading, "Checking connection…")}</p>
        )}

        {state.phase === "error" && (
          <p className="settings-integration-copy" role="alert">
            {show(TEXT.loadError, "Could not read the connection state. Try again.")}
          </p>
        )}

        {status && !status.enabled && (
          <p className="settings-integration-copy">
            {show(TEXT.disabled, "This integration is not enabled in this deployment.")}
          </p>
        )}

        {status && status.enabled && status.status === "disconnected" && (
          <>
            <p className="settings-integration-copy">
              {show(TEXT.describe, "Lets Mimi find your Canva designs by title and open their view links. Corez never creates, edits, exports, shares or deletes a design.")}
            </p>
            <button type="button" className="settings-integration-btn is-primary" onClick={connect}>
              {show(TEXT.connect, "Connect Canva")}
            </button>
          </>
        )}

        {status && status.enabled && (status.status === "connected" || status.status === "needs_reconnect") && (
          <>
            <p className="settings-integration-copy">
              {status.status === "needs_reconnect"
                ? show(TEXT.expired, "Canva authorisation expired. Reconnect to keep looking up designs.")
                : show(TEXT.scope, "Read-only design metadata (design:meta:read). Tokens are encrypted on the server.")}
            </p>
            <div className="settings-integration-actions">
              <button type="button" className="settings-integration-btn" onClick={connect} disabled={busy}>
                {status.status === "needs_reconnect"
                  ? show(TEXT.reconnect, "Reconnect")
                  : show(TEXT.reauthorise, "Re-authorise")}
              </button>
              <button type="button" className="settings-integration-btn is-quiet" onClick={disconnect} disabled={busy}>
                {show(TEXT.disconnect, "Disconnect")}
              </button>
            </div>
          </>
        )}

        {status?.enabled && (
          <p className="settings-integration-fine">
            {show(TEXT.modelNote, "Design titles and view links are sent to the model only when you ask Mimi to find a design.")}
          </p>
        )}
      </div>
    </div>
  );
}
