// English dictionary — chat surface: composer, message chrome, attachments,
// message actions. Add keys here when translating src/components/ChatInput.jsx,
// src/components/ChatMessage.jsx, src/components/CompactedBanner.jsx and
// src/components/DropZoneOverlay.jsx. Addressed as `chat.<key>`.
//
// Rules for every dictionary file:
//  - English values must stay byte-identical to the strings that shipped before
//    localisation, because the UI tests assert on them.
//  - Use {placeholders} for values that change; never build sentences by
//    concatenating fragments.
//  - One key per user-visible string; keep the wording stable across releases.
export default {
  // The composer: textarea, send/stop controls and the "@" command menu. The
  // file drop overlay lives here too — it is the drag target for the composer.
  composer: {
    placeholder: "Ask Corez...",
    placeholderStreaming: "Corez is generating...",
    ariaMessage: "Message Corez",
    ariaStreaming: "Corez is generating",
    attachFiles: "Attach files",
    sendMessage: "Send Message",
    imageLoading: "Image still loading...",
    stopGeneration: "Stop Generation",
    // The microphone is an icon control, so the accessible name and the
    // tooltip carry the meaning.
    dictate: "Dictate with your voice",
    dictating: "Stop dictation",
    transcribing: "Transcribing your voice…",
    commandsLabel: "Commands",
    suggestionLabel: "{label}: {description}",
    commands: {
      website: "Create a website or web page",
      game: "Create a playable game",
      research: "Deep research: multi-item web search + PDF report",
      image: "Generate an AI image or artwork",
      motion: "Create a short motion film from a brief",
      theme: "Create a custom theme or restyle the interface",
    },
    dropZone: {
      label: "Drop files here to attach",
      title: "Drop any file here",
      subtitle:
        "Attach code, images, documents, or data directly to your conversation",
      typeCode: "Code (.js, .py, .html, .css...)",
      typeImages: "Images (.png, .jpg, .svg...)",
      typeText: "Text (.md, .json, .csv...)",
      typeAny: "Any file",
    },
  },

  // Attachment chips in the composer and the attachment row on a sent message.
  attachments: {
    label: "Attached files",
    fileTitle: "{name} ({size})",
    uploading: "(uploading...)",
    loading: "(loading...)",
    remove: "Remove {name}",
    removeTitle: "Remove attachment",
  },

  // Everything the assistant message itself renders: code blocks, images,
  // email cards and the compacted-history banner.
  message: {
    attachedCodeBlock: "Attached code block ({count} lines)",
    code: {
      openPreview: "Open preview",
      openCanvasPreview: "Open Canvas Preview",
      runLive: "Run app live in preview canvas",
      revise: "Revise",
      reviseTitle: "Ask AI to revise this code",
      copyTitle: "Copy code",
      // One-click save of a generated research report, without opening the
      // preview first.
      downloadPdf: "Download PDF",
      downloadPdfTitle: "Save this research report as a PDF",
    },
    image: {
      viewFullscreen: "View fullscreen",
      viewFullscreenAria: "View fullscreen: {alt}",
      imageFallback: "image",
      fullscreen: "Fullscreen",
      fullscreenPreview: "Fullscreen Image Preview",
      generatedImage: "Generated Image",
      copy: "Copy image",
      copyImage: "Copy Image",
      copied: "Copied Image",
      copiedToClipboard: "Image copied to clipboard",
      copyToClipboard: "Copy image to clipboard",
      download: "Download image",
      exitFullscreen: "Exit fullscreen",
      exitFullscreenTitle: "Exit fullscreen (Esc)",
      exitFullscreenLabel: "Exit Fullscreen",
    },
    email: {
      edit: "Edit email",
      editAction: "Edit",
      cancelEditing: "Cancel editing",
      save: "Save email",
      copy: "Copy email",
      copied: "Email copied",
      recipients: "Recipients",
      subject: "Subject",
      subjectPlaceholder: "Email subject",
      message: "Message",
    },
    theme: {
      cardLabel: "Theme proposal",
      paletteLabel: "Theme colors",
      swatch: {
        background: "Background color",
        surface: "Surface color",
        text: "Text color",
        muted: "Muted text color",
        border: "Border color",
      },
      slots: "{used} of {max} custom-theme slots used",
      option: {
        palette: "Colors only",
        paletteDescription: "Recolor the interface with the proposed palette.",
        backgrounds: "Colors + backgrounds",
        backgroundsDescription:
          "Apply the palette and the generated desktop and mobile artwork.",
      },
      applyPalette: "Use colors only",
      applyBackgrounds: "Use colors + backgrounds",
      applying: "Applying…",
      applied: "Applied",
      discardedOption: "Discarded",
      discard: "Discard proposal",
      discarded: "Proposal discarded.",
      expired: "This theme proposal has expired. Ask for a new one with @theme.",
      error: "Couldn't apply this theme. Please try again.",
      limit:
        "You already have {max} custom themes. Delete one in Settings to make room.",
      openSettings: "Open Settings",
      backgroundsUnavailable: "Backgrounds aren't available for this proposal.",
      previewDesktop: "Desktop background preview",
      previewMobile: "Mobile background preview",
      reason: {
        imageBudget: "The image budget for this proposal was used up.",
        usageUnavailable: "Image usage is unavailable right now.",
        generationFailed: "The background images couldn't be generated.",
      },
    },
    compacted: {
      badge: "Compacted {count} messages",
      summaryLine: "{count} earlier messages summarized",
      collapse: "Collapse",
      showFullHistory: "Show full history",
      inSessionOnly: "(in-session only — refresh may lose older content)",
      retrievable: "(retrievable)",
    },
  },

  // The response action bar under an assistant message.
  actions: {
    label: "Message actions",
    copyResponse: "Copy response",
    responseCopied: "Response copied",
    rateResponse: "Rate response",
    changeRating: "Change rating",
    rateThisResponse: "Rate this response",
    goodResponse: "Good response",
    badResponse: "Bad response",
    goodResponseChange: "Good response (click to change)",
    badResponseChange: "Bad response (click to change)",
    shareResponse: "Share response",
    shareTitle: "COREZ AI Response",
  },

  // Public conversation links created from the sidebar.
  share: {
    title: "Share this chat",
    description:
      "Create a read-only public link to this conversation. Anyone with the link can read it.",
    warning:
      "This link includes the whole conversation. Don't share chats with private information.",
    create: "Create public link",
    creating: "Creating link…",
    linkLabel: "Public link",
    copy: "Copy link",
    copied: "Link copied",
    copyFailed: "Couldn't copy the link. Select it and copy manually.",
    send: "Share",
    open: "Open link",
    stop: "Stop sharing",
    stopping: "Stopping…",
    snapshot:
      "The link captures this chat as it is now. New messages won't appear in it.",
    sharedLabel: "Shared conversation",
    readOnly: "Read-only",
    messages: "{count} messages",
    unavailable: "This shared chat is unavailable",
    unavailableHint:
      "The link may have been stopped, or it never existed.",
    back: "Go to COREZ",
    footer: "Shared from COREZ",
    error: "Could not update sharing. Try again.",
  },
};
