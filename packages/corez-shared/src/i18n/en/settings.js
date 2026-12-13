// English dictionary — settings dialog. Add keys here when translating
// src/components/SettingsModal.jsx. Addressed as `settings.<key>`.
export default {
  // Language control (Settings → General). The labels themselves are always
  // shown in their own language, so they are not translated.
  languageSection: "Language",
  language: "Interface language",
  languageHint: "Arabic switches the whole interface to right-to-left.",

  // Dialog chrome shared by every category.
  dialog: {
    close: "Close settings",
  },

  // The category tabs. Published pages used to be a category ("Publishing");
  // they live on the Sites screen now, so there is nothing to configure here and
  // the keys are gone with the tab.
  tabs: {
    general: "General",
    billing: "Billing",
    privacy: "Privacy",
    integrations: "Integrations",
    label: "Settings categories",
  },

  // Settings → Integrations. Canva Connect is read-only design lookup.
  integrations: {
    title: "Integrations",
    canvaConnect: "Connect Canva",
    canvaConnected: "Connected",
    canvaNeedsReconnect: "Reconnect needed",
    canvaLoading: "Checking connection…",
    canvaLoadError: "Could not read the connection state. Try again.",
    canvaDisabled: "This integration is not enabled in this deployment.",
    canvaDescribe:
      "Lets Mimi find your Canva designs by title and open their view links. Corez never creates, edits, exports, shares or deletes a design.",
    canvaScope: "Read-only design metadata (design:meta:read). Tokens are encrypted on the server.",
    canvaExpired: "Canva authorisation expired. Reconnect to keep looking up designs.",
    canvaReconnect: "Reconnect",
    canvaReauthorise: "Re-authorise",
    canvaDisconnect: "Disconnect",
    canvaModelNote:
      "Design titles and view links are sent to the model only when you ask Mimi to find a design.",
    canvaConnectedNotice: "Canva is connected.",
    canvaDeniedNotice: "Permission was not granted, so Canva was not connected.",
    canvaErrorNotice: "The connection could not be completed.",
  },

  general: {
    account: "Account",
    signedIn: "Signed in to Corez",
    appearance: "Appearance",
    pearlMode: "Pearl",
    lightMode: "Light mode",
    darkMode: "Dark mode",
  },

  // Change password (Settings → General → Account). The row opens an inline
  // form; `current` is re-verified on the server before anything is written,
  // and `confirm` only has to match `new` in the browser.
  password: {
    action: "Change password",
    hint: "Update your password",
    current: "Current password",
    new: "New password",
    confirm: "Confirm password",
    submit: "Update password",
    saving: "Updating…",
    cancel: "Cancel",
    show: "Show password",
    hide: "Hide password",
    match: "Passwords match.",
    mismatch: "Passwords do not match.",
    tooShort: "Use at least 8 characters.",
    same: "New password must be different from your current password.",
    currentRequired: "Enter your current password.",
    incorrect: "Current password is incorrect.",
    success: "Password updated. Other devices have been signed out.",
    noPassword:
      "This account signs in with Google, so it has no password to change.",
    failed: "Could not update your password. Try again.",
    rateLimited: "Too many attempts. Wait a moment and try again.",
    sessionExpired: "Your session expired. Sign in again.",
  },

  // Appearance list (Settings → General). The light/dark rows and the saved
  // custom themes are one group; custom palettes are created from chat.
  theme: {
    label: "Theme",
    customBadge: "Custom",
    createHint: "Create your own theme: type @theme in chat.",
    limitHint: "{used} of {max} custom themes — delete one to make room.",
    deleteLabel: "Delete {name}",
    confirmDelete: "Delete the {name} theme? This cannot be undone.",
    deleteFailed: "Could not delete the theme. Try again.",
  },

  billing: {
    title: "Plan & Billing",
    usageTitle: "Usage this month",
    metricUsed: "{metric} used",
    resets: "Resets {date}",
    notMetered:
      "Usage is not metered on this deployment, so nothing is capped.",
    unlimited: " / unlimited",
    limitSuffix: " / {limit}",
    limitUsed: "You have used up a limit on this plan.",
    limitNear: "You are close to a limit on this plan.",
    comparePlans: "Compare plans",
    planExpired: "{plan} (expired)",
    planScheduled: "{plan} (scheduled)",
    downgradeScheduled:
      "Scheduled to downgrade to {plan} on {date} — you keep {current} until then",
    freeForever: "Free forever — upgrade anytime",
    expiredOn: "Expired on {date} — renew to continue",
    renewsOn: "Renews on {date} • Monthly via Ziina",
    monthlyCancel: "Monthly via Ziina • Cancel anytime",
    badgeExpired: "Expired",
    badgeScheduled: "Scheduled",
    badgeActive: "Active",
    keepPlan: "Keep {plan}",
    confirmKeep: "Keep current plan? Cancel scheduled downgrade.",
    // Split around the emphasised plan name in the component.
    downgradeIntro: "Will downgrade to ",
    downgradeOn: " on {date}",
    downgradeCanceled: "Scheduled downgrade canceled — keeping {plan}",
    failed: "Failed",
    managePlan: "Manage plan",
    managePlanLabel: "Manage plan — go to pricing page",
    manageSub: "View pricing • Upgrade or downgrade • Monthly via Ziina",
    viewPricing: "View pricing",
  },

  privacy: {
    title: "Privacy & Cookies",
    openPreferences: "Open cookie preferences",
    cookieSettings: "Cookie settings",
    changeAllowed: "Change what is allowed",
    privacyPolicy: "Privacy Policy",
    terms: "Terms",
    cookies: "Cookies",
    refunds: "Refunds",
  },

  footer: {
    clearHistory: "Clear history",
    logOut: "Log out",
  },
};
