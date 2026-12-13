import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  X,
  Settings,
  Trash2,
  Sun,
  Moon,
  LogOut,
  User,
  Crown,
  Zap,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Globe,
  Check,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useI18n } from "../i18n/index.jsx";
import { formatDate } from "../i18n/format.js";
import { openConsentPreferences } from "../services/consentService";
import {
  USAGE_METRIC_LABELS,
  fetchUsage,
  formatUsageValue,
  usageRatio,
} from "../services/usageService";

// Settings is grouped rather than one long scroll: everything about the account
// in General, money in Billing, and the choices that are about data in Privacy.
// Published pages used to have their own category here; they now have the Sites
// screen (sidebar), which lists, edits and unpublishes them — one home, not two.
import CanvaIntegration from "./CanvaIntegration.jsx";

const SETTINGS_CATEGORIES = [
  { id: "general", labelKey: "settings.tabs.general" },
  { id: "billing", labelKey: "settings.tabs.billing" },
  { id: "integrations", labelKey: "settings.tabs.integrations" },
  { id: "privacy", labelKey: "settings.tabs.privacy" },
];

// The two built-in appearances are rows in the same list as the saved custom
// themes, so choosing one is a single, identical interaction.
const THEME_MODE_ROWS = [
  { id: "pearl", labelKey: "settings.general.pearlMode", icon: Sparkles },
  { id: "light", labelKey: "settings.general.lightMode", icon: Sun },
  { id: "dark", labelKey: "settings.general.darkMode", icon: Moon },
];

// A saved custom theme shows a preview of its own background image when it has
// one, and otherwise a swatch of the palette it will paint.
function themePreviewStyle(theme) {
  const desktop =
    typeof theme?.images?.desktop === "string" ? theme.images.desktop : "";
  const safe =
    desktop &&
    (desktop.startsWith("https://") ||
      desktop.startsWith("data:image/") ||
      (desktop.startsWith("/") && !desktop.startsWith("//")));
  if (safe) {
    return {
      backgroundImage: `url("${desktop}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  }
  return {
    backgroundColor: theme?.palette?.background || "var(--bg-primary)",
    borderColor: theme?.palette?.border || "var(--border-color)",
  };
}

// One password input with its own reveal toggle. The change-password form uses
// three of these, and keeping the visibility per field means revealing the
// current password does not also expose the confirmation the user is typing.
function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  autoFocus,
  invalid,
  describedBy,
  showLabel,
  hideLabel,
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="settings-password-field">
      <label className="settings-password-label" htmlFor={id}>
        {label}
      </label>
      <div className="settings-password-input-wrapper">
        <input
          id={id}
          className="form-input settings-password-input"
          type={revealed ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          spellCheck={false}
          aria-invalid={invalid ? "true" : undefined}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="settings-password-reveal"
          onClick={() => setRevealed((prev) => !prev)}
          aria-label={`${revealed ? hideLabel : showLabel}: ${label}`}
          title={revealed ? hideLabel : showLabel}
        >
          {revealed ? (
            <EyeOff size={15} strokeWidth={1.5} />
          ) : (
            <Eye size={15} strokeWidth={1.5} />
          )}
        </button>
      </div>
    </div>
  );
}

export default function SettingsModal({
  isOpen,
  onClose,
  onClearAllHistory,
}) {
  let auth;
  try {
    auth = useAuth();
  } catch {
    auth = null;
  }
  const email = auth?.user?.email || "";
  const userPlan = auth?.user?.plan || "free";
  const { t, language, setLanguage, languages } = useI18n();
  // The appearance rows read and write the shared theme state; the modal owns no
  // theme state of its own.
  const {
    selection,
    customThemes,
    maxCustomThemes,
    setMode,
    selectCustomTheme,
    deleteCustomTheme,
  } = useTheme();
  const [sub, setSub] = useState(null);
  const [subLoading, setSubLoading] = useState(false);
  const [category, setCategory] = useState(SETTINGS_CATEGORIES[0].id);

  // The Integrations tab is only offered when an integration is enabled for
  // this deployment. A permanently dead tab would be worse than no tab, so the
  // category is filtered on the server's own answer (flag-gated, default off).
  const [integrationsEnabled, setIntegrationsEnabled] = useState(false);
  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    fetch("/api/integrations/canva", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled) setIntegrationsEnabled(Boolean(body?.enabled));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);
  const visibleCategories = useMemo(
    () => SETTINGS_CATEGORIES.filter((entry) => entry.id !== "integrations" || integrationsEnabled),
    [integrationsEnabled],
  );
  const [usage, setUsage] = useState(null);
  const [themeDeleteFailed, setThemeDeleteFailed] = useState(false);
  // Change-password form (Settings → General → Account). It opens inline rather
  // than in a second dialog: the flow is three fields and one request.
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  // Which field the message belongs to, so the offending input is announced and
  // marked invalid instead of only printing a line under the form.
  const [passwordField, setPasswordField] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordDone, setPasswordDone] = useState(false);
  const tabRefs = useRef({});
  const passwordTriggerRef = useRef(null);
  // Identifies the in-flight change request. The dialog stays mounted while it
  // is closed, so a response that arrives after the form was reset must not
  // paint an error (or a success) onto a form the user has since reopened.
  const passwordAttemptRef = useRef(0);
  const wasOpenRef = useRef(false);
  const titleId = "settings-modal-title";

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const load = async () => {
      setSubLoading(true);
      try {
        const r = await fetch("/api/subscriptions/me", {
          credentials: "include",
        });
        const d = await r.json().catch(() => ({}));
        if (!cancelled && r.ok) setSub(d);
      } catch {}
      if (!cancelled) setSubLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Usage is owner data on the server: read it when the panel opens.
  useEffect(() => {
    if (!isOpen) return;
    fetchUsage().then((summary) => setUsage(summary));
  }, [isOpen]);

  const currentPlan = sub?.plan || userPlan || "free";
  const isExpired = sub?.status === "expired" || sub?.isExpired;
  // Plan ids ("free", "standard", "premium") are API values, not copy: show the
  // translated plan name whenever the id is one we know, and fall back to the id
  // itself so an unknown plan from the server still renders something honest.
  const planName = (id) => {
    if (!id) return "";
    const key = `pricing.plans.${String(id).toLowerCase()}.name`;
    const label = t(key);
    return label === key ? String(id) : label;
  };
  const periodEnd = sub?.period_end
    ? formatDate(sub.period_end, language)
    : null;
  const navigate = useNavigate();

  // Opening the dialog starts on the first category and puts focus on its tab,
  // so keyboard users land inside the dialog instead of behind it.
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setCategory(SETTINGS_CATEGORIES[0].id);
    // A password form left open when the dialog was dismissed must not reappear
    // holding the previous values.
    resetPasswordForm();
    const firstTab = tabRefs.current[SETTINGS_CATEGORIES[0].id];
    if (firstTab && typeof firstTab.focus === "function") firstTab.focus();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // Deleting a saved theme is destructive, so it asks first. The active theme
  // falls back to the dark base inside the provider, never to a dangling id.
  const handleDeleteTheme = async (themeEntry) => {
    let confirmed = true;
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      confirmed = window.confirm(
        t("settings.theme.confirmDelete", { name: themeEntry.name }),
      );
    }
    if (!confirmed) return;
    setThemeDeleteFailed(false);
    const deleted = await deleteCustomTheme(themeEntry.id);
    if (!deleted) setThemeDeleteFailed(true);
  };

  // Collapsing the form clears everything it held: a half-typed password must
  // not survive closing the section. Bumping the attempt id also strands any
  // request still in flight, so its late answer cannot land on a fresh form.
  const resetPasswordForm = () => {
    passwordAttemptRef.current += 1;
    setPasswordOpen(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordBusy(false);
    setPasswordField("");
    setPasswordError("");
    setPasswordDone(false);
  };

  const openPasswordForm = () => {
    passwordAttemptRef.current += 1;
    setPasswordDone(false);
    setPasswordError("");
    setPasswordField("");
    setPasswordOpen(true);
  };

  // Closing returns focus to the disclosure row, so a keyboard user is not
  // dropped at the top of the dialog when the form they were editing goes away.
  const closePasswordForm = () => {
    resetPasswordForm();
    if (passwordTriggerRef.current) passwordTriggerRef.current.focus();
  };

  // Editing a field dismisses the previous complaint about it: a message that
  // survives the correction reads as a second failure.
  const editPasswordField = (setter) => (value) => {
    setter(value);
    setPasswordError("");
    setPasswordField("");
  };
  const onCurrentPasswordChange = editPasswordField(setCurrentPassword);
  const onNewPasswordChange = editPasswordField(setNewPassword);
  const onConfirmPasswordChange = editPasswordField(setConfirmPassword);

  // Client-side mirror of the server's rules. It runs first so the common
  // mistakes (empty, too short, typo in the confirmation) never cost a request;
  // the server still re-checks all of them, because a request can arrive from
  // anywhere.
  const findPasswordProblem = () => {
    if (!currentPassword) {
      return {
        field: "current",
        message: t("settings.password.currentRequired"),
      };
    }
    if (newPassword.length < 8) {
      return { field: "new", message: t("settings.password.tooShort") };
    }
    if (newPassword === currentPassword) {
      return { field: "new", message: t("settings.password.same") };
    }
    if (confirmPassword !== newPassword) {
      return { field: "confirm", message: t("settings.password.mismatch") };
    }
    return null;
  };

  const submitPasswordChange = async (event) => {
    event.preventDefault();
    if (passwordBusy) return;
    const problem = findPasswordProblem();
    if (problem) {
      setPasswordField(problem.field);
      setPasswordError(problem.message);
      setPasswordDone(false);
      return;
    }
    setPasswordBusy(true);
    setPasswordField("");
    setPasswordError("");
    setPasswordDone(false);
    const attempt = (passwordAttemptRef.current += 1);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      const data = await response.json().catch(() => ({}));
      // The form was closed or reopened while this request was in flight: the
      // answer belongs to a form that no longer exists.
      if (attempt !== passwordAttemptRef.current) return;
      if (!response.ok) {
        const code = data?.code || "";
        setPasswordField(
          code === "invalid_current_password"
            ? "current"
            : code === "password_too_short" || code === "password_unchanged"
              ? "new"
              : "",
        );
        setPasswordError(passwordErrorMessage(code));
        return;
      }
      // The server rotated the session cookie, so this device stays signed in
      // while every other device has just been signed out.
      setPasswordOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordField("");
      setPasswordError("");
      setPasswordDone(true);
      // The row that opened the form is still mounted, so focus goes back to it
      // and the success message is announced instead of silently replacing the
      // form under the cursor.
      if (passwordTriggerRef.current) passwordTriggerRef.current.focus();
    } catch {
      if (attempt !== passwordAttemptRef.current) return;
      setPasswordError(t("settings.password.failed"));
    } finally {
      if (attempt === passwordAttemptRef.current) setPasswordBusy(false);
    }
  };

  // Server codes → the sentence the user reads. The server stays the authority
  // on what went wrong; this table only decides how to say it. An unknown code
  // (or a 500) falls back to the generic failure rather than the raw error.
  const passwordErrorMessage = (code) => {
    switch (code) {
      case "invalid_current_password":
        return t("settings.password.incorrect");
      case "no_password":
        return t("settings.password.noPassword");
      case "password_too_short":
        return t("settings.password.tooShort");
      case "password_unchanged":
        return t("settings.password.same");
      case "rate_limited":
        return t("settings.password.rateLimited");
      // The change committed elsewhere, or the session died: either way the user
      // has to sign in again before trying this password.
      case "not_authenticated":
      case "password_changed_elsewhere":
        return t("settings.password.sessionExpired");
      default:
        return t("settings.password.failed");
    }
  };

  // Standard tab-list keyboard model: arrows move and select, Home/End jump.
  const onTabsKeyDown = (event) => {
    const ids = visibleCategories.map((entry) => entry.id);
    const index = ids.indexOf(category);
    let nextIndex = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % ids.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + ids.length) % ids.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = ids.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextId = ids[nextIndex];
    setCategory(nextId);
    const node = tabRefs.current[nextId];
    if (node && typeof node.focus === "function") node.focus();
  };

  // Hooks above must run on every render (isOpen false included): the modal is
  // always mounted by App and only its visibility changes. An early return
  // before the hooks made the first open throw "Rendered more hooks than
  // during the previous render" and dropped the app into the ErrorBoundary.
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-card settings-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Settings size={18} strokeWidth={1.5} />
            <span className="modal-title" id={titleId}>{t("common.sidebar.settings")}</span>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label={t("settings.dialog.close")}
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        {/* The card keeps a fixed height and only this body scrolls, so the
            title, the categories and the close button stay reachable however
            much there is to show. */}
        <div className="settings-modal-body">
          <div className="settings-tabs-scroll">
            <div
              className="settings-tabs"
              role="tablist"
              aria-label={t("settings.tabs.label")}
              onKeyDown={onTabsKeyDown}
            >
              {visibleCategories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  id={`settings-tab-${entry.id}`}
                  aria-selected={category === entry.id}
                  aria-controls={`settings-panel-${entry.id}`}
                  tabIndex={category === entry.id ? 0 : -1}
                  className="settings-tab"
                  ref={(node) => {
                    if (node) tabRefs.current[entry.id] = node;
                    else delete tabRefs.current[entry.id];
                  }}
                  onClick={() => setCategory(entry.id)}
                >
                  {t(entry.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div
            className="settings-panel"
            role="tabpanel"
            id="settings-panel-general"
            aria-labelledby="settings-tab-general"
            hidden={category !== "general"}
          >
        <div className="settings-section">
          <div className="settings-section-label">{t("settings.general.account")}</div>
          <div className="settings-profile-card">
            <div className="settings-avatar" aria-hidden="true">
              <User size={16} strokeWidth={1.5} />
            </div>
            <div className="settings-profile-meta">
              <span className="settings-profile-email" title={email}>
                {email || t("common.sidebar.guest")}
              </span>
              <span className="settings-profile-sub">{t("settings.general.signedIn")}</span>
            </div>
          </div>

          {/* Change password is part of the account, not a category of its own:
              one row that discloses one small form. */}
          <button
            type="button"
            className="settings-row-btn"
            ref={passwordTriggerRef}
            aria-expanded={passwordOpen}
            aria-controls="settings-password-form"
            onClick={() => (passwordOpen ? closePasswordForm() : openPasswordForm())}
          >
            <span className="settings-row-left">
              <KeyRound size={16} strokeWidth={1.5} />
              <span>{t("settings.password.action")}</span>
            </span>
            <span className="settings-row-hint">{t("settings.password.hint")}</span>
          </button>

          {passwordOpen && (
            <form
              id="settings-password-form"
              className="settings-password-form"
              onSubmit={submitPasswordChange}
              noValidate
            >
              <PasswordField
                id="settings-password-current"
                label={t("settings.password.current")}
                value={currentPassword}
                onChange={onCurrentPasswordChange}
                autoComplete="current-password"
                autoFocus
                invalid={passwordField === "current"}
                describedBy={
                  passwordField === "current" ? "settings-password-error" : undefined
                }
                showLabel={t("settings.password.show")}
                hideLabel={t("settings.password.hide")}
              />
              <PasswordField
                id="settings-password-new"
                label={t("settings.password.new")}
                value={newPassword}
                onChange={onNewPasswordChange}
                autoComplete="new-password"
                invalid={passwordField === "new"}
                describedBy={
                  passwordField === "new" ? "settings-password-error" : undefined
                }
                showLabel={t("settings.password.show")}
                hideLabel={t("settings.password.hide")}
              />
              <PasswordField
                id="settings-password-confirm"
                label={t("settings.password.confirm")}
                value={confirmPassword}
                onChange={onConfirmPasswordChange}
                autoComplete="new-password"
                invalid={passwordField === "confirm"}
                describedBy={
                  passwordField === "confirm"
                    ? "settings-password-error"
                    : // Only reference the match receipt while it is rendered.
                      confirmPassword && confirmPassword === newPassword
                      ? "settings-password-match"
                      : undefined
                }
                showLabel={t("settings.password.show")}
                hideLabel={t("settings.password.hide")}
              />
              {/* Only shown once the confirmation matches, so it is a receipt for
                  the check instead of a second error to read while typing. */}
              {confirmPassword && confirmPassword === newPassword && (
                <span
                  className="settings-password-hint is-match"
                  id="settings-password-match"
                >
                  {t("settings.password.match")}
                </span>
              )}
              {passwordError && (
                <p
                  className="settings-password-error"
                  id="settings-password-error"
                  role="alert"
                >
                  {passwordError}
                </p>
              )}
              <div className="settings-password-actions">
                <button
                  type="button"
                  className="settings-password-cancel"
                  onClick={closePasswordForm}
                >
                  {t("settings.password.cancel")}
                </button>
                <button
                  type="submit"
                  className="settings-password-submit"
                  disabled={passwordBusy}
                >
                  {passwordBusy
                    ? t("settings.password.saving")
                    : t("settings.password.submit")}
                </button>
              </div>
            </form>
          )}

          {passwordDone && !passwordOpen && (
            // Sighted confirmation. Hidden from the accessibility tree because
            // the live region below is what announces the change, and reading
            // the same sentence twice is noise.
            <p className="settings-password-success" aria-hidden="true">
              {t("settings.password.success")}
            </p>
          )}

          {/* The live region exists before the success text does, so a screen
              reader announces the change instead of dropping a message that was
              inserted already filled in. Sighted users get the paragraph above. */}
          <span className="sr-only" role="status" aria-live="polite">
            {passwordDone && !passwordOpen
              ? t("settings.password.success")
              : ""}
          </span>
        </div>

        <div className="settings-section">
          <div className="settings-section-label">{t("settings.general.appearance")}</div>
          {/* Theme choice is cosmetic: this list only tells ThemeProvider which
              palette to paint. It never changes layout or behaviour. */}
          <div
            className="settings-theme-list"
            role="group"
            aria-label={t("settings.theme.label")}
          >
            {THEME_MODE_ROWS.map((entry) => {
              const Icon = entry.icon;
              const selected = selection === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`settings-row-btn settings-theme-row${selected ? " is-selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => setMode(entry.id)}
                >
                  <span className="settings-row-left">
                    <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                    <span>{t(entry.labelKey)}</span>
                  </span>
                  <span className="settings-row-hint settings-theme-check" aria-hidden="true">
                    {selected ? <Check size={15} strokeWidth={2} /> : null}
                  </span>
                </button>
              );
            })}
            {customThemes.map((themeEntry) => {
              const selected = selection === `custom:${themeEntry.id}`;
              return (
                <div
                  key={themeEntry.id}
                  className={`settings-theme-custom-row${selected ? " is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className={`settings-row-btn settings-theme-row${selected ? " is-selected" : ""}`}
                    aria-pressed={selected}
                    onClick={() => selectCustomTheme(themeEntry.id)}
                  >
                    <span className="settings-row-left">
                      <span
                        className="settings-theme-preview"
                        style={themePreviewStyle(themeEntry)}
                        aria-hidden="true"
                      />
                      <span className="settings-theme-name">{themeEntry.name}</span>
                      <span className="settings-theme-badge">
                        {t("settings.theme.customBadge")}
                      </span>
                    </span>
                    <span className="settings-row-hint settings-theme-check" aria-hidden="true">
                      {selected ? <Check size={15} strokeWidth={2} /> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="settings-theme-delete"
                    aria-label={t("settings.theme.deleteLabel", { name: themeEntry.name })}
                    onClick={() => handleDeleteTheme(themeEntry)}
                  >
                    <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
          <p className="settings-theme-hint">
            {customThemes.length >= maxCustomThemes
              ? t("settings.theme.limitHint", {
                  used: customThemes.length,
                  max: maxCustomThemes,
                })
              : t("settings.theme.createHint")}
          </p>
          {themeDeleteFailed && (
            <p className="settings-theme-error" role="alert">
              {t("settings.theme.deleteFailed")}
            </p>
          )}
        </div>

        <div className="settings-section">
          <div className="settings-section-label">{t("settings.languageSection")}</div>
          <div className="settings-row settings-language-row">
            <span className="settings-row-left">
              <Globe size={16} strokeWidth={1.5} />
              <span id="settings-language-label">{t("settings.language")}</span>
            </span>
            <select
              id="settings-language"
              className="settings-language-select"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              aria-labelledby="settings-language-label"
              aria-describedby="settings-language-hint"
            >
              {languages.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.nativeLabel}
                </option>
              ))}
            </select>
          </div>
          <p className="settings-language-hint" id="settings-language-hint">
            {t("settings.languageHint")}
          </p>
        </div>

          </div>

          <div
            className="settings-panel"
            role="tabpanel"
            id="settings-panel-billing"
            aria-labelledby="settings-tab-billing"
            hidden={category !== "billing"}
          >
        <div className="settings-section pricing-section">
          <div className="settings-section-label">{t("settings.billing.title")}</div>

          {usage && (
            <div className="settings-usage" aria-label={t("settings.billing.usageTitle")}>
              <div className="settings-usage-head">
                <span className="settings-usage-title">{t("settings.billing.usageTitle")}</span>
                <span className="settings-usage-reset">
                  {usage.resetsAt
                    ? t("settings.billing.resets", {
                        date: formatDate(usage.resetsAt, language),
                      })
                    : ""}
                </span>
              </div>
              {usage.error && (
                <p className="settings-usage-error" role="alert">
                  {usage.error}
                </p>
              )}
              {!usage.error && usage.meteringEnabled === false && (
                <p className="settings-usage-note">
                  {t("settings.billing.notMetered")}
                </p>
              )}
              {!usage.error &&
                USAGE_METRIC_LABELS.filter((entry) =>
                  Object.prototype.hasOwnProperty.call(usage.metrics, entry.id),
                ).map((entry) => {
                  const metric = usage.metrics[entry.id];
                  const ratio = usageRatio(metric);
                  const spent = metric.limit !== null && metric.used >= metric.limit;
                  return (
                    <div
                      key={entry.id}
                      className={`settings-usage-row${spent ? " is-spent" : ""}`}
                      title={entry.hint}
                    >
                      <span className="settings-usage-label">{entry.label}</span>
                      <span className="settings-usage-value">
                        {formatUsageValue(metric.used)}
                        <span className="settings-usage-limit">
                          {metric.limit === null
                            ? t("settings.billing.unlimited")
                            : t("settings.billing.limitSuffix", {
                                limit: formatUsageValue(metric.limit),
                              })}
                        </span>
                      </span>
                      <span
                        className="settings-usage-bar"
                        role="progressbar"
                        aria-label={t("settings.billing.metricUsed", { metric: entry.label })}
                        aria-valuenow={Math.round(ratio * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <span
                          className="settings-usage-bar-fill"
                          style={{ width: `${Math.round(ratio * 100)}%` }}
                        />
                      </span>
                    </div>
                  );
                })}
              {(usage.exceeded.length > 0 || usage.nearLimit.length > 0) && (
                <div className="settings-usage-cta">
                  <span>
                    {usage.exceeded.length > 0
                      ? t("settings.billing.limitUsed")
                      : t("settings.billing.limitNear")}
                  </span>
                  <span className="settings-usage-cta-actions">
                    <button
                      type="button"
                      className="settings-usage-upgrade"
                      onClick={() => {
                        onClose();
                        navigate("/pricing");
                      }}
                    >
                      {t("settings.billing.comparePlans")} <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </span>
                </div>
              )}
            </div>
          )}
          <div
            className={`pricing-status ${isExpired ? "expired" : sub?.isScheduledDowngrade ? "scheduled" : currentPlan}`}
          >
            <div className="pricing-status-left">
              <span className={`pricing-status-icon ${currentPlan}`}>
                {currentPlan === "premium" ? (
                  <Crown size={14} strokeWidth={1.75} />
                ) : currentPlan === "standard" ? (
                  <Zap size={14} strokeWidth={1.75} />
                ) : (
                  <Sparkles size={14} strokeWidth={1.75} />
                )}
              </span>
              <div>
                <div className="pricing-status-plan">
                  {isExpired
                    ? t("settings.billing.planExpired", { plan: planName(currentPlan) })
                    : sub?.isScheduledDowngrade
                      ? t("settings.billing.planScheduled", { plan: planName(currentPlan) })
                      : planName(currentPlan)}
                </div>
                <div className="pricing-status-desc">
                  {subLoading
                    ? t("common.status.loading")
                    : sub?.isScheduledDowngrade && sub?.downgrade_plan
                      ? t("settings.billing.downgradeScheduled", {
                          plan: planName(sub.downgrade_plan),
                          date: periodEnd,
                          current: planName(currentPlan),
                        })
                      : currentPlan === "free"
                        ? t("settings.billing.freeForever")
                        : periodEnd
                          ? isExpired
                            ? t("settings.billing.expiredOn", { date: periodEnd })
                            : t("settings.billing.renewsOn", { date: periodEnd })
                          : t("settings.billing.monthlyCancel")}
                </div>
              </div>
            </div>
            <span
              className={`pricing-status-badge ${isExpired ? "expired" : sub?.isScheduledDowngrade ? "scheduled" : "active"}`}
              style={
                sub?.isScheduledDowngrade
                  ? { background: "rgba(251,191,36,0.12)", color: "#fde68a", borderColor: "rgba(251,191,36,0.28)" }
                  : undefined
              }
            >
              {isExpired
                ? t("settings.billing.badgeExpired")
                : sub?.isScheduledDowngrade
                  ? t("settings.billing.badgeScheduled")
                  : sub?.status === "active"
                    ? t("settings.billing.badgeActive")
                    : currentPlan === "free"
                      ? t("settings.billing.badgeActive")
                      : sub?.status || t("settings.billing.badgeActive")}
            </span>
          </div>

          {sub?.isScheduledDowngrade && sub?.downgrade_plan && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "10px",
                padding: "10px 12px",
                borderRadius: "10px",
                background: "rgba(251,191,36,0.08)",
                border: "1px solid rgba(251,191,36,0.18)",
                fontSize: "12px",
              }}
            >
              <span style={{ color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {t("settings.billing.downgradeIntro")}
                <strong style={{ color: "var(--text-primary)", textTransform: "capitalize" }}>{sub.downgrade_plan}</strong>
                {t("settings.billing.downgradeOn", { date: periodEnd })}
              </span>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(t("settings.billing.confirmKeep"))) return;
                  try {
                    const r = await fetch("/api/subscriptions/cancel", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({ undo: true }),
                    });
                    const d = await r.json().catch(() => ({}));
                    if (r.ok) {
                      alert(
                        t("settings.billing.downgradeCanceled", {
                          plan: planName(currentPlan),
                        }),
                      );
                      const mr = await fetch("/api/subscriptions/me", { credentials: "include" });
                      const md = await mr.json().catch(() => ({}));
                      if (mr.ok) setSub(md);
                      try { await auth?.refresh?.(); } catch {}
                    } else alert(d.error || t("settings.billing.failed"));
                  } catch (e) {
                    alert(e.message || t("settings.billing.failed"));
                  }
                }}
                style={{
                  padding: "6px 10px",
                  borderRadius: "999px",
                  border: "1px solid var(--border-color)",
                  background: "var(--bg-primary)",
                  color: "var(--text-primary)",
                  fontWeight: 600,
                  fontSize: "11px",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {t("settings.billing.keepPlan", { plan: planName(currentPlan) })}
              </button>
            </div>
          )}

          <button
            type="button"
            className="pricing-manage-btn"
            onClick={() => {
              onClose();
              navigate("/pricing");
            }}
            aria-label={t("settings.billing.managePlanLabel")}
          >
            <span className="pricing-manage-left">
              <span className="pricing-manage-title">{t("settings.billing.managePlan")}</span>
              <span className="pricing-manage-sub">
                {t("settings.billing.manageSub")}
              </span>
            </span>
            <span className="pricing-manage-cta">
              {t("settings.billing.viewPricing")} <ArrowRight size={14} strokeWidth={1.75} />
            </span>
          </button>
        </div>

          </div>

          <div
            className="settings-panel"
            role="tabpanel"
            id="settings-panel-integrations"
            aria-labelledby="settings-tab-integrations"
            hidden={category !== "integrations"}
          >
            <CanvaIntegration t={t} />
          </div>

          <div
            className="settings-panel"
            role="tabpanel"
            id="settings-panel-privacy"
            aria-labelledby="settings-tab-privacy"
            hidden={category !== "privacy"}
          >
        <div className="settings-section">
          <div className="settings-section-label">{t("settings.privacy.title")}</div>
          <button
            type="button"
            className="settings-row-btn"
            onClick={openConsentPreferences}
            aria-label={t("settings.privacy.openPreferences")}
          >
            <span className="settings-row-left">
              <ShieldCheck size={16} strokeWidth={1.5} />
              <span>{t("settings.privacy.cookieSettings")}</span>
            </span>
            <span className="settings-row-hint">{t("settings.privacy.changeAllowed")}</span>
          </button>
          <div className="settings-legal-links">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate("/privacy");
              }}
            >
              {t("settings.privacy.privacyPolicy")}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate("/terms");
              }}
            >
              {t("settings.privacy.terms")}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate("/cookies");
              }}
            >
              {t("settings.privacy.cookies")}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate("/refunds");
              }}
            >
              {t("settings.privacy.refunds")}
            </button>
          </div>
        </div>

        </div>
        </div>

        {/* Fixed footer: the session actions are the same whatever category is
            open, so they live here instead of inside one of them. It also gives
            every category the same bottom edge, which is what makes a
            fixed-height dialog look composed rather than half-empty. */}
        <div className="settings-footer">
          <button
            type="button"
            className="settings-danger-btn"
            onClick={onClearAllHistory}
          >
            <Trash2 size={15} strokeWidth={1.5} />
            <span>{t("settings.footer.clearHistory")}</span>
          </button>
          {auth?.user && (
            <button
              type="button"
              className="settings-logout-btn"
              onClick={() => {
                onClose();
                auth.logout();
              }}
            >
              <LogOut size={15} strokeWidth={1.5} />
              <span>{t("settings.footer.logOut")}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
