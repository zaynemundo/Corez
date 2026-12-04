// English dictionary — app shell, sidebar and everything shared by more than
// one screen. Addressed as `common.<key>`, with one grouping object per area of
// the shell.
//
// Rules for every dictionary file:
//  - English values must stay byte-identical to the strings that shipped before
//    localisation, because the UI tests assert on them.
//  - Use {placeholders} for values that change; never build sentences by
//    concatenating fragments.
//  - One key per user-visible string; keep the wording stable across releases.
export default {
  shell: {
    closeSidebar: "Close sidebar",
    openSidebar: "Open Sidebar",
    streamingElsewhere: "Response streaming in another chat",
    respondingIn: "Responding in “{title}”…",
    anotherChat: "another chat",
    view: "View",
    responding: "Corez is responding",
    untitledApplication: "Untitled Application",
    backgroundBuild: "Corez is building this in the background — you can switch chats and keep talking.",
  },

  // The new-chat screen: the wordmark and the question above the composer, and
  // the command grid under it. Each cell inserts one of CoreZ's own commands
  // (@website, @game, @image, @research) — real tokens rather than borrowed
  // sample sentences, so the grid teaches the product's actual vocabulary.
  newChat: {
    title: "What are we building today?",
    startersLabel: "Corez commands",
    starterWebsite: "Build an app or website",
    starterGame: "Create a game",
    starterImage: "Generate an image",
    starterResearch: "Research a topic",
    starterMotion: "Create a motion film",
  },

  // Announced by the thinking indicator's live region while a build runs.
  phase: {
    planning: "Planning the build…",
    swarmPlanning: "Swarm planning…",
    building: "Building…",
    continuing: "Continuing the file…",
    verifying: "Verifying…",
    repairing: "Fixing what verification found…",
    reviewing: "Reviewing the result…",
    resuming: "Reconnecting — resuming your build…",
    waitingForBuild: "Your build is still running…",
    retrying: "The AI service is busy — retrying…",
    done: "Done.",
  },

  // Live reasoning panel: the model's thinking streams here before the answer
  // starts, so a long generation shows progress instead of only a spinner.
  thinking: {
    label: "Thinking",
    // Live status shown while the model works but has not streamed any
    // reasoning yet. It is replaced by the reasoning itself the moment the
    // first thinking event arrives.
    working: "Working…",
    responding: "Streaming response…",
    response: "Response",
    // Shown on a finished message once the thinking duration is known. The
    // panel renders only when the gateway returns real reasoning — there is
    // no placeholder text when it does not.
    thoughtForSeconds: "Thought for {seconds}s",
  },

  // The Sites screen: every page this account has published, with the two
  // actions a live page needs — edit it with AI, or take it down.
  sites: {
    title: "Sites",
    subtitle: "Everything you have published. Open a site, edit it, or take it down.",
    backToChat: "Back to chat",
    refresh: "Refresh",
    retry: "Try again",
    loading: "Loading your published sites…",
    empty: "Nothing published yet",
    emptyHint:
      "Publish a creation from the preview canvas and it will show up here, ready to edit.",
    openTitle: "Open {url} in a new tab",
    copy: "Copy link",
    copied: "Link copied",
    edit: "Edit",
    editChatTitle: "Edit {title}",
    editChatHeading: "What should we change?",
    editChatHint:
      "The published site is open in the preview and loaded into this chat. Tell Corez what to change.",
    editChatPrompt: "Update this published site: ",
    editChatError: "Could not open the edit chat. Try again.",
    homePage: "Home",
    cancel: "Cancel",
    unpublish: "Unpublish",
    confirmUnpublish: "Click again to unpublish",
    removing: "Removing…",
    removeError: "Could not unpublish this page.",
    pagesCount: "{count} pages",
    truncated: "Some older pages are not listed here.",
    // Per-site traffic. Counts are first-party and cookie-free; the panel says
    // so, because the owner is the one who has to trust the numbers.
    analytics: {
      title: "Site analytics",
      open: "Analytics",
      close: "Close analytics",
      loading: "Loading analytics…",
      retry: "Try again",
      error: "Could not load analytics.",
      rangeLabel: "Date range",
      range7: "7 days",
      range30: "30 days",
      range90: "90 days",
      views: "Page views",
      visitors: "Unique visitors",
      returning: "Returning",
      perVisitor: "Pages / visitor",
      change: "{change}% vs previous {days} days",
      chartSummary:
        "{from} – {to}: {views} views. Busiest day: {day} ({count} views).",
      chartSummaryEmpty: "{from} – {to}: no views yet.",
      topPages: "Top pages",
      sources: "Sources",
      countries: "Countries",
      devices: "Devices",
      direct: "Direct",
      internal: "Internal",
      other: "Other",
      unknown: "Unknown",
      desktop: "Desktop",
      mobile: "Mobile",
      tablet: "Tablet",
      empty: "No views yet",
      emptyHint:
        "Views from your own signed-in browser are not counted. Open the site link in a private window, or send it to someone, to see traffic appear.",
      trackingSince: "Tracking since {date}",
      privacy:
        "First-party, cookie-free analytics. Bots and your own visits are excluded; visitor data is kept {days} days.",
      disabled: "Collection is paused on this deployment; past data is still shown.",
      rowLabel: "{label}: {views} views ({percent}%)",
    },
  },

  // The Assistant screen: a plain, app-only conversation over the account's
  // projects, chats and learned memories. Nothing here is part of a published
  // site or exported artifact.
  assistant: {
    title: "Zayne",
    subtitle:
      "Your account-aware assistant across projects, chats and saved memories.",
    emptyTitle: "Ask anything",
    examplesLabel: "Example prompts",
    example1: "Summarize what I worked on this week",
    example2: "What did we decide about the launch?",
    example3: "Plan my next steps from my open tasks",
    composerPlaceholder: "Message Zayne…",
    composerAria: "Message Zayne",
    composerStreaming: "Zayne is generating…",
    thinking: "Thinking…",
    stateLoading: "Opening…",
    messagesLoading: "Loading your conversation…",
    errorAuth: "Please sign in again to continue.",
    errorServer: "This service is unavailable right now. Try again.",
    errorGeneric: "Something went wrong. Try again.",
  },

  // Scheduled reminders created from the Assistant composer ("/remind ...").
  reminder: {
    set: "Reminder set for {time}: {title}. I'll notify you when it's due.",
    missingTime:
      "Tell me when — for example: /remind tomorrow 9:00 check the pricing page.",
    past: "That time has already passed. Choose a future time.",
    saveFailed:
      "The reminder may be set, but this conversation could not be saved.",
  },

  // The bell, the reminder list and the notification inbox around it.
  notifications: {
    title: "Notifications",
    open: "Open notifications",
    openUnread: "Open notifications ({count} unread)",
    close: "Close notifications",
    empty: "Nothing yet. Due reminders appear here.",
    inbox: "Inbox",
    upcoming: "Upcoming reminders",
    noUpcoming: "No reminders scheduled.",
    markAllRead: "Mark all read",
    clearRead: "Clear read",
    enableDesktop: "Enable desktop alerts",
    desktopTitle: "Desktop alerts",
    desktopHint:
      "Get a desktop alert when a reminder is due and Corez is in the background.",
    desktopBlocked: "Desktop alerts are blocked in your browser settings.",
    cancel: "Cancel reminder: {title}",
    unread: "{count} unread",
    error: "Could not load notifications.",
  },

  // Durable Activity: background work history plus memory controls. App-only.
  activity: {
    title: "Activity",
    subtitle:
      "Work Corez has run, and the memories it learned from your conversations.",
    statusRequested: "Requested",
    statusRunning: "Running",
    statusNeedsApproval: "Needs approval",
    statusCompleted: "Completed",
    statusFailed: "Failed",
    statusCanceled: "Canceled",
    loading: "Loading activity…",
    loadError: "Could not load Activity. Try again.",
    actionError: "That action did not go through. Try again.",
    workTitle: "Work",
    workEmpty: "No background work yet.",
    resume: "Resume",
    openChat: "Open chat",
    memoryTitle: "Memory",
    crossChat: "Cross-chat memory",
    crossChatHint:
      "When this is off, Zayne only uses memories from the active project.",
    memoryEmpty: "Nothing learned yet.",
    unassigned: "Unassigned",
    openSource: "Open source chat",
    memoryText: "Memory text",
    save: "Save",
    cancel: "Cancel",
    edit: "Edit",
    delete: "Delete",
    showAvatars: "Show avatars in Zayne",
  },

  sidebar: {
    collapse: "Collapse Sidebar",
    assistant: "Zayne",
    assistantTitle: "Open Zayne — ask across your work",
    activity: "Activity",
    activityTitle: "Background work and memory",
    notifications: "Notifications",
    newChat: "New Chat",
    newChatTitle: "New Chat Session",
    conversation: "Conversation",
    newConversation: "New Conversation",
    sites: "Sites",
    sitesTitle: "Published sites — open or edit them",
    pinned: "Pinned",
    collapsePinned: "Collapse pinned",
    expandPinned: "Expand pinned",
    pin: "Pin",
    unpin: "Unpin",
    projects: "Projects",
    newProject: "New Project",
    collapseProjects: "Collapse projects",
    expandProjects: "Expand projects",
    projectNamePlaceholder: "Project name",
    projectOptions: "Project options",
    optionsForProject: "Options for project {name}",
    openProject: "Open project {name}",
    renameProject: "Rename",
    deleteProject: "Delete",
    moveToProject: "Move to project",
    noProject: "No project",
    newChatInProject: "New chat in {name}",
    emptyProject: "No chats yet",
    chats: "Recents",
    collapseChats: "Collapse chats",
    expandChats: "Expand chats",
    chatOptions: "Chat options",
    optionsFor: "Options for {title}",
    openConversation: "Open conversation {title}",
    delete: "Delete",
    shareChat: "Share chat",
    openSettings: "Open settings",
    settings: "Settings",
    guest: "Guest",
    primaryNavigation: "Primary navigation",
    searchChats: "Search chats",
    searchPlaceholder: "Search your chats",
    searchEmpty: "No chats found",
    untitledChat: "Untitled chat",
    working: "Corez is working on this chat",
  },

  // Actions and status text shared by several screens (buttons, toasts).
  action: {
    copy: "Copy",
    copied: "Copied",
    close: "Close",
    cancel: "Cancel",
    save: "Save",
    retry: "Retry",
    download: "Download",
    dismiss: "Dismiss",
    open: "Open",
  },

  // Click-to-load third-party embeds (used inside chat messages).
  embed: {
    notAllowed: "This embed is not from an allowed provider, so it was not loaded.",
    cookieNotice:
      "Loading this {provider} embed would let {provider} set cookies and see your IP address. It stays blocked until you choose to load it.",
    load: "Load embed",
    alwaysAllow: "Always allow embeds",
  },

  status: {
    loading: "Loading…",
    loadingCorez: "Loading Corez…",
    sessionFailedTitle: "We couldn't check your session",
    sessionFailedBody:
      "Corez could not reach the server, so it doesn't know whether you are signed in. Nothing was lost — try again.",
  },

  error: {
    generic: "Something went wrong. Please try again.",
  },
};
