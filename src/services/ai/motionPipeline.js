/**
 * @motion — a creative, deterministic motion-film director for Corez.
 *
 * The command runs on the client with no AI round-trip, so it is fast and
 * repeatable. A brief becomes a creative direction (one of eight art worlds),
 * a palette, a short script, a beat-snapped scene plan, and a self-contained
 * canvas film with a generated soundtrack. The preview canvas plays it and the
 * in-film "Export .webm" control records video + audio with MediaRecorder.
 *
 * Determinism: the same brief produces the same film, so a re-export matches
 * the preview exactly.
 */

const WORLDS = {
  noir: {
    id: "noir",
    label: "Noir Editorial",
    theme: "dark",
    palette: {
      bg: "#080807",
      bg2: "#161310",
      ink: "#f2ede3",
      muted: "#9b9487",
      line: "rgba(242,237,227,0.14)",
      accent: "#c8a76b",
      accentInk: "#0a0908",
      secondary: "#f2ede3",
      panel: "rgba(255,255,255,0.035)",
      glow: "rgba(200,167,107,0.15)",
    },
    display: "serif",
    body: "sans",
    case: "upper",
    anchor: "left",
    frame: true,
    transition: { type: "fade", duration: 0.5 },
    decor: "noir",
    sound: "sparse",
    fallbackTitle: "AFTER DARK",
    statement: "Light. Grain. Silence.",
    tags: ["monochrome", "minimal", "luxury", "premium", "elegant", "cinematic", "film", "noir", "watch", "fashion", "dark"],
  },
  editorial: {
    id: "editorial",
    label: "Editorial Warmth",
    theme: "light",
    palette: {
      bg: "#f0e8da",
      bg2: "#e4d6c1",
      ink: "#191512",
      muted: "#706356",
      line: "rgba(25,21,18,0.16)",
      accent: "#b4472c",
      accentInk: "#fdf8ef",
      secondary: "#191512",
      panel: "rgba(255,255,255,0.46)",
      glow: "rgba(180,71,44,0.12)",
    },
    display: "serif",
    body: "sans",
    case: "mixed",
    anchor: "left",
    frame: false,
    transition: { type: "wipe", duration: 0.55 },
    decor: "paper",
    sound: "warm",
    fallbackTitle: "THE GOOD PART",
    statement: "Made with care, frame by frame.",
    tags: ["editorial", "warm", "paper", "retro", "print", "coffee", "food", "fashion", "art"],
  },
  kinetic: {
    id: "kinetic",
    label: "Kinetic Pop",
    theme: "dark",
    palette: {
      bg: "#0a0a0b",
      bg2: "#171719",
      ink: "#f6f4ee",
      muted: "#a6a29a",
      line: "rgba(246,244,238,0.16)",
      accent: "#d8ff2f",
      accentInk: "#0a0a0b",
      secondary: "#ff5a2e",
      panel: "rgba(216,255,47,0.14)",
      glow: "rgba(216,255,47,0.18)",
    },
    display: "condensed",
    body: "sans",
    case: "upper",
    anchor: "center",
    frame: false,
    transition: { type: "cut", duration: 0 },
    decor: "blocks",
    sound: "club",
    fallbackTitle: "MOVE",
    statement: "No pauses.",
    tags: ["playful", "fun", "bold", "pop", "colorful", "vibrant", "energy", "fitness", "sport", "street"],
  },
  grid: {
    id: "grid",
    label: "Signal Grid",
    theme: "dark",
    palette: {
      bg: "#040711",
      bg2: "#0a1426",
      ink: "#e7f1ff",
      muted: "#8095b0",
      line: "rgba(120,200,255,0.18)",
      accent: "#37f2d0",
      accentInk: "#04110f",
      secondary: "#6c5cff",
      panel: "rgba(55,242,208,0.08)",
      glow: "rgba(55,242,208,0.2)",
    },
    display: "sans",
    body: "mono",
    case: "upper",
    anchor: "left",
    frame: true,
    transition: { type: "scan", duration: 0.5 },
    decor: "hud",
    sound: "arp",
    fallbackTitle: "SIGNAL",
    statement: "Less noise. More signal.",
    tags: ["neon", "cyber", "tech", "futuristic", "digital", "ai", "crypto", "gaming", "grid", "night"],
  },
  organic: {
    id: "organic",
    label: "Organic Calm",
    theme: "light",
    palette: {
      bg: "#e8e3d5",
      bg2: "#d6ddce",
      ink: "#24352c",
      muted: "#6d7a6f",
      line: "rgba(36,53,44,0.16)",
      accent: "#bf7a55",
      accentInk: "#fbf7ee",
      secondary: "#9fb3a3",
      panel: "rgba(255,255,255,0.4)",
      glow: "rgba(191,122,85,0.15)",
    },
    display: "soft",
    body: "sans",
    case: "mixed",
    anchor: "center",
    frame: false,
    transition: { type: "bloom", duration: 0.7 },
    decor: "bloom",
    sound: "ambient",
    fallbackTitle: "SLOWLY",
    statement: "Room to breathe.",
    tags: ["calm", "soft", "serene", "wellness", "organic", "natural", "skincare", "health", "light"],
  },
  brutal: {
    id: "brutal",
    label: "Brutalist Signal",
    theme: "dark",
    palette: {
      bg: "#0a0a0a",
      bg2: "#161616",
      ink: "#f3f3ef",
      muted: "#9f9f98",
      line: "rgba(243,243,239,0.18)",
      accent: "#e8ff00",
      accentInk: "#0a0a0a",
      secondary: "#ff2e2e",
      panel: "rgba(232,255,0,0.12)",
      glow: "rgba(232,255,0,0.16)",
    },
    display: "condensed",
    body: "mono",
    case: "upper",
    anchor: "left",
    frame: true,
    transition: { type: "cut", duration: 0 },
    decor: "hazard",
    sound: "industrial",
    fallbackTitle: "NO NOTES",
    statement: "Loud by design.",
    tags: ["brutal", "raw", "industrial", "hard", "street", "underground", "sport", "music"],
  },
  riso: {
    id: "riso",
    label: "Riso Print",
    theme: "light",
    palette: {
      bg: "#f4ecdc",
      bg2: "#ead9bd",
      ink: "#1c1a17",
      muted: "#74695c",
      line: "rgba(28,26,23,0.18)",
      accent: "#ff4b36",
      accentInk: "#fff7ec",
      secondary: "#2d55ff",
      panel: "rgba(255,255,255,0.38)",
      glow: "rgba(255,75,54,0.16)",
    },
    display: "sans",
    body: "mono",
    case: "mixed",
    anchor: "center",
    frame: false,
    transition: { type: "slide", duration: 0.5 },
    decor: "print",
    sound: "groove",
    fallbackTitle: "LOUD PAPER",
    statement: "Ink, paper, motion.",
    tags: ["retro", "print", "riso", "editorial", "studio", "art", "design", "culture", "food"],
  },
  chrome: {
    id: "chrome",
    label: "Chrome Future",
    theme: "dark",
    palette: {
      bg: "#080a0d",
      bg2: "#101620",
      ink: "#eaf0f7",
      muted: "#8c9aab",
      line: "rgba(214,230,250,0.16)",
      accent: "#b9cde6",
      accentInk: "#081018",
      secondary: "#ffffff",
      panel: "rgba(255,255,255,0.05)",
      glow: "rgba(185,205,230,0.18)",
    },
    display: "sans",
    body: "sans",
    case: "upper",
    anchor: "center",
    frame: false,
    transition: { type: "fade", duration: 0.6 },
    decor: "chrome",
    sound: "airy",
    fallbackTitle: "SURFACE",
    statement: "Smooth by nature.",
    tags: ["chrome", "metal", "metallic", "futuristic", "space", "auto", "luxury", "tech"],
  },
};

const WORLD_LIST = Object.values(WORLDS);

const FONTS = {
  serif: '"Didot", "Bodoni MT", "Playfair Display", Georgia, "Times New Roman", serif',
  sans: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  condensed: '"Arial Narrow", "Helvetica Neue", Helvetica, Arial, sans-serif',
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  soft: '"Avenir Next", "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
};

const STOPWORDS = new Set(
  `a an the and or but for with without of to in on at by from into over under
   make create generate build design render produce show me my our your their
   film films video videos motion clip clips reel reels promo teaser launch ad
   vertical portrait landscape square wide narrow second seconds sec secs s
   minute minutes min mins bpm ratio aspect monochrome black white dark light
   colour color colourless no silent mute muted soundtrack music audio sound
   using use about as it is are be this that these those we you they i
   new fresh modern beautiful stunning cool awesome sick fire`
    .split(/\s+/)
    .filter(Boolean),
);

const GENERIC_WORDS = new Set(
  `brand brands cinematic teaser launch loop promo campaign commercial spot
   film films video videos motion clip clips ad ads app apps website product
   company startup called named project piece business service platform
   experience content story idea`
    .split(/\s+/)
    .filter(Boolean),
);

const GENERIC_SUBJECTS = new Set([
  "tech", "product", "app", "startup", "brand", "company", "business",
  "service", "platform", "studio", "agency", "project", "idea", "film",
  "video", "teaser", "launch", "website", "experience", "content",
]);

const CATEGORIES = [
  {
    id: "watch",
    subject: "watch",
    re: /\b(watch|watches|watchmaking|timepieces?|horology|chronograph)\b/i,
    tagline: "Time, well kept.",
    statement: "Seconds, considered.",
    words: ["TIME", "PRECISION", "CRAFT"],
  },
  {
    id: "coffee",
    subject: "coffee",
    re: /\b(coffee|espresso|caf[eé]|roastery|roaster|roast|barista|latte)\b/i,
    tagline: "Coffee, poured slow.",
    statement: "Roast. Ritual. Repeat.",
    words: ["RITUAL", "ROAST", "WARMTH"],
  },
  {
    id: "bakery",
    subject: "bakery",
    re: /\b(bakeries|bakery|baker|bread|pastry|pastries|croissant|patisserie|sourdough)\b/i,
    tagline: "Baked, still warm.",
    statement: "Flour. Heat. Patience.",
    words: ["CRUST", "WARMTH", "SHARE"],
  },
  {
    id: "food",
    subject: "food",
    re: /\b(restaurants?|food|chef|kitchen|menu|dining|cuisine|pizza|sushi|burger|ramen|dessert)\b/i,
    tagline: "Made to be shared.",
    statement: "Salt. Fire. Table.",
    words: ["FLAVOUR", "FIRE", "TABLE"],
  },
  {
    id: "beauty",
    subject: "skincare",
    re: /\b(skincare|skin care|beauty|cosmetics?|serum|fragrance|perfume|spa|makeup|wellness)\b/i,
    tagline: "A softer kind of care.",
    statement: "Care, in every layer.",
    words: ["GLOW", "RITUAL", "SOFTNESS"],
  },
  {
    id: "luxury",
    subject: "luxury",
    re: /\b(luxury|couture|jewel(?:ry|lery)|prestige|atelier|haute)\b/i,
    tagline: "Made for the long view.",
    statement: "Time, well spent.",
    words: ["CRAFT", "TIME", "DETAIL"],
  },
  {
    id: "fashion",
    subject: "fashion",
    re: /\b(fashion|clothing|apparel|collection|runway|streetwear|sneakers?|shoes?|accessor(?:y|ies)|garment)\b/i,
    tagline: "Cut for the moment.",
    statement: "Form follows feeling.",
    words: ["FORM", "TEXTURE", "MOTION"],
  },
  {
    id: "fitness",
    subject: "fitness",
    re: /\b(fitness|gym|workout|training|athletic|sport|running|runner|cycle|cycling|yoga|pilates|strength)\b/i,
    tagline: "Built for the next rep.",
    statement: "No pauses. No shortcuts.",
    words: ["STRENGTH", "PACE", "ENERGY"],
  },
  {
    id: "wedding",
    subject: "wedding",
    re: /\b(wedding|bride|groom|engagement|marriage|vows?)\b/i,
    tagline: "A day to keep.",
    statement: "Vows. Light. Dance.",
    words: ["VOWS", "LIGHT", "DANCE"],
  },
  {
    id: "pet",
    subject: "pet",
    re: /\b(dogs?|cats?|pets?|puppy|kitten|animal)\b/i,
    tagline: "A little chaos, a lot of love.",
    statement: "Paws. Play. Repeat.",
    words: ["PLAY", "JOY", "LOYALTY"],
  },
  {
    id: "environment",
    subject: "climate",
    re: /\b(climate|environment|sustainab\w*|planet|ocean|conservation|renewable|earth)\b/i,
    tagline: "A different weather.",
    statement: "Earth. Air. Future.",
    words: ["EARTH", "AIR", "FUTURE"],
  },
  {
    id: "travel",
    subject: "travel",
    re: /\b(travel|hotel|resort|airline|destination|tourism|journey|flight|island|getaway)\b/i,
    tagline: "Go further, slower.",
    statement: "Distance. Light. Return.",
    words: ["DISTANCE", "LIGHT", "ESCAPE"],
  },
  {
    id: "music",
    subject: "music",
    re: /\b(music|album|song|artist|band|festival|concert|dj|record label|tour)\b/i,
    tagline: "Turn it up.",
    statement: "Sound you can see.",
    words: ["RHYTHM", "SOUND", "NIGHT"],
  },
  {
    id: "gaming",
    subject: "gaming",
    re: /\b(games?|gaming|esports?|arcade|console|player|game studio)\b/i,
    tagline: "Press start.",
    statement: "One more world.",
    words: ["PLAY", "WORLDS", "SPEED"],
  },
  {
    id: "tech",
    subject: "tech",
    re: /\b(apps?|software|saas|startups?|platforms?|tech|ai|artificial intelligence|crypto|blockchain|fintech|digital|cloud|devices?|hardware)\b/i,
    tagline: "A clearer signal.",
    statement: "Less noise. More signal.",
    words: ["SIGNAL", "SPEED", "CLARITY"],
  },
  {
    id: "finance",
    subject: "finance",
    re: /\b(finance|financial|bank|banking|invest(?:ment|ing)?|fund|capital|wealth|accounting|insurance|trading)\b/i,
    tagline: "Clarity, on the record.",
    statement: "Trust, built quietly.",
    words: ["TRUST", "GROWTH", "CLARITY"],
  },
  {
    id: "auto",
    subject: "auto",
    re: /\b(cars?|auto|automotive|vehicle|motorcycle|motorbike|supercar|electric vehicle|ev)\b/i,
    tagline: "Engineered to move.",
    statement: "Line. Torque. Light.",
    words: ["ENGINE", "LINE", "MOTION"],
  },
  {
    id: "architecture",
    subject: "architecture",
    re: /\b(real estate|property|architecture|interiors?|homes?|apartments?|villas?|developer|housing)\b/i,
    tagline: "Room to become.",
    statement: "Space, in daylight.",
    words: ["SPACE", "LIGHT", "HOME"],
  },
  {
    id: "education",
    subject: "education",
    re: /\b(education|school|course|learning|academy|university|student|tutor|bootcamp)\b/i,
    tagline: "Stay curious.",
    statement: "A better question.",
    words: ["CURIOSITY", "FOCUS", "GROWTH"],
  },
  {
    id: "health",
    subject: "health",
    re: /\b(health|clinic|medical|therapy|dental|hospital|mental health|care)\b/i,
    tagline: "A calmer way forward.",
    statement: "Breathe. Begin again.",
    words: ["BALANCE", "CARE", "CALM"],
  },
  {
    id: "charity",
    subject: "charity",
    re: /\b(charity|nonprofit|non-profit|foundation|ngo|donation|volunteer|social impact)\b/i,
    tagline: "Change starts small.",
    statement: "Small acts. Real change.",
    words: ["HOPE", "ACTION", "CHANGE"],
  },
  {
    id: "event",
    subject: "event",
    re: /\b(events?|conference|summit|expo|showcase|meetup|launch party)\b/i,
    tagline: "Be in the room.",
    statement: "One night. One signal.",
    words: ["GATHER", "MOMENT", "SIGNAL"],
  },
  {
    id: "studio",
    subject: "studio",
    re: /\b(agenc(?:y|ies)|studios?|design|branding|creative|portfolio|freelance)\b/i,
    tagline: "Ideas, in motion.",
    statement: "Think. Make. Repeat.",
    words: ["IDEAS", "CRAFT", "MOTION"],
  },
];

const CATEGORY_WORLDS = {
  watch: ["noir", "chrome", "editorial"],
  coffee: ["editorial", "riso", "noir"],
  bakery: ["editorial", "riso", "organic"],
  food: ["editorial", "riso", "kinetic"],
  beauty: ["organic", "editorial", "chrome"],
  luxury: ["noir", "chrome", "editorial"],
  fashion: ["noir", "editorial", "riso"],
  fitness: ["kinetic", "brutal", "grid"],
  travel: ["editorial", "organic", "chrome"],
  music: ["kinetic", "brutal", "riso"],
  gaming: ["grid", "kinetic", "brutal"],
  tech: ["grid", "chrome", "kinetic"],
  finance: ["noir", "editorial", "chrome"],
  auto: ["chrome", "noir", "grid"],
  architecture: ["editorial", "noir", "chrome"],
  education: ["organic", "editorial", "riso"],
  health: ["organic", "editorial", "chrome"],
  charity: ["organic", "editorial", "riso"],
  event: ["kinetic", "riso", "grid"],
  studio: ["riso", "editorial", "brutal"],
  wedding: ["editorial", "noir", "riso"],
  pet: ["kinetic", "organic", "editorial"],
  environment: ["organic", "editorial", "noir"],
};

const TONE_WEIGHTS = {
  monochrome: { noir: 5, brutal: 2, editorial: 2 },
  minimal: { editorial: 4, noir: 3 },
  minimalist: { editorial: 4, noir: 3 },
  luxury: { noir: 4, chrome: 3, editorial: 2 },
  premium: { noir: 4, chrome: 3 },
  elegant: { noir: 3, editorial: 3 },
  cinematic: { noir: 4, chrome: 2 },
  playful: { kinetic: 5, riso: 4 },
  fun: { kinetic: 4, riso: 3 },
  bold: { kinetic: 4, brutal: 4 },
  pop: { kinetic: 4, riso: 4 },
  colorful: { kinetic: 4, riso: 4 },
  colourful: { kinetic: 4, riso: 4 },
  vibrant: { kinetic: 4, riso: 3 },
  neon: { grid: 5, chrome: 2 },
  cyber: { grid: 5, chrome: 3 },
  tech: { grid: 4, chrome: 3 },
  futuristic: { grid: 4, chrome: 4 },
  digital: { grid: 4, chrome: 2 },
  ai: { grid: 4, chrome: 2 },
  calm: { organic: 5, editorial: 2 },
  soft: { organic: 4, editorial: 2 },
  serene: { organic: 4, editorial: 2 },
  organic: { organic: 5, editorial: 3 },
  natural: { organic: 5, editorial: 2 },
  wellness: { organic: 5, editorial: 2 },
  retro: { riso: 4, editorial: 4 },
  vintage: { riso: 4, editorial: 3 },
  print: { riso: 4, editorial: 3 },
  editorial: { editorial: 5, riso: 2 },
  art: { riso: 3, editorial: 3 },
  studio: { riso: 4, editorial: 3 },
  brutal: { brutal: 5, kinetic: 2 },
  brutalist: { brutal: 5, kinetic: 2 },
  raw: { brutal: 4, kinetic: 2 },
  industrial: { brutal: 5, grid: 2 },
  street: { brutal: 4, kinetic: 3 },
  underground: { brutal: 4, grid: 2 },
  chrome: { chrome: 5, noir: 2 },
  metal: { chrome: 5, noir: 2 },
  metallic: { chrome: 5, noir: 2 },
  space: { chrome: 4, grid: 3 },
  warm: { editorial: 4, riso: 2 },
  cozy: { editorial: 4, organic: 2 },
  light: { editorial: 3, organic: 3 },
  bright: { editorial: 3, kinetic: 2 },
  dark: { noir: 3, grid: 2, brutal: 2 },
  night: { noir: 3, grid: 2 },
  gritty: { brutal: 4, noir: 2 },
  electric: { kinetic: 4, grid: 4 },
};

const COLOR_WORDS = {
  gold: "#c9a96a",
  amber: "#d9a441",
  blue: "#2f5bff",
  cobalt: "#234bd3",
  green: "#3f8f5f",
  emerald: "#1f9d6b",
  red: "#d9432f",
  crimson: "#b81f3c",
  pink: "#ff8fb1",
  magenta: "#e044a8",
  purple: "#7b5cff",
  violet: "#7b5cff",
  lavender: "#b7a6ff",
  orange: "#ff6a2c",
  coral: "#ff6f5e",
  teal: "#28b5a7",
  cyan: "#2fe0d0",
  yellow: "#e8d43c",
  lime: "#c6f135",
  ivory: "#efe6d2",
  cream: "#eadfc8",
  sand: "#d8c3a5",
  silver: "#c6d2de",
  copper: "#b87345",
};

const ROOT_NOTES = {
  sparse: 55,
  warm: 65.41,
  club: 49,
  arp: 55,
  ambient: 73.42,
  industrial: 41.2,
  groove: 58.27,
  airy: 82.41,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hashString(text) {
  let hash = 2166136261;
  const source = String(text || "");
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hash01(text) {
  return hashString(text) / 4294967295;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanBrief(brief) {
  return String(brief || "")
    .replace(/\s+/g, " ")
    .replace(/^["'""]+|["'""]+$/g, "")
    .trim();
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/(^|[\s'-])([a-z])/g, (_, lead, char) => lead + char.toUpperCase());
}

function displayCase(value) {
  const source = String(value || "").trim();
  if (!source) return "";
  if (/^[A-Z0-9&'.-]+$/.test(source) && source.length > 3) {
    return titleCase(source);
  }
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "").trim();
  const full =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;
  const number = parseInt(full, 16);
  if (!Number.isFinite(number)) return { r: 255, g: 255, b: 255 };
  return {
    r: (number >> 16) & 255,
    g: (number >> 8) & 255,
    b: number & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function contrastInk(hex) {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? "#0b0a08" : "#fbf8f1";
}

function detectCategory(brief) {
  let best = null;
  let bestScore = 0;
  for (const category of CATEGORIES) {
    const matches = brief.match(category.re);
    if (!matches) continue;
    const score = matches.length;
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  return best;
}

function detectSignals(brief) {
  const signals = new Set();
  const lower = brief.toLowerCase();
  for (const key of Object.keys(TONE_WEIGHTS)) {
    const pattern = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (pattern.test(lower)) signals.add(key);
  }
  return signals;
}

function detectThemePreference(brief, signals) {
  if (signals.has("light") || /\b(cream|ivory|paper|white)\b/i.test(brief)) {
    return "light";
  }
  if (signals.has("dark") || /\b(black|night|midnight|noir)\b/i.test(brief)) {
    return "dark";
  }
  return null;
}

function detectColor(brief) {
  for (const key of Object.keys(COLOR_WORDS)) {
    if (new RegExp(`\\b${key}\\b`, "i").test(brief)) return key;
  }
  return null;
}

function extractBrand(brief) {
  const named = brief.match(
    /\b(?:called|named)\s+["'""]?([A-Za-z][A-Za-z0-9&'.-]{1,24})/i,
  );
  if (named) return named[1];

  const proper = brief.match(/\b(?:for|by|from)\s+([A-Z][A-Za-z0-9&'.-]{1,24})\b/);
  if (proper && !STOPWORDS.has(proper[1].toLowerCase())) return proper[1];

  const acronym = brief.match(/\b([A-Z]{2,10})\b/);
  const nonBrands = new Set([
    "BPM", "SEC", "SECS", "FPS", "AI", "TV", "USA", "UK", "UAE", "HD", "UHD",
    "API", "URL", "RGB", "CMYK", "CTA", "SEO", "SaaS", "OK", "FAQ",
  ]);
  if (acronym && !nonBrands.has(acronym[1]) && !STOPWORDS.has(acronym[1].toLowerCase())) {
    return acronym[1];
  }

  return "";
}

function extractSubject(brief) {
  const match = brief.match(
    /\b(?:for|about|of|on)\s+(?:a|an|the|my|our|your|their)?\s*([a-z][a-z' -]{1,48})/i,
  );
  if (!match) return "";
  const words = match[1]
    .toLowerCase()
    .replace(/[,.;:!?].*$/, "")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word) && !GENERIC_WORDS.has(word));
  while (words.length && GENERIC_WORDS.has(words[words.length - 1])) words.pop();
  return words.slice(0, 2).join(" ").trim();
}

function chooseWorld(brief, category, signals, themePreference, seed) {
  const scores = {};
  for (const world of WORLD_LIST) scores[world.id] = 0.001;

  const affinity = category ? CATEGORY_WORLDS[category.id] || [] : [];
  affinity.forEach((id, index) => {
    if (scores[id] !== undefined) scores[id] += 3 - index;
  });

  for (const signal of signals) {
    const weights = TONE_WEIGHTS[signal];
    if (!weights) continue;
    for (const [id, value] of Object.entries(weights)) {
      if (scores[id] !== undefined) scores[id] += value;
    }
  }

  if (themePreference) {
    for (const world of WORLD_LIST) {
      scores[world.id] += world.theme === themePreference ? 2.4 : -3;
    }
  }

  for (const world of WORLD_LIST) {
    scores[world.id] += hash01(`${seed}|${world.id}`) * 0.9;
  }

  let selected = WORLD_LIST[0];
  let top = -Infinity;
  for (const world of WORLD_LIST) {
    if (scores[world.id] > top) {
      top = scores[world.id];
      selected = world;
    }
  }
  return selected;
}

function paletteFor(world, brief, signals) {
  const palette = { ...world.palette };
  const colorKey = detectColor(brief);
  if (signals.has("monochrome")) {
    palette.accent = world.theme === "dark" ? "#d8d2c4" : "#2a251f";
    palette.accentInk = world.theme === "dark" ? "#0b0a08" : "#f7f2e8";
    palette.glow = rgba(palette.accent, 0.18);
  } else if (colorKey) {
    palette.accent = COLOR_WORDS[colorKey];
    palette.accentInk = contrastInk(palette.accent);
    palette.glow = rgba(palette.accent, world.theme === "dark" ? 0.2 : 0.14);
  }
  if (!palette.secondary) palette.secondary = palette.accent;
  return palette;
}

function taglineFor(world, brand, category, subject) {
  if (brand) {
    if (
      category &&
      ["noir", "editorial", "organic", "chrome", "riso"].includes(world.id)
    ) {
      return `${brand} — ${category.tagline.replace(/^[A-Z]/, (char) => char.toLowerCase())}`;
    }
    switch (world.id) {
      case "noir":
        return `${brand}, in the long view.`;
      case "editorial":
        return `${brand}, considered.`;
      case "kinetic":
        return `${brand} doesn't wait.`;
      case "grid":
        return `${brand} // signal locked.`;
      case "organic":
        return `A softer side of ${brand}.`;
      case "brutal":
        return `${brand}. No notes.`;
      case "riso":
        return `${brand}, printed loud.`;
      case "chrome":
        return `${brand}, engineered.`;
      default:
        return `${brand}, in motion.`;
    }
  }
  if (category) return category.tagline;
  if (subject) return `${displayCase(subject)}, in motion.`;
  switch (world.id) {
    case "noir":
      return "A study in light and grain.";
    case "editorial":
      return "The small things, considered.";
    case "kinetic":
      return "Cut to the beat.";
    case "grid":
      return "A signal in the noise.";
    case "organic":
      return "A softer kind of motion.";
    case "brutal":
      return "Loud by design.";
    case "riso":
      return "Printed in motion.";
    case "chrome":
      return "Smooth by nature.";
    default:
      return "Made to move.";
  }
}

function statementFor(world, category) {
  if (category) return category.statement;
  return world.statement;
}

function buildKeywords(category, brief, headlineWords) {
  const words = [];
  const push = (word) => {
    const value = String(word || "").toUpperCase().replace(/[^A-Z0-9'&-]/g, "");
    if (!value || value.length < 3) return;
    if (headlineWords.includes(value)) return;
    if (!words.includes(value)) words.push(value);
  };

  if (category) category.words.forEach(push);

  const candidates = brief
    .toUpperCase()
    .replace(/[^A-Z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter(
      (word) =>
        word.length > 3 &&
        !/\d/.test(word) &&
        !/^\d+$/.test(word) &&
        !STOPWORDS.has(word.toLowerCase()) &&
        !GENERIC_WORDS.has(word.toLowerCase()) &&
        !Object.prototype.hasOwnProperty.call(TONE_WEIGHTS, word.toLowerCase()),
    );
  candidates.slice(0, 3).forEach(push);

  const fallback = ["FORM", "RHYTHM", "LIGHT", "MOTION", "SIGNAL"];
  for (const word of fallback) {
    if (words.length >= 3) break;
    push(word);
  }
  return words.slice(0, 3);
}

function buildScenes(duration, bpm, kinds) {
  const beat = 60 / bpm;
  const totalBeats = duration / beat;
  const weights = {
    hook: 1.25,
    statement: 1.05,
    words: 1.12,
    detail: 0.86,
    outro: 0.95,
  };
  const totalWeight = kinds.reduce((sum, kind) => sum + weights[kind], 0);
  const shares = kinds.map((kind) => (weights[kind] / totalWeight) * totalBeats);
  const minimum = totalBeats < kinds.length * 3 ? 2 : 3;
  const beats = shares.map((share) => Math.max(minimum, Math.round(share)));

  let sum = beats.reduce((total, value) => total + value, 0);
  const target = Math.max(kinds.length * minimum, Math.floor(totalBeats));
  let guard = 0;
  while (sum !== target && guard < 100) {
    guard += 1;
    let index;
    if (sum > target) {
      index = beats.indexOf(Math.max(...beats));
      if (beats[index] <= minimum) break;
      beats[index] -= 1;
      sum -= 1;
    } else {
      index = beats.indexOf(Math.min(...beats));
      beats[index] += 1;
      sum += 1;
    }
  }

  const labels = {
    hook: "OPEN",
    statement: "IDEA",
    words: "WORDS",
    detail: "FORMAT",
    outro: "END",
  };

  let cursor = 0;
  return kinds.map((kind, index) => {
    const start = cursor * beat;
    cursor += beats[index];
    const isLast = index === kinds.length - 1;
    const end = isLast ? duration : Math.min(duration, cursor * beat);
    return {
      id: kind,
      kind,
      index,
      label: labels[kind],
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
    };
  });
}

/**
 * Turn a free-form brief into a complete, deterministic film plan.
 */
export function buildMotionPlan(brief) {
  const clean = cleanBrief(brief);
  const seed = hashString(clean);
  const studyNo = String((seed % 89) + 10).padStart(2, "0");

  const durationMatch = clean.match(
    /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b|(\d+(?:\.\d+)?)\s*[- ]\s*(?:seconds?|secs?)\b/i,
  );
  const durationValue = Number(durationMatch?.[1] || durationMatch?.[2] || 12);
  const duration = clamp(Math.round(durationValue || 12), 6, 20);

  const bpmMatch = clean.match(/(\d{2,3})\s*bpm\b/i);
  const bpm = clamp(Number(bpmMatch?.[1] || 120) || 120, 80, 160);

  const portrait = /(9\s*:\s*16|vertical|portrait|reels?|tiktok|shorts?)/i.test(clean);
  const ratio = portrait ? "9:16" : "16:9";

  const category = detectCategory(clean);
  const signals = detectSignals(clean);
  const themePreference = detectThemePreference(clean, signals);
  const world = chooseWorld(clean, category, signals, themePreference, seed);
  const palette = paletteFor(world, clean, signals);

  const brand = extractBrand(clean);
  let subject = extractSubject(clean) || (category ? category.subject : "");
  if (brand && subject) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    subject = subject.replace(new RegExp(`\\b${escaped}\\b`, "i"), "").replace(/\s+/g, " ").trim();
  }
  if (subject && GENERIC_SUBJECTS.has(subject.toLowerCase())) subject = "";

  const headline = (brand || subject || world.fallbackTitle)
    .toUpperCase()
    .replace(/\.$/, "");
  const displayTitle = brand || (subject ? displayCase(subject) : displayCase(world.fallbackTitle));
  const title = `${headline}.`;

  const headlineWords = headline.split(/[^A-Z0-9'&-]+/).filter(Boolean);
  const keywords = buildKeywords(category, clean, headlineWords);
  const tagline = taglineFor(world, brand, category, subject);
  const statement = statementFor(world, category);

  const kinds =
    duration <= 8
      ? ["hook", "statement", "outro"]
      : duration <= 16
        ? ["hook", "statement", "words", "outro"]
        : ["hook", "statement", "words", "detail", "outro"];
  const scenes = buildScenes(duration, bpm, kinds);

  const specs = [
    { label: "FORMAT", value: ratio },
    { label: "PACE", value: `${bpm} BPM` },
    { label: "LENGTH", value: `${duration} SEC` },
    { label: "CUT", value: studyNo },
  ];

  return {
    version: 2,
    title,
    displayTitle,
    headline,
    brand: brand || "",
    subject: subject || "",
    category: category ? category.id : "",
    tagline,
    statement,
    closing: tagline,
    credit: "",
    keywords,
    specs,
    duration,
    bpm,
    ratio,
    studyNo,
    seed,
    createdAt: new Date().toISOString().slice(0, 10),
    brief: clean,
    note: "Generated score · Export video with sound from the preview.",
    world: {
      id: world.id,
      label: world.label,
      theme: world.theme,
      decor: world.decor,
      sound: world.sound,
      frame: world.frame,
      case: world.case,
      anchor: world.anchor,
    },
    palette,
    type: {
      display: world.display,
      body: world.body,
      mono: "mono",
      case: world.case,
      anchor: world.anchor,
    },
    transition: world.transition,
    soundtrack: {
      mood: world.sound,
      root: ROOT_NOTES[world.sound] || 65.41,
      bpm,
      mode: "generated",
    },
    scenes,
  };
}

/**
 * Build the self-contained composition. No external assets, no network.
 */
export function buildMotionHtml(plan) {
  const planJson = JSON.stringify(plan).replace(/</g, "\\u003c");
  const palette = plan.palette;
  const world = plan.world;
  const title = escapeHtml(plan.title);
  const description = escapeHtml(`${plan.displayTitle} — ${plan.tagline}`);
  const ariaLabel = escapeHtml(
    `${plan.displayTitle}. ${plan.tagline} A ${plan.duration}-second motion film in ${world.label}.`,
  );
  const transcript = [
    `<h1>${escapeHtml(plan.title)}</h1>`,
    `<p>${escapeHtml(plan.tagline)}</p>`,
    `<p>${escapeHtml(plan.statement)}</p>`,
    `<ul>${plan.keywords.map((word) => `<li>${escapeHtml(word)}</li>`).join("")}</ul>`,
    `<p>${escapeHtml(plan.closing)}${plan.credit ? ` · ${escapeHtml(plan.credit)}` : ""}</p>`,
  ].join("\n      ");

  return String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${palette.bg}">
<meta name="description" content="${description}">
<title>${title} — motion film</title>
<style>
  :root {
    color-scheme: ${world.theme === "dark" ? "dark" : "light"};
    --bg: ${palette.bg};
    --bg2: ${palette.bg2};
    --ink: ${palette.ink};
    --muted: ${palette.muted};
    --line: ${palette.line};
    --accent: ${palette.accent};
    --accent-ink: ${palette.accentInk};
    --accent2: ${palette.secondary};
    --panel: ${palette.panel};
    --glow: ${palette.glow};
    --display: ${FONTS[plan.type.display]};
    --body: ${FONTS[plan.type.body]};
    --mono: ${FONTS.mono};
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    overflow: hidden;
    background: radial-gradient(130% 100% at 50% 0%, var(--bg2), var(--bg) 62%);
    color: var(--ink);
    font-family: var(--body);
    -webkit-font-smoothing: antialiased;
  }
  #shell {
    height: 100%;
    padding: clamp(8px, 1.3vw, 16px);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  #stage {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  canvas {
    display: block;
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    border-radius: 3px;
    background: var(--bg);
    box-shadow: 0 30px 90px rgba(0, 0, 0, 0.42);
    cursor: pointer;
  }
  body[data-theme="light"] canvas { box-shadow: 0 24px 70px rgba(60, 42, 22, 0.2); }
  canvas:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  #bar {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    color: var(--muted);
    font: 11px/1.2 var(--mono);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  #transport { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  button {
    appearance: none;
    min-height: 30px;
    padding: 6px 11px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    cursor: pointer;
    transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
  }
  button:hover { border-color: var(--ink); background: var(--panel); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  button:disabled { opacity: 0.45; cursor: default; }
  #play { min-width: 68px; }
  #export { border-color: var(--accent); }
  #export:hover { background: var(--accent); color: var(--accent-ink); }
  #sound[aria-pressed="true"] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  #clock { display: flex; gap: 6px; padding: 0 2px; color: var(--muted); }
  #clock .slash { opacity: 0.45; }
  #status { margin-left: auto; min-height: 1em; text-align: right; color: var(--muted); }
  #progress { flex: 1 1 100%; padding: 0 0 2px; cursor: pointer; }
  #track { height: 2px; border-radius: 999px; background: var(--line); overflow: hidden; }
  #fill { height: 100%; width: 0; border-radius: 999px; background: var(--accent); }
  #progress:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @media (max-width: 640px) {
    #shell { padding: 8px; gap: 7px; }
    #bar { font-size: 9px; gap: 6px; }
    button { min-height: 28px; padding: 5px 8px; }
    #status { width: 100%; margin-left: 0; text-align: left; }
  }
  @media (prefers-reduced-motion: reduce) {
    button { transition: none; }
  }
</style>
</head>
<body data-world="${world.id}" data-theme="${world.theme}">
<div id="shell">
  <div id="stage">
    <canvas id="c" width="1920" height="1080" role="img" aria-label="${ariaLabel}">
      ${title} — a motion film. Enable JavaScript to play the film.
    </canvas>
  </div>
  <div id="bar">
    <div id="progress" role="slider" tabindex="0" aria-label="Seek film" aria-valuemin="0" aria-valuemax="${plan.duration}" aria-valuenow="0">
      <div id="track"><div id="fill"></div></div>
    </div>
    <div id="transport">
      <button id="play" type="button" aria-label="Pause film">Pause</button>
      <div id="clock" aria-hidden="true"><span id="current">0:00</span><span class="slash">/</span><span id="total">0:00</span></div>
      <button id="restart" type="button" aria-label="Restart film">Restart</button>
      <button id="sound" type="button" aria-pressed="false" aria-label="Toggle generated soundtrack">Sound off</button>
      <button id="ratio" type="button" aria-label="Switch aspect ratio">9:16</button>
      <button id="export" type="button" aria-label="Export WebM video">Export .webm</button>
    </div>
    <span id="status" role="status" aria-live="polite"></span>
  </div>
  <div id="film-text" class="sr-only">
      ${transcript}
  </div>
</div>
<script>
(function () {
  "use strict";
  var PLAN = ${planJson};
  var canvas = document.getElementById("c");
  var ctx = canvas.getContext("2d");
  var stage = document.getElementById("stage");
  var playBtn = document.getElementById("play");
  var restartBtn = document.getElementById("restart");
  var ratioBtn = document.getElementById("ratio");
  var soundBtn = document.getElementById("sound");
  var exportBtn = document.getElementById("export");
  var statusEl = document.getElementById("status");
  var progressEl = document.getElementById("progress");
  var fillEl = document.getElementById("fill");
  var currentEl = document.getElementById("current");
  var totalEl = document.getElementById("total");

  var P = PLAN.palette;
  var WORLD = PLAN.world;
  var FONTS = {
    serif: '"Didot", "Bodoni MT", "Playfair Display", Georgia, "Times New Roman", serif',
    sans: '"Helvetica Neue", Helvetica, Arial, sans-serif',
    condensed: '"Arial Narrow", "Helvetica Neue", Helvetica, Arial, sans-serif',
    mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
    soft: '"Avenir Next", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
  };

  var ratio = PLAN.ratio;
  var W = 0;
  var H = 0;
  var playing = true;
  var elapsed = 0;
  var lastTime = 0;
  var dirty = true;
  var posterMode = false;
  var exporting = false;
  var soundOn = false;
  var soundBusy = false;
  var audio = {
    ctx: null,
    gain: null,
    stream: null,
    buffer: null,
    bufferPromise: null,
    source: null
  };
  var bgGradient = null;
  var vignetteGradient = null;
  var grainPattern = null;
  var scanPattern = null;
  var hazardPattern = null;
  var dotPattern = null;
  var statusTimer = 0;

  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
  function clamp01(value) { return clamp(value, 0, 1); }
  function seg(t, start, end) { return clamp01((t - start) / (end - start)); }
  function easeOutCubic(value) { value = clamp01(value); return 1 - Math.pow(1 - value, 3); }
  function easeOutBack(value) {
    value = clamp01(value);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
  }
  function hash01(n) {
    var x = Math.sin(Number(n) * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }
  function hexToRgb(hex) {
    var value = String(hex || "").replace("#", "");
    if (value.length === 3) {
      value = value.charAt(0) + value.charAt(0) + value.charAt(1) + value.charAt(1) + value.charAt(2) + value.charAt(2);
    }
    var number = parseInt(value, 16);
    if (!isFinite(number)) return { r: 255, g: 255, b: 255 };
    return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 };
  }
  function rgba(hex, alpha) {
    var c = hexToRgb(hex);
    return "rgba(" + c.r + "," + c.g + "," + c.b + "," + alpha + ")";
  }
  function displayCase(value) {
    var source = String(value || "").trim();
    if (!source) return "";
    if (/^[A-Z0-9&'.-]+$/.test(source) && source.length > 3) {
      return source.charAt(0) + source.slice(1).toLowerCase();
    }
    return source.charAt(0).toUpperCase() + source.slice(1);
  }
  function font(size, weight, family, italic) {
    return (italic ? "italic " : "") + (weight || 400) + " " + size + "px " + (FONTS[family] || FONTS.sans);
  }
  function margin() { return W * (ratio === "9:16" ? 0.085 : 0.067); }
  function portrait() { return ratio === "9:16"; }
  function measure(text, css) { ctx.font = css; return ctx.measureText(String(text)).width; }
  function wrap(text, css, maxWidth, limit) {
    var words = String(text).split(/\s+/);
    var lines = [];
    var current = "";
    for (var i = 0; i < words.length; i += 1) {
      var next = current ? current + " " + words[i] : words[i];
      if (measure(next, css) > maxWidth && current) {
        lines.push(current);
        current = words[i];
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines.slice(0, limit || 3);
  }
  function fitSize(text, maxWidth, family, weight, base, italic) {
    var size = base;
    while (size > 18 && measure(text, font(size, weight, family, italic)) > maxWidth) size -= 2;
    return size;
  }
  function fitLines(lines, maxWidth, family, weight, base, italic) {
    var size = base;
    var guard = 0;
    while (size > 18 && guard < 220) {
      guard += 1;
      var tooWide = false;
      for (var i = 0; i < lines.length; i += 1) {
        if (measure(lines[i], font(size, weight, family, italic)) > maxWidth) {
          tooWide = true;
          break;
        }
      }
      if (!tooWide) break;
      size -= 2;
    }
    return size;
  }
  function drawText(text, x, y, css, color, align, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha === undefined ? 1 : alpha;
    ctx.font = css;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(text), x, y);
    ctx.restore();
  }
  function trackedWidth(text, size, family, weight, tracking, italic) {
    var css = font(size, weight, family, italic);
    ctx.font = css;
    var width = 0;
    for (var i = 0; i < text.length; i += 1) {
      width += ctx.measureText(text.charAt(i)).width + tracking;
    }
    return Math.max(0, width - tracking);
  }
  function drawTracked(text, x, y, options) {
    var opts = options || {};
    var size = opts.size || Math.max(10, W * 0.008);
    var family = opts.family || "mono";
    var weight = opts.weight || 400;
    var tracking = opts.tracking === undefined ? size * 0.32 : opts.tracking;
    var align = opts.align || "left";
    var color = opts.color || P.muted;
    var value = String(text).toUpperCase();
    var width = trackedWidth(value, size, family, weight, tracking, false);
    var cursor = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    ctx.save();
    ctx.globalAlpha *= opts.alpha === undefined ? 1 : opts.alpha;
    ctx.font = font(size, weight, family, false);
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    for (var i = 0; i < value.length; i += 1) {
      var char = value.charAt(i);
      ctx.fillText(char, cursor, y);
      cursor += ctx.measureText(char).width + tracking;
    }
    ctx.restore();
  }
  function drawRule(x1, y1, x2, y2, progress, color, lineWidth) {
    var p = clamp01(progress);
    ctx.save();
    ctx.strokeStyle = color || P.line;
    ctx.lineWidth = lineWidth || 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p);
    ctx.stroke();
    ctx.restore();
  }
  function revealMask(text, x, y, css, size, color, progress, align, maxWidth) {
    var p = clamp01(progress);
    if (p <= 0) return;
    var width = Math.min(measure(text, css), maxWidth || W);
    var left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
    ctx.save();
    ctx.globalAlpha *= p;
    ctx.beginPath();
    ctx.rect(left - 28, y - size * 1.12, width + 56, size * 1.38);
    ctx.clip();
    ctx.font = css;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(text), x, y + size * 1.1 * (1 - p));
    ctx.restore();
  }
  function revealTrack(text, x, y, size, family, weight, color, progress, align, tracking) {
    var p = clamp01(progress);
    if (p <= 0) return;
    var track = (tracking || 0) + (1 - easeOutCubic(p)) * size * 0.42;
    drawTracked(text, x, y, {
      size: size,
      family: family,
      weight: weight,
      color: color,
      tracking: track,
      align: align,
      alpha: p
    });
  }
  function revealSlide(text, x, y, css, color, progress, align, offset, alpha) {
    var p = clamp01(progress);
    if (p <= 0) return;
    var distance = offset === undefined ? 42 : offset;
    ctx.save();
    ctx.globalAlpha *= p * (alpha === undefined ? 1 : alpha);
    ctx.font = css;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(String(text), x + (1 - easeOutCubic(p)) * distance, y);
    ctx.restore();
  }
  function typeReveal(text, x, y, css, color, progress, align) {
    var p = clamp01(progress);
    var count = Math.floor(String(text).length * clamp01(p * 1.15));
    var visible = String(text).slice(0, count);
    drawText(visible, x, y, css, color, align, 1);
    if (p < 0.98) {
      var width = measure(visible, css);
      var left = align === "center" ? x - measure(text, css) / 2 : x;
      var size = parseInt(css.split("px")[0].split(" ").pop(), 10) || 32;
      ctx.save();
      ctx.fillStyle = P.accent;
      ctx.fillRect(left + width + size * 0.08, y - size * 0.78, size * 0.11, size * 0.82);
      ctx.restore();
    }
  }
  function grainPatternBuild() {
    var tile = document.createElement("canvas");
    tile.width = 160;
    tile.height = 160;
    var g = tile.getContext("2d");
    var image = g.createImageData(160, 160);
    var seed = 1234567;
    for (var i = 0; i < image.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      var v = seed >>> 24;
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 30;
    }
    g.putImageData(image, 0, 0);
    return ctx.createPattern(tile, "repeat");
  }
  function scanPatternBuild() {
    var tile = document.createElement("canvas");
    tile.width = 4;
    tile.height = 4;
    var g = tile.getContext("2d");
    g.fillStyle = rgba(P.ink, 0.08);
    g.fillRect(0, 0, 4, 1);
    return ctx.createPattern(tile, "repeat");
  }
  function hazardPatternBuild() {
    var tile = document.createElement("canvas");
    tile.width = 28;
    tile.height = 28;
    var g = tile.getContext("2d");
    g.fillStyle = P.accent;
    g.fillRect(0, 0, 28, 28);
    g.strokeStyle = P.accentInk;
    g.lineWidth = 9;
    for (var i = -28; i < 56; i += 20) {
      g.beginPath();
      g.moveTo(i, 28);
      g.lineTo(i + 28, 0);
      g.stroke();
    }
    return ctx.createPattern(tile, "repeat");
  }
  function dotPatternBuild() {
    var tile = document.createElement("canvas");
    tile.width = 18;
    tile.height = 18;
    var g = tile.getContext("2d");
    g.fillStyle = rgba(P.accent, 0.55);
    g.beginPath();
    g.arc(4, 4, 1.7, 0, Math.PI * 2);
    g.fill();
    return ctx.createPattern(tile, "repeat");
  }

  function configure() {
    W = ratio === "9:16" ? 1080 : 1920;
    H = ratio === "9:16" ? 1920 : 1080;
    canvas.width = W;
    canvas.height = H;
    bgGradient = ctx.createRadialGradient(W * 0.5, H * 0.04, 0, W * 0.5, H * 0.04, Math.max(W, H) * 1.05);
    bgGradient.addColorStop(0, P.bg2);
    bgGradient.addColorStop(0.58, P.bg);
    bgGradient.addColorStop(1, P.bg);
    vignetteGradient = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.78);
    vignetteGradient.addColorStop(0, "rgba(0,0,0,0)");
    vignetteGradient.addColorStop(0.72, "rgba(0,0,0,0)");
    vignetteGradient.addColorStop(1, WORLD.theme === "dark" ? "rgba(0,0,0,0.46)" : "rgba(48,34,18,0.12)");
    if (!grainPattern) grainPattern = grainPatternBuild();
    if (!scanPattern) scanPattern = scanPatternBuild();
    if (!hazardPattern) hazardPattern = hazardPatternBuild();
    if (!dotPattern) dotPattern = dotPatternBuild();
    ratioBtn.textContent = W === 1920 ? "9:16" : "16:9";
    ratioBtn.setAttribute("aria-label", W === 1920 ? "Switch to 9:16 portrait" : "Switch to 16:9 wide");
    dirty = true;
  }

  function drawBackdrop(t) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, W, H);
    if (WORLD.decor === "noir") decorNoir(t);
    else if (WORLD.decor === "paper") decorPaper(t);
    else if (WORLD.decor === "blocks") decorBlocks(t);
    else if (WORLD.decor === "hud") decorHud(t);
    else if (WORLD.decor === "bloom") decorBloom(t);
    else if (WORLD.decor === "hazard") decorHazard(t);
    else if (WORLD.decor === "print") decorPrint(t);
    else if (WORLD.decor === "chrome") decorChrome(t);
    ctx.restore();
  }

  function decorNoir(t) {
    var m = margin();
    var glow = ctx.createRadialGradient(W * 0.78, H * 0.16, 0, W * 0.78, H * 0.16, W * 0.34);
    glow.addColorStop(0, P.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = P.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(m * 0.5, m * 0.5, W - m, H - m);
    for (var i = 0; i < 24; i += 1) {
      var x = (hash01(i * 7 + 1) * W + t * (4 + i * 0.4)) % W;
      var y = (hash01(i * 13 + 2) * H + t * (2 + i * 0.2)) % H;
      var r = 0.6 + hash01(i * 3 + 4) * 1.8;
      ctx.fillStyle = rgba(P.ink, 0.07 + hash01(i * 5 + 6) * 0.12);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    drawRule(m, H * 0.5, W - m, H * 0.5, 0.2, rgba(P.ink, 0.05), 1);
  }

  function decorPaper(t) {
    var m = margin();
    ctx.fillStyle = rgba(P.ink, 0.045);
    drawText(PLAN.studyNo, W - m * 1.25, H * 0.82, font(H * 0.28, 700, "serif"), P.ink, "right", 1);
    ctx.fillStyle = rgba(P.accent, 0.08);
    ctx.fillRect(m, m, W - m * 2, 2);
    ctx.fillStyle = rgba(P.ink, 0.06);
    ctx.fillRect(W - m - 1, m, 1, H - m * 2);
    var warm = ctx.createRadialGradient(m, H * 0.9, 0, m, H * 0.9, H * 0.6);
    warm.addColorStop(0, rgba(P.accent, 0.1));
    warm.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba(P.ink, 0.08);
    ctx.lineWidth = 1;
    for (var i = 0; i < 5; i += 1) {
      var y = H * 0.17 + i * H * 0.055;
      drawRule(m, y, W - m, y, 0.35 + i * 0.1, rgba(P.ink, 0.06), 1);
    }
  }

  function decorBlocks(t) {
    var sin = Math.sin(t * 0.55);
    ctx.save();
    ctx.translate(-W * 0.035, H * (0.14 + sin * 0.012));
    ctx.rotate(-0.035);
    ctx.fillStyle = rgba(P.accent, 0.92);
    ctx.fillRect(0, 0, W * 0.28, H * 0.09);
    ctx.restore();
    ctx.fillStyle = rgba(P.secondary, 0.9);
    ctx.fillRect(W * 0.77, H * 0.78, W * 0.3, H * 0.14);
    ctx.strokeStyle = rgba(P.ink, 0.09);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.47, H * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(P.ink, 0.1);
    ctx.lineWidth = 1;
    for (var i = 0; i < 7; i += 1) {
      var y = H * 0.1 + i * H * 0.12;
      ctx.beginPath();
      ctx.moveTo(W * 0.62, y);
      ctx.lineTo(W - margin() * 0.4, y);
      ctx.stroke();
    }
  }

  function decorHud(t) {
    var horizon = H * 0.66;
    var m = margin();
    ctx.strokeStyle = rgba(P.accent, 0.11);
    ctx.lineWidth = 1;
    for (var i = 0; i <= 10; i += 1) {
      var y = horizon + Math.pow(i / 10, 2) * (H - horizon);
      ctx.beginPath();
      ctx.moveTo(m * 0.4, y);
      ctx.lineTo(W - m * 0.4, y);
      ctx.stroke();
    }
    for (var j = -8; j <= 8; j += 1) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + j * W * 0.045, horizon);
      ctx.lineTo(W / 2 + j * W * 0.14, H);
      ctx.stroke();
    }
    ctx.fillStyle = scanPattern;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    var glow = ctx.createRadialGradient(W * 0.5, H * 0.38, 0, W * 0.5, H * 0.38, W * 0.45);
    glow.addColorStop(0, P.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba(P.accent, 0.3);
    ctx.lineWidth = 1;
    var tick = Math.floor(t * 8) % 8;
    for (var k = 0; k < 8; k += 1) {
      var yy = m * 0.6 + k * H * 0.02;
      ctx.globalAlpha = k === tick ? 0.6 : 0.18;
      ctx.beginPath();
      ctx.moveTo(W - m * 0.55, yy);
      ctx.lineTo(W - m * 0.55 + (k % 2 ? 14 : 8), yy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function decorBloom(t) {
    var blobs = [
      { x: W * 0.22 + Math.sin(t * 0.22) * W * 0.03, y: H * 0.28 + Math.cos(t * 0.18) * H * 0.02, r: W * 0.4, color: P.secondary, alpha: 0.16 },
      { x: W * 0.82 + Math.cos(t * 0.16) * W * 0.02, y: H * 0.72 + Math.sin(t * 0.24) * H * 0.03, r: W * 0.44, color: P.accent, alpha: 0.14 },
      { x: W * 0.5, y: H * 0.5, r: W * 0.55, color: P.bg2, alpha: 0.25 }
    ];
    for (var i = 0; i < blobs.length; i += 1) {
      var b = blobs[i];
      var g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
      g.addColorStop(0, rgba(b.color, b.alpha));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.strokeStyle = rgba(P.ink, 0.08);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.52, Math.min(W, H) * 0.33, 0.2, Math.PI * 0.9);
    ctx.stroke();
  }

  function decorHazard(t) {
    var m = margin();
    ctx.fillStyle = hazardPattern;
    ctx.fillRect(0, 0, W, 13);
    ctx.fillRect(0, H - 13, W, 13);
    ctx.strokeStyle = rgba(P.accent, 0.8);
    ctx.lineWidth = 2;
    var c = m * 0.45;
    var len = W * 0.028;
    ctx.beginPath();
    ctx.moveTo(c, c + len);
    ctx.lineTo(c, c);
    ctx.lineTo(c + len, c);
    ctx.moveTo(W - c - len, c);
    ctx.lineTo(W - c, c);
    ctx.lineTo(W - c, c + len);
    ctx.stroke();
    ctx.fillStyle = rgba(P.ink, 0.035);
    ctx.fillRect(m * 0.4, H * 0.18, W - m * 0.8, 1);
    ctx.fillRect(m * 0.4, H * 0.76, W - m * 0.8, 1);
    var flick = Math.floor(t * 12) % 3;
    if (flick === 0) {
      ctx.fillStyle = rgba(P.accent, 0.035);
      ctx.fillRect(0, 0, W, H);
    }
  }

  function decorPrint(t) {
    var m = margin();
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    var a = ctx.createRadialGradient(W * 0.24, H * 0.28, 0, W * 0.24, H * 0.28, W * 0.42);
    a.addColorStop(0, rgba(P.accent, 0.55));
    a.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, W, H);
    var b = ctx.createRadialGradient(W * 0.78, H * 0.74, 0, W * 0.78, H * 0.74, W * 0.4);
    b.addColorStop(0, rgba(P.secondary, 0.48));
    b.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = b;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.fillStyle = dotPattern;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(0, H * 0.84, W * 0.46, H * 0.16);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = rgba(P.ink, 0.55);
    ctx.lineWidth = 1;
    var r = m * 0.35;
    ctx.beginPath();
    ctx.arc(W - m, m, r, 0, Math.PI * 2);
    ctx.moveTo(W - m - r * 1.6, m);
    ctx.lineTo(W - m + r * 1.6, m);
    ctx.moveTo(W - m, m - r * 1.6);
    ctx.lineTo(W - m, m + r * 1.6);
    ctx.stroke();
  }

  function decorChrome(t) {
    var m = margin();
    ctx.strokeStyle = rgba(P.accent, 0.12);
    ctx.lineWidth = 1;
    for (var i = 0; i < 8; i += 1) {
      var r = H * 0.16 + i * H * 0.085;
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.34, r, Math.PI * 0.6, Math.PI * 1.9);
      ctx.stroke();
    }
    var sweep = (t * 0.12) % 1;
    var sx = -W * 0.4 + sweep * W * 1.8;
    var grad = ctx.createLinearGradient(sx, 0, sx + W * 0.35, 0);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, rgba(P.accent, 0.07));
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    var glow = ctx.createRadialGradient(W * 0.28, H * 0.72, 0, W * 0.28, H * 0.72, W * 0.36);
    glow.addColorStop(0, P.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba(P.ink, 0.06);
    ctx.strokeRect(m * 0.5, m * 0.5, W - m, H - m);
  }

  function drawChrome(t, sceneIndex) {
    var m = margin();
    var size = Math.max(10, W * 0.0062);
    var tracking = W * 0.0026;
    var topY = m * 0.62;
    drawTracked((PLAN.brand || PLAN.headline) + "  ·  " + PLAN.duration + " SEC", m, topY, {
      size: size,
      family: "mono",
      color: P.muted,
      tracking: tracking
    });
    drawTracked(ratio + "  ·  " + PLAN.bpm + " BPM", W - m, topY, {
      size: size,
      family: "mono",
      color: P.muted,
      tracking: tracking,
      align: "right"
    });
    drawTracked(
      ("0" + (sceneIndex + 1)).slice(-2) + " / " + PLAN.scenes[sceneIndex].label,
      m,
      topY + size * 2.15,
      {
        size: size,
        family: "mono",
        color: P.accent,
        tracking: tracking
      }
    );
    if (WORLD.id === "kinetic" || WORLD.id === "grid") {
      var phase = (t * PLAN.bpm / 60) % 1;
      var radius = 2 + 3.4 * (1 - phase);
      ctx.fillStyle = rgba(P.accent, 0.24 + 0.6 * (1 - phase));
      ctx.beginPath();
      ctx.arc(W - m, topY + size * 2.15, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    drawTracked("A " + PLAN.duration + "-SECOND FILM", m, H - m * 0.58, {
      size: size,
      family: "mono",
      color: P.muted,
      tracking: tracking
    });
    if (WORLD.frame) {
      ctx.strokeStyle = P.line;
      ctx.lineWidth = 1;
      ctx.strokeRect(m * 0.5, m * 0.5, W - m, H - m);
    }
  }

  function drawHook(p, t) {
    var m = margin();
    var isPortrait = portrait();
    var id = WORLD.id;
    var base = isPortrait ? W * 0.205 : H * 0.27;
    var scale = id === "kinetic" ? 1.12 : id === "brutal" ? 1.2 : id === "grid" ? 0.82 : id === "riso" ? 1.04 : id === "organic" ? 0.96 : 1;
    var family = PLAN.type.display;
    var weight = id === "editorial" || id === "organic" ? 600 : 800;
    var maxWidth = id === "brutal" ? W - m * 1.5 : id === "kinetic" ? W * 1.06 : W - m * 2;
    var titleText = PLAN.type.case === "mixed" ? PLAN.displayTitle : PLAN.headline;
    var size = base * scale;
    var css = font(size, weight, family, false);
    var lines = wrap(titleText, css, maxWidth, 2);
    size = fitLines(lines, maxWidth, family, weight, size, false);
    css = font(size, weight, family, false);
    lines = wrap(titleText, css, maxWidth, 2);
    var lineHeight = size * (family === "serif" ? 1.01 : 0.94);
    var blockHeight = (lines.length - 1) * lineHeight + size * 0.76;
    var origin = isPortrait ? 0.56 : 0.54;
    var firstY = H * origin - blockHeight / 2 + size * 0.76;
    var align = PLAN.type.anchor === "center" ? "center" : "left";
    var x = align === "center" ? W / 2 : m;
    var labelY = firstY - size * 0.92;
    var label =
      (PLAN.brand || PLAN.category || PLAN.subject || "MOTION").toUpperCase() +
      " · " + PLAN.duration + " SEC";

    var decoration = easeOutCubic(seg(p, 0, 0.5));
    if (id === "noir") {
      ctx.fillStyle = rgba(P.accent, 0.8);
      ctx.fillRect(x - m * 0.2, firstY - size * 0.84, 2, size * 0.92 * decoration);
    } else if (id === "editorial") {
      ctx.fillStyle = rgba(P.accent, 0.9);
      ctx.fillRect(x - m * 0.18, firstY - size * 0.82, 6, size * 0.7 * decoration);
    } else if (id === "organic") {
      var halo = ctx.createRadialGradient(x, firstY - size * 0.2, 0, x, firstY - size * 0.2, size * 1.5);
      halo.addColorStop(0, rgba(P.accent, 0.16));
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);
    } else if (id === "chrome") {
      var chromeRule = ctx.createLinearGradient(0, firstY - size, 0, firstY + size * 0.6);
      chromeRule.addColorStop(0, "rgba(255,255,255,0)");
      chromeRule.addColorStop(0.5, rgba(P.accent, 0.75));
      chromeRule.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = chromeRule;
      ctx.fillRect(x - m * 0.22, firstY - size * 0.92, 2, size * 1.55);
    }

    revealTrack(label, x, labelY, Math.max(10, W * 0.0085), "mono", 400, P.muted, easeOutCubic(seg(p, 0.02, 0.42)), align, W * 0.0032);

    if (id === "grid") {
      var hudX = W - m;
      var hudSize = Math.max(10, W * 0.008);
      var hudY = H * 0.22;
      drawTracked("SCAN " + ("0" + ((Math.floor(t * 24) % 60) + 1)).slice(-2), hudX, hudY, {
        size: hudSize, family: "mono", color: P.muted, tracking: W * 0.003, align: "right"
      });
      drawTracked("FRAME " + ("000" + (Math.floor(t * 30) % 999)).slice(-4), hudX, hudY + hudSize * 2.4, {
        size: hudSize, family: "mono", color: P.muted, tracking: W * 0.003, align: "right"
      });
      drawTracked("SYNC " + (97 + hash01(Math.floor(t * 2)) * 2).toFixed(1) + "%", hudX, hudY + hudSize * 4.8, {
        size: hudSize, family: "mono", color: P.accent, tracking: W * 0.003, align: "right"
      });
      drawRule(hudX - W * 0.16, hudY + hudSize * 6.2, hudX, hudY + hudSize * 6.2, 0.8, rgba(P.accent, 0.35), 1);
    }

    for (var i = 0; i < lines.length; i += 1) {
      var lp = easeOutCubic(seg(p, 0.08 + i * 0.12, 0.6 + i * 0.12));
      if (id === "brutal") lp = p > 0.1 + i * 0.1 ? 1 : 0;
      if (id === "kinetic") lp = easeOutBack(seg(p, 0.08 + i * 0.12, 0.52 + i * 0.12));
      var y = firstY + i * lineHeight;
      if (lp <= 0) continue;
      if (id === "riso") {
        ctx.save();
        ctx.globalAlpha = lp * 0.48;
        drawText(lines[i], x + size * 0.024, y + size * 0.017, css, P.accent, align, 1);
        ctx.globalAlpha = lp * 0.26;
        drawText(lines[i], x - size * 0.017, y - size * 0.013, css, P.secondary, align, 1);
        ctx.restore();
      }
      if (id === "brutal" && i === 0) {
        var blockWidth = Math.min(measure(lines[i], css), W - m * 2) + size * 0.12;
        ctx.fillStyle = P.accent;
        ctx.fillRect(x - size * 0.03, y - size * 0.79, blockWidth, size * 0.86);
        revealMask(lines[i], x, y, css, size, P.accentInk, lp, align, maxWidth);
      } else {
        revealMask(lines[i], x, y, css, size, P.ink, lp, align, maxWidth);
      }
    }

    if (id === "kinetic" && lines.length > 0) {
      var barP = easeOutCubic(seg(p, 0.28, 0.62));
      var barWidth = measure(lines[0], css);
      ctx.fillStyle = P.accent;
      ctx.fillRect(W / 2 - (barWidth * barP) / 2, firstY + lineHeight * (lines.length - 1) + size * 0.18, barWidth * barP, size * 0.035);
    }

    var tagSize = isPortrait ? W * 0.03 : W * 0.017;
    var tagCss = font(tagSize, 400, PLAN.type.body, false);
    var tagLines = wrap(PLAN.tagline, tagCss, Math.min(W - m * 2, tagSize * 30), 2);
    var tagY = firstY + (lines.length - 1) * lineHeight + size * 0.48 + H * 0.038;
    var tagP = easeOutCubic(seg(p, 0.46, 0.95));
    for (var j = 0; j < tagLines.length; j += 1) {
      revealSlide(
        tagLines[j],
        x,
        tagY + j * tagSize * 1.45,
        tagCss,
        P.muted,
        tagP,
        align,
        24
      );
    }
  }

  function drawStatement(p, t) {
    var m = margin();
    var isPortrait = portrait();
    var id = WORLD.id;
    var family = id === "grid" ? "mono" : id === "kinetic" || id === "brutal" ? "condensed" : PLAN.type.display;
    var weight = id === "grid" || id === "kinetic" || id === "brutal" ? 700 : id === "organic" ? 500 : 600;
    var base = isPortrait ? W * 0.092 : H * 0.074;
    if (id === "kinetic" || id === "brutal") base *= 1.12;
    var css = font(base, weight, family, false);
    var maxWidth = W - m * 2;
    var lines = wrap(PLAN.statement, css, maxWidth, 3);
    base = fitLines(lines, maxWidth, family, weight, base, false);
    css = font(base, weight, family, false);
    lines = wrap(PLAN.statement, css, maxWidth, 3);
    var lineHeight = base * 1.06;
    var blockHeight = (lines.length - 1) * lineHeight + base * 0.78;
    var firstY = H * 0.53 - blockHeight / 2 + base * 0.78;
    var centered = id === "organic" || id === "riso" || id === "chrome" || id === "kinetic";
    var align = centered ? "center" : "left";
    var x = centered ? W / 2 : m;

    var ghost = easeOutCubic(seg(p, 0, 0.53));
    drawText("02", W - m, H * 0.31, font(H * 0.26, 700, PLAN.type.display), P.ink, "right", 0.045 * ghost);

    var ruleP = easeOutCubic(seg(p, 0.04, 0.4));
    drawRule(x - (centered ? base * 1.1 : 0), firstY - base * 0.98, x + (centered ? base * 1.1 : base * 2.4), firstY - base * 0.98, ruleP, P.accent, 2);

    if (id === "noir" || id === "editorial") {
      drawText("“", x - base * 0.36, firstY - base * 0.22, font(base * 1.8, 700, "serif"), P.accent, "left", 0.2 * easeOutCubic(seg(p, 0.08, 0.45)));
    }

    for (var i = 0; i < lines.length; i += 1) {
      var lp = easeOutCubic(seg(p, 0.12 + i * 0.11, 0.62 + i * 0.11));
      if (id === "grid") {
        typeReveal(lines[i], x, firstY + i * lineHeight, css, P.ink, lp, align);
      } else {
        revealMask(lines[i], x, firstY + i * lineHeight, css, base, P.ink, lp, align, maxWidth);
      }
    }

    if (id === "kinetic") {
      var rowY = firstY + (lines.length - 1) * lineHeight + base * 0.3;
      var barP = easeOutCubic(seg(p, 0.32, 0.7));
      ctx.fillStyle = P.accent;
      ctx.fillRect(W / 2 - (W * 0.09 * barP) / 2, rowY, W * 0.09 * barP, base * 0.04);
    }

    if (id === "grid") {
      drawTracked("TRANSMISSION / 02", m, H * 0.84, {
        size: Math.max(10, W * 0.008),
        family: "mono",
        color: P.accent,
        tracking: W * 0.003,
        alpha: easeOutCubic(seg(p, 0.3, 0.7))
      });
    }
  }

  function drawWords(p, t) {
    var m = margin();
    var isPortrait = portrait();
    var id = WORLD.id;
    var headerY = H * 0.25;
    drawTracked("03 / INDEX", m, headerY, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.muted,
      tracking: W * 0.003
    });
    drawTracked("03", W - m, headerY, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.accent,
      tracking: W * 0.003,
      align: "right"
    });

    var rowTop = H * 0.31;
    var rowHeight = H * 0.18;
    var centered = id === "organic" || id === "riso";
    var family = id === "grid" ? "mono" : id === "kinetic" || id === "brutal" ? "condensed" : PLAN.type.display;
    var weight = id === "editorial" || id === "organic" ? 600 : 800;
    var wordSize = isPortrait ? W * 0.14 : H * 0.135;
    if (id === "kinetic" || id === "brutal") wordSize *= 1.1;

    for (var i = 0; i < 3; i += 1) {
      var lp = easeOutCubic(seg(p, 0.08 + i * 0.13, 0.58 + i * 0.13));
      if (id === "brutal") lp = p > 0.08 + i * 0.12 ? 1 : 0;
      var y = rowTop + i * rowHeight;
      var word = PLAN.keywords[i] || "FORM";
      var displayWord = id === "organic" || id === "riso" ? displayCase(word.toLowerCase()) : word;
      var size = fitSize(displayWord, (centered ? W - m * 2 : W - m * 2 - W * 0.08), family, weight, wordSize, false);
      var css = font(size, weight, family, false);
      var wordAlign = centered ? "center" : id === "kinetic" && i === 1 ? "right" : "left";
      var wordX = centered ? W / 2 : wordAlign === "right" ? W - m : m + W * 0.072;
      var width = measure(displayWord, css);
      var pad = size * 0.08;

      drawRule(m, y, W - m, y, lp, P.line, 1);

      drawTracked("0" + (i + 1), m, y + rowHeight * 0.3, {
        size: Math.max(10, W * 0.009),
        family: "mono",
        color: P.muted,
        tracking: W * 0.003,
        alpha: lp
      });

      if (id === "kinetic" || id === "brutal") {
        var blockX = wordX - (wordAlign === "right" ? width : wordAlign === "center" ? width / 2 : 0) - pad;
        var blockW = width + pad * 2;
        var baselineY = y + rowHeight * 0.67;
        ctx.save();
        ctx.globalAlpha *= lp;
        ctx.fillStyle = i === 1 ? P.secondary : P.accent;
        ctx.fillRect(blockX, baselineY - size * 0.8, blockW, size * 0.95);
        ctx.restore();
      }

      if (id === "grid") {
        drawTracked("[", m + W * 0.043, y + rowHeight * 0.68, {
          size: size * 0.5,
          family: "mono",
          color: P.accent,
          tracking: 0,
          alpha: lp
        });
        drawTracked("]", W - m - W * 0.01, y + rowHeight * 0.68, {
          size: size * 0.5,
          family: "mono",
          color: P.accent,
          tracking: 0,
          alpha: lp
        });
      }

      if (id === "riso") {
        ctx.save();
        ctx.globalAlpha = lp * 0.55;
        drawText(displayWord, W / 2 + size * 0.025, y + rowHeight * 0.67 + size * 0.017, css, P.accent, "center", 1);
        ctx.globalAlpha = lp * 0.3;
        drawText(displayWord, W / 2 - size * 0.018, y + rowHeight * 0.67 - size * 0.014, css, P.secondary, "center", 1);
        ctx.restore();
      }

      if (centered) {
        revealSlide(displayWord, wordX, y + rowHeight * 0.67, css, P.ink, lp, "center", 34);
      } else if (id === "kinetic" && i === 1) {
        revealSlide(displayWord, wordX, y + rowHeight * 0.67, css, P.accentInk, lp, "right", 34);
      } else if (id === "kinetic" || id === "brutal") {
        revealSlide(displayWord, wordX, y + rowHeight * 0.67, css, P.accentInk, lp, "left", 34);
      } else {
        revealSlide(displayWord, wordX, y + rowHeight * 0.67, css, P.ink, lp, "left", 34);
      }
    }

    drawRule(m, rowTop + rowHeight * 3, W - m, rowTop + rowHeight * 3, easeOutCubic(seg(p, 0.55, 0.9)), P.line, 1);
    drawTracked("THE LANGUAGE", m, rowTop + rowHeight * 3 + H * 0.045, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.muted,
      tracking: W * 0.0035,
      alpha: easeOutCubic(seg(p, 0.6, 0.95))
    });
  }

  function drawDetail(p, t) {
    var m = margin();
    var isPortrait = portrait();
    var id = WORLD.id;
    var headerY = H * 0.25;
    drawTracked("04 / FORMAT", m, headerY, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.muted,
      tracking: W * 0.003
    });
    drawTracked((PLAN.brand || PLAN.headline).toUpperCase(), W - m, headerY, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.accent,
      tracking: W * 0.003,
      align: "right"
    });

    var gap = W * 0.04;
    var cellW = (W - m * 2 - gap) / 2;
    var cellH = H * 0.23;
    var startY = H * 0.33;
    var family = id === "grid" ? "mono" : id === "kinetic" || id === "brutal" ? "condensed" : PLAN.type.display;
    var weight = id === "editorial" || id === "organic" ? 600 : 700;

    for (var i = 0; i < PLAN.specs.length; i += 1) {
      var column = i % 2;
      var row = Math.floor(i / 2);
      var x = m + column * (cellW + gap);
      var y = startY + row * cellH;
      var lp = easeOutCubic(seg(p, 0.06 + i * 0.1, 0.56 + i * 0.1));
      var value = PLAN.specs[i].label === "FORMAT" ? ratio : PLAN.specs[i].value;
      var size = fitSize(value, cellW - 12, family, weight, isPortrait ? W * 0.12 : H * 0.095, false);
      drawRule(x, y, x + cellW, y, lp, P.line, 1);
      drawTracked(PLAN.specs[i].label, x, y + H * 0.048, {
        size: Math.max(10, W * 0.008),
        family: "mono",
        color: P.muted,
        tracking: W * 0.003,
        alpha: lp
      });
      drawTracked("0" + (i + 1), x + cellW, y + H * 0.048, {
        size: Math.max(10, W * 0.008),
        family: "mono",
        color: P.accent,
        tracking: W * 0.003,
        align: "right",
        alpha: lp
      });
      revealMask(value, x, y + cellH * 0.72, font(size, weight, family), size, P.ink, lp, "left", cellW);
    }

    drawRule(m, startY + cellH * 2, W - m, startY + cellH * 2, easeOutCubic(seg(p, 0.5, 0.85)), P.line, 1);
    drawTracked(PLAN.closing, m, startY + cellH * 2 + H * 0.06, {
      size: Math.max(10, W * 0.008),
      family: "mono",
      color: P.muted,
      tracking: W * 0.0035,
      alpha: easeOutCubic(seg(p, 0.55, 0.9))
    });
  }

  function drawOutro(p, t) {
    var m = margin();
    var isPortrait = portrait();
    var id = WORLD.id;
    var mixed = id === "editorial" || id === "riso" || id === "organic";
    var outroTitle = mixed
      ? PLAN.brand || PLAN.displayTitle
      : PLAN.brand
        ? PLAN.brand.toUpperCase()
        : PLAN.headline;
    var family = id === "grid" ? "sans" : id === "kinetic" || id === "brutal" ? "condensed" : PLAN.type.display;
    var weight = id === "editorial" || id === "organic" ? 600 : 800;
    var base = isPortrait ? W * 0.255 : H * 0.205;
    var size = fitSize(outroTitle, W - m * 2, family, weight, base, false);
    var css = font(size, weight, family, false);
    var align = id === "editorial" || id === "brutal" ? "left" : "center";
    var x = align === "center" ? W / 2 : m;
    var y = H * (isPortrait ? 0.54 : 0.48);
    var reveal = easeOutCubic(seg(p, 0.04, 0.5));

    var halo = easeOutCubic(seg(p, 0, 0.5));
    if (id === "organic") {
      var g = ctx.createRadialGradient(x, y - size * 0.15, 0, x, y - size * 0.15, size * 1.6);
      g.addColorStop(0, rgba(P.accent, 0.16));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (id === "grid") {
      ctx.strokeStyle = rgba(P.accent, 0.28 * halo);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y - size * 0.25, size * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      drawTracked("[", x - measure(outroTitle, css) / 2 - size * 0.22, y + size * 0.02, {
        size: size * 0.42,
        family: "mono",
        color: P.accent,
        tracking: 0,
        alpha: reveal
      });
      drawTracked("]", x + measure(outroTitle, css) / 2 + size * 0.16, y + size * 0.02, {
        size: size * 0.42,
        family: "mono",
        color: P.accent,
        tracking: 0,
        alpha: reveal
      });
    } else if (id === "kinetic") {
      var width = measure(outroTitle, css);
      ctx.fillStyle = rgba(P.accent, 0.9 * halo);
      ctx.fillRect(x - width / 2 - size * 0.05, y - size * 0.8, width + size * 0.1, size * 0.92);
    } else if (id === "brutal") {
      var brutalBlock = Math.min(W * 0.38, measure(outroTitle, css) + size * 0.1);
      ctx.fillStyle = rgba(P.accent, 0.9 * halo);
      ctx.fillRect(m, y - size * 0.8, brutalBlock, size * 0.92);
    }

    if (id === "riso") {
      ctx.save();
      ctx.globalAlpha = reveal * 0.5;
      drawText(outroTitle, x + size * 0.024, y + size * 0.017, css, P.accent, align, 1);
      ctx.globalAlpha = reveal * 0.28;
      drawText(outroTitle, x - size * 0.017, y - size * 0.012, css, P.secondary, align, 1);
      ctx.restore();
    }

    var titleColor = id === "kinetic" ? P.accentInk : P.ink;
    if (id === "brutal") {
      var splitBlock = Math.min(W * 0.38, measure(outroTitle, css) + size * 0.1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(m - 2, y - size, splitBlock + 2, size * 1.3);
      ctx.clip();
      revealMask(outroTitle, x, y, css, size, P.accentInk, reveal, align, W - m * 2);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(m + splitBlock, 0, W - m - splitBlock, H);
      ctx.clip();
      revealMask(outroTitle, x, y, css, size, P.ink, reveal, align, W - m * 2);
      ctx.restore();
    } else {
      revealMask(outroTitle, x, y, css, size, titleColor, reveal, align, W - m * 2);
    }

    var ruleP = easeOutCubic(seg(p, 0.3, 0.66));
    drawRule(
      x - (align === "center" ? size * 1.2 : 0),
      y + size * 0.36,
      x + (align === "center" ? size * 1.2 : size * 2.1),
      y + size * 0.36,
      ruleP,
      P.accent,
      2
    );

    var closingP = easeOutCubic(seg(p, 0.44, 0.82));
    drawTracked(PLAN.closing, x, y + size * 0.78, {
      size: Math.max(10, W * 0.0085),
      family: "mono",
      color: P.muted,
      tracking: W * 0.0036,
      align: align,
      alpha: closingP
    });
  }

  function drawScene(scene, t, alpha) {
    if (alpha <= 0.001) return;
    var p = clamp01((t - scene.start) / Math.max(0.001, scene.end - scene.start));
    ctx.save();
    ctx.globalAlpha = alpha;
    if (scene.kind === "hook") drawHook(p, t);
    else if (scene.kind === "statement") drawStatement(p, t);
    else if (scene.kind === "words") drawWords(p, t);
    else if (scene.kind === "detail") drawDetail(p, t);
    else drawOutro(p, t);
    ctx.restore();
  }

  function sceneIndexAt(t) {
    for (var i = 0; i < PLAN.scenes.length; i += 1) {
      if (t < PLAN.scenes[i].end || i === PLAN.scenes.length - 1) return i;
    }
    return PLAN.scenes.length - 1;
  }

  function drawTransition(previous, next, p, t) {
    var type = PLAN.transition.type;
    if (type === "wipe") {
      drawScene(previous, t, 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W * p, H);
      ctx.clip();
      drawScene(next, t, 1);
      ctx.restore();
      ctx.fillStyle = rgba(P.accent, 0.5);
      ctx.fillRect(W * p - 1, 0, 2, H);
    } else if (type === "slide") {
      ctx.save();
      ctx.translate(-W * 0.32 * p, 0);
      drawScene(previous, t, 1);
      ctx.restore();
      ctx.save();
      ctx.translate(W * 0.32 * (1 - p), 0);
      drawScene(next, t, 1);
      ctx.restore();
    } else if (type === "scan") {
      drawScene(previous, t, 1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, H * (1 - p), W, H * p);
      ctx.clip();
      drawScene(next, t, 1);
      ctx.restore();
      ctx.fillStyle = rgba(P.accent, 0.6);
      ctx.fillRect(0, H * (1 - p) - 1, W, 2);
    } else if (type === "bloom") {
      drawScene(previous, t, 1 - p * 0.55);
      ctx.save();
      var scale = 1.025 - 0.025 * p;
      ctx.translate(W / 2, H / 2);
      ctx.scale(scale, scale);
      ctx.translate(-W / 2, -H / 2);
      drawScene(next, t, p);
      ctx.restore();
    } else {
      drawScene(previous, t, 1);
      drawScene(next, t, p);
    }
  }

  function drawGrain(t) {
    if (!grainPattern) return;
    ctx.save();
    ctx.globalCompositeOperation = WORLD.theme === "dark" ? "overlay" : "multiply";
    ctx.globalAlpha = WORLD.theme === "dark" ? 0.085 : 0.055;
    ctx.translate((t * 31) % 160, (t * 17) % 160);
    ctx.fillStyle = grainPattern;
    ctx.fillRect(-160, -160, W + 320, H + 320);
    ctx.restore();
  }

  function drawVignette() {
    if (!vignetteGradient) return;
    ctx.fillStyle = vignetteGradient;
    ctx.fillRect(0, 0, W, H);
  }

  function drawEnterExit(t) {
    var enter = 1 - easeOutCubic(seg(t, 0, 0.45));
    var exit = easeOutCubic(seg(t, PLAN.duration + 0.5, PLAN.duration + 1));
    var amount = Math.max(enter, exit);
    if (amount <= 0) return;
    ctx.save();
    ctx.globalAlpha = amount;
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function renderFrame() {
    var t = elapsed;
    drawBackdrop(t);
    var index = sceneIndexAt(t);
    var scene = PLAN.scenes[index];
    var duration = PLAN.transition.duration;
    var progress = duration > 0 ? clamp01((t - scene.start) / duration) : 1;
    if (index > 0 && progress < 1) {
      drawTransition(PLAN.scenes[index - 1], scene, progress, t);
    } else {
      drawScene(scene, t, 1);
    }
    drawChrome(t, index);
    drawGrain(t);
    drawVignette();
    drawEnterExit(t);
  }

  function ensureAudioGraph() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!audio.ctx) {
      try {
        audio.ctx = new AC();
        audio.gain = audio.ctx.createGain();
        audio.gain.gain.value = 0.82;
        audio.gain.connect(audio.ctx.destination);
        try {
          audio.stream = audio.ctx.createMediaStreamDestination();
          audio.gain.connect(audio.stream);
        } catch (streamError) {
          audio.stream = null;
        }
      } catch (error) {
        audio.ctx = null;
        return false;
      }
    }
    if (audio.ctx.state === "suspended") {
      try { audio.ctx.resume(); } catch (resumeError) {}
    }
    return true;
  }

  function makeNoiseBuffer(octx) {
    var length = Math.floor(octx.sampleRate * 1.2);
    var buffer = octx.createBuffer(1, length, octx.sampleRate);
    var data = buffer.getChannelData(0);
    var seed = 987654321;
    for (var i = 0; i < length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed >>> 9) / 8388608 - 1;
    }
    return buffer;
  }

  function buildScore(octx, destination) {
    var beat = 60 / PLAN.bpm;
    var bar = beat * 4;
    var total = PLAN.duration;
    var root = PLAN.soundtrack.root || 65.41;
    var mood = PLAN.soundtrack.mood;
    var noise = makeNoiseBuffer(octx);
    var master = octx.createGain();
    var comp = octx.createDynamicsCompressor();
    master.gain.setValueAtTime(0, 0);
    master.gain.linearRampToValueAtTime(0.82, 0.3);
    master.gain.setValueAtTime(0.82, Math.max(0.4, total - 0.5));
    master.gain.linearRampToValueAtTime(0, total + 0.02);
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.22;
    master.connect(comp);
    comp.connect(destination);

    var delay = octx.createDelay(1.4);
    delay.delayTime.value = Math.min(0.62, beat * 0.75);
    var feedback = octx.createGain();
    feedback.gain.value = 0.23;
    var wet = octx.createGain();
    wet.gain.value = 0.16;
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(master);

    function note(freq, semitones) {
      return freq * Math.pow(2, semitones / 12);
    }

    function kick(at, amount) {
      var osc = octx.createOscillator();
      var gain = octx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(150, at);
      osc.frequency.exponentialRampToValueAtTime(44, at + 0.12);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.88 * amount, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
      osc.connect(gain);
      gain.connect(master);
      osc.start(at);
      osc.stop(at + 0.32);
    }

    function noiseHit(at, duration, frequency, q, amount, type) {
      var source = octx.createBufferSource();
      source.buffer = noise;
      var filter = octx.createBiquadFilter();
      filter.type = type || "bandpass";
      filter.frequency.value = frequency;
      filter.Q.value = q;
      var gain = octx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(amount, at + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(at);
      source.stop(at + duration + 0.02);
    }

    function clap(at, amount) {
      noiseHit(at, 0.15, 1700, 1.1, 0.3 * amount, "bandpass");
      noiseHit(at + 0.012, 0.1, 2600, 1.5, 0.16 * amount, "bandpass");
    }

    function hat(at, amount) {
      noiseHit(at, 0.045, 8200, 0.8, 0.1 * amount, "highpass");
    }

    function bass(at, frequency, duration, amount) {
      var osc = octx.createOscillator();
      var filter = octx.createBiquadFilter();
      var gain = octx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = frequency;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(560, at);
      filter.frequency.exponentialRampToValueAtTime(170, at + duration);
      filter.Q.value = 6;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.16 * amount, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start(at);
      osc.stop(at + duration + 0.02);
    }

    function pad(at, frequency, duration, amount) {
      var chord = [0, 3, 7, 10];
      var voiceType = mood === "ambient" || mood === "airy" ? "triangle" : "sawtooth";
      for (var i = 0; i < chord.length; i += 1) {
        for (var detune = -1; detune <= 1; detune += 2) {
          var osc = octx.createOscillator();
          var filter = octx.createBiquadFilter();
          var gain = octx.createGain();
          osc.type = voiceType;
          osc.frequency.value = note(frequency, chord[i]);
          osc.detune.value = detune * 5;
          filter.type = "lowpass";
          filter.frequency.value = mood === "ambient" ? 700 : 1050;
          filter.Q.value = 0.6;
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.linearRampToValueAtTime(amount, at + Math.min(0.7, duration * 0.4));
          gain.gain.setValueAtTime(amount, at + duration - 0.25);
          gain.gain.linearRampToValueAtTime(0.0001, at + duration);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(master);
          osc.start(at);
          osc.stop(at + duration + 0.05);
        }
      }
    }

    function pluck(at, frequency, duration, amount) {
      var osc = octx.createOscillator();
      var gain = octx.createGain();
      osc.type = "triangle";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(amount, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(gain);
      gain.connect(master);
      gain.connect(delay);
      osc.start(at);
      osc.stop(at + duration + 0.02);
    }

    function swell(at, duration, amount) {
      var source = octx.createBufferSource();
      source.buffer = noise;
      var filter = octx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(420, at);
      filter.frequency.exponentialRampToValueAtTime(6200, at + duration);
      filter.Q.value = 0.8;
      var gain = octx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(amount, at + duration * 0.8);
      gain.gain.linearRampToValueAtTime(0.0001, at + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(at);
      source.stop(at + duration + 0.02);
    }

    var patterns = {
      sparse: { kick: [0], clap: [], hat: [], bass: [0], pluck: [1.5], arp: false, padEvery: 2 },
      club: { kick: [0, 1, 2, 3], clap: [1, 3], hat: [0.5, 1.5, 2.5, 3.5], bass: [0, 0.75, 1.5, 2.5, 3.25], pluck: [], arp: false, padEvery: 1 },
      arp: { kick: [0, 2], clap: [2], hat: [0.5, 1.5, 2.5, 3.5], bass: [0, 1.5, 2.5], pluck: [1, 3.5], arp: true, padEvery: 1 },
      ambient: { kick: [], clap: [], hat: [], bass: [0], pluck: [2.5], arp: false, padEvery: 2 },
      industrial: { kick: [0, 1.5, 2.5], clap: [2], hat: [1, 3], bass: [0], pluck: [], arp: false, padEvery: 0 },
      groove: { kick: [0, 2, 2.75], clap: [1, 3], hat: [0.5, 1.5, 2.5, 3.5], bass: [0, 1.5, 2.5], pluck: [3.25], arp: false, padEvery: 1 },
      airy: { kick: [0], clap: [], hat: [1, 3], bass: [0, 2], pluck: [1.5, 2.5, 3.5], arp: false, padEvery: 1 },
      warm: { kick: [0, 2], clap: [2], hat: [1, 3], bass: [0, 2], pluck: [1.5, 3.5], arp: false, padEvery: 1 }
    };
    var pattern = patterns[mood] || patterns.warm;
    var progression = mood === "ambient" ? [0, 5, 3, 5] : [0, 0, 5, 3];
    var bars = Math.ceil((total + 0.1) / bar);

    for (var b = 0; b < bars; b += 1) {
      var barStart = b * bar;
      if (barStart > total) break;
      var degree = progression[b % progression.length];
      var chordRoot = note(root, degree - 12);
      var i;
      for (i = 0; i < pattern.kick.length; i += 1) {
        var kt = barStart + pattern.kick[i] * beat;
        if (kt < total) kick(kt, mood === "industrial" ? 0.95 : 0.62);
      }
      for (i = 0; i < pattern.clap.length; i += 1) {
        var ct = barStart + pattern.clap[i] * beat;
        if (ct < total) clap(ct, mood === "industrial" ? 1 : 0.72);
      }
      for (i = 0; i < pattern.hat.length; i += 1) {
        var ht = barStart + pattern.hat[i] * beat;
        if (ht < total) hat(ht, mood === "club" ? 0.78 : 0.55);
      }
      for (i = 0; i < pattern.bass.length; i += 1) {
        var bt = barStart + pattern.bass[i] * beat;
        if (bt < total) bass(bt, chordRoot, beat * 0.82, 0.8);
      }
      if (pattern.padEvery && b % pattern.padEvery === 0) {
        pad(barStart, chordRoot * 2, Math.min(bar * 1.9, total - barStart), mood === "ambient" ? 0.035 : 0.028);
      }
      for (i = 0; i < pattern.pluck.length; i += 1) {
        var pt = barStart + pattern.pluck[i] * beat;
        if (pt < total) pluck(pt, note(chordRoot * 2, 12 + (i % 2 ? 7 : 3)), beat * 1.35, 0.07);
      }
      if (pattern.arp) {
        for (i = 0; i < 8; i += 1) {
          var at = barStart + i * (beat / 2);
          if (at < total) pluck(at, note(chordRoot * 2, 12 + [0, 3, 7, 10, 7, 3, 10, 7][i]), beat * 0.5, 0.045);
        }
      }
      if (mood === "industrial" && b % 2 === 1) {
        noiseHit(barStart + bar * 0.5, 0.22, 900, 0.7, 0.1, "bandpass");
      }
    }
    if (total > 1.2) swell(Math.max(0, total - Math.min(bar, 1.6)), Math.min(bar, 1.6), 0.12);
  }

  function renderScoreBuffer() {
    if (audio.buffer) return Promise.resolve(audio.buffer);
    if (audio.bufferPromise) return audio.bufferPromise;
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.resolve(null);
    audio.bufferPromise = new Promise(function (resolve) {
      try {
        var rate = 44100;
        var octx = new OAC(2, Math.ceil((PLAN.duration + 0.25) * rate), rate);
        buildScore(octx, octx.destination);
        octx.startRendering().then(
          function (buffer) {
            audio.buffer = buffer;
            resolve(buffer);
          },
          function () { resolve(null); }
        );
      } catch (error) {
        resolve(null);
      }
    });
    return audio.bufferPromise;
  }

  function stopAudio() {
    if (!audio.source) return;
    try { audio.source.stop(); } catch (error) {}
    try { audio.source.disconnect(); } catch (error) {}
    audio.source = null;
  }

  function startAudioAt(offset) {
    if (!soundOn || !audio.ctx || !audio.buffer) return;
    if (offset >= PLAN.duration - 0.05) return;
    stopAudio();
    var source = audio.ctx.createBufferSource();
    source.buffer = audio.buffer;
    source.connect(audio.gain);
    try {
      source.start(audio.ctx.currentTime + 0.03, Math.max(0, Math.min(offset, PLAN.duration - 0.02)));
    } catch (error) {
      return;
    }
    audio.source = source;
  }

  function toggleSound() {
    if (soundBusy) return;
    if (soundOn) {
      soundOn = false;
      stopAudio();
      updateUI();
      setStatus("Sound off");
      return;
    }
    soundBusy = true;
    setStatus("Scoring…", true);
    updateUI();
    if (!ensureAudioGraph()) {
      soundBusy = false;
      updateUI();
      setStatus("Sound is not supported in this browser.");
      return;
    }
    renderScoreBuffer().then(function (buffer) {
      soundBusy = false;
      if (!buffer) {
        updateUI();
        setStatus("The score could not be rendered.");
        return;
      }
      soundOn = true;
      if (playing) startAudioAt(elapsed < PLAN.duration ? elapsed : 0);
      updateUI();
      setStatus("Sound on · generated score");
    });
  }

  function formatTime(seconds) {
    var value = Math.max(0, Math.floor(seconds));
    return Math.floor(value / 60) + ":" + ("0" + (value % 60)).slice(-2);
  }

  function setStatus(text, sticky) {
    statusEl.textContent = text || "";
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = 0;
    }
    if (text && !sticky) {
      statusTimer = window.setTimeout(function () {
        statusEl.textContent = "";
        statusTimer = 0;
      }, 3400);
    }
  }

  function updateUI() {
    playBtn.textContent = playing ? "Pause" : "Play";
    playBtn.setAttribute("aria-label", playing ? "Pause film" : "Play film");
    soundBtn.textContent = soundOn ? "Sound on" : "Sound off";
    soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
    soundBtn.disabled = soundBusy;
    exportBtn.disabled = exporting;
    exportBtn.textContent = exporting ? "Recording…" : "Export .webm";
    ratioBtn.disabled = exporting;
    var time = posterMode ? 0 : Math.min(elapsed, PLAN.duration);
    currentEl.textContent = formatTime(time);
    totalEl.textContent = formatTime(PLAN.duration);
    fillEl.style.width = (clamp01(time / PLAN.duration) * 100).toFixed(2) + "%";
    progressEl.setAttribute("aria-valuenow", String(Math.round(time)));
  }

  function setPlaying(next) {
    if (exporting) return;
    playing = Boolean(next);
    if (playing && posterMode) {
      posterMode = false;
      elapsed = 0;
    }
    lastTime = 0;
    if (playing) {
      if (soundOn) startAudioAt(elapsed < PLAN.duration ? elapsed : 0);
    } else {
      stopAudio();
    }
    dirty = true;
    updateUI();
  }

  function restart() {
    if (exporting) return;
    posterMode = false;
    elapsed = 0;
    lastTime = 0;
    playing = true;
    if (soundOn) startAudioAt(0);
    dirty = true;
    updateUI();
  }

  function seekTo(progress) {
    if (exporting) return;
    posterMode = false;
    elapsed = clamp01(progress) * Math.max(0.01, PLAN.duration - 0.01);
    lastTime = 0;
    if (playing && soundOn) startAudioAt(elapsed);
    dirty = true;
    renderFrame();
    updateUI();
  }

  function pickMime() {
    if (!window.MediaRecorder) return "";
    var types = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    for (var i = 0; i < types.length; i += 1) {
      try {
        if (!window.MediaRecorder.isTypeSupported || window.MediaRecorder.isTypeSupported(types[i])) {
          return types[i];
        }
      } catch (error) {}
    }
    return "";
  }

  function exportFilm() {
    if (exporting) return;
    if (!canvas.captureStream || !window.MediaRecorder) {
      setStatus("Video export is not supported in this browser.");
      return;
    }
    var mime = pickMime();
    if (!mime) {
      setStatus("No WebM encoder is available in this browser.");
      return;
    }
    exporting = true;
    updateUI();
    setStatus("Preparing export…", true);
    var hasAudio = false;

    function begin() {
      posterMode = false;
      elapsed = 0;
      lastTime = 0;
      playing = true;
      dirty = true;
      if (soundOn) startAudioAt(0);
      var stream = canvas.captureStream(30);
      if (hasAudio && audio.stream) {
        var tracks = audio.stream.stream.getAudioTracks();
        if (tracks.length) stream.addTrack(tracks[0]);
      }
      var chunks = [];
      var recorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: 5200000,
          audioBitsPerSecond: 128000
        });
      } catch (error) {
        exporting = false;
        updateUI();
        setStatus("The encoder could not start.");
        return;
      }
      recorder.ondataavailable = function (event) {
        if (event.data && event.data.size) chunks.push(event.data);
      };
      recorder.onstop = function () {
        var blob = new Blob(chunks, { type: mime });
        var url = URL.createObjectURL(blob);
        var slug = (PLAN.headline || "film").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "film";
        var name = slug + "-" + ratio.replace(":", "x") + ".webm";
        var anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        exporting = false;
        updateUI();
        setStatus(
          "Saved .webm · " + Math.round(blob.size / 1024) + " KB" + (hasAudio ? " · with sound" : ""),
          true
        );
        try {
          window.parent.postMessage(
            {
              type: "motion:export",
              name: name,
              size: blob.size,
              ratio: ratio,
              world: WORLD.id,
              sound: hasAudio
            },
            "*"
          );
        } catch (error) {}
      };
      recorder.start(250);
      setStatus("Recording" + (hasAudio ? " with sound" : "") + "…", true);
      window.setTimeout(function () {
        if (recorder.state !== "inactive") recorder.stop();
      }, (PLAN.duration + 0.25) * 1000);
    }

    if (ensureAudioGraph()) {
      setStatus("Scoring…", true);
      renderScoreBuffer().then(
        function (buffer) {
          if (buffer) {
            soundOn = true;
            hasAudio = true;
            updateUI();
          }
          begin();
        },
        function () { begin(); }
      );
    } else {
      begin();
    }
  }

  function toggleRatio() {
    if (exporting) return;
    ratio = ratio === "9:16" ? "16:9" : "9:16";
    configure();
    renderFrame();
    updateUI();
  }

  function prefersReducedMotion() {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (error) {
      return false;
    }
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    var delta = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    if (playing) {
      elapsed += delta;
      if (elapsed >= PLAN.duration + 1.15) {
        elapsed = 0;
        if (soundOn) startAudioAt(0);
      }
      dirty = true;
    }
    if (dirty) {
      renderFrame();
      updateUI();
      dirty = false;
    }
    requestAnimationFrame(loop);
  }

  playBtn.addEventListener("click", function () { setPlaying(!playing); });
  restartBtn.addEventListener("click", restart);
  soundBtn.addEventListener("click", toggleSound);
  ratioBtn.addEventListener("click", toggleRatio);
  exportBtn.addEventListener("click", exportFilm);
  stage.addEventListener("click", function () {
    if (!exporting) setPlaying(!playing);
  });
  progressEl.addEventListener("click", function (event) {
    var rect = progressEl.getBoundingClientRect();
    seekTo((event.clientX - rect.left) / Math.max(1, rect.width));
  });
  progressEl.addEventListener("keydown", function (event) {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      seekTo((elapsed + (event.key === "ArrowRight" ? 2 : -2)) / PLAN.duration);
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setPlaying(!playing);
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
    if (event.key === " ") {
      event.preventDefault();
      setPlaying(!playing);
    } else if (event.key === "r" || event.key === "R") {
      restart();
    } else if (event.key === "s" || event.key === "S") {
      toggleSound();
    } else if (event.key === "e" || event.key === "E") {
      exportFilm();
    }
  });

  configure();
  var params = new URLSearchParams(location.search);
  var initial = parseFloat(params.get("t"));
  if (isFinite(initial)) {
    elapsed = clamp01(initial) * PLAN.duration;
    playing = false;
  } else if (prefersReducedMotion()) {
    playing = false;
    posterMode = true;
    elapsed = Math.max(0, PLAN.scenes[0].end - 0.18);
  }
  renderFrame();
  updateUI();
  requestAnimationFrame(loop);

  window.__MOTION_FILM__ = {
    plan: PLAN,
    canvas: canvas,
    getElapsed: function () { return elapsed; },
    play: function () { setPlaying(true); },
    pause: function () { setPlaying(false); },
    seek: seekTo,
    toggleSound: toggleSound,
    exportFilm: exportFilm
  };
})();
</script>
</body>
</html>`;
}

/**
 * @motion handler. Returns the assistant message: a short explanation plus the
 * HTML fenced block the existing preview pipeline extracts and opens.
 */
export async function runMotionCommand(brief, _history = [], signal = null) {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const clean = cleanBrief(brief);
  if (!clean) {
    return [
      "Tell me what the film is for and I'll draft it — for example:",
      "",
      "> @motion a 15-second monochrome launch film for a coffee brand, 120 BPM, 9:16",
      "",
      "You can name the subject, the mood (cinematic, playful, calm, brutalist, neon…), a colour, the length, the pace and the ratio. I'll direct a film rather than fill a template: each brief gets its own art direction, palette, type, scene rhythm and generated score.",
    ].join("\n");
  }

  const plan = buildMotionPlan(clean);
  const html = buildMotionHtml(plan);
  const ratioLabel = plan.ratio === "9:16" ? "9:16 portrait" : "16:9 wide";

  return [
    `Draft ready — **${plan.title}** · ${plan.duration}s · ${ratioLabel} · ${plan.bpm} BPM.`,
    "",
    `Directed as **${plan.world.label}**: *${plan.tagline}* The film uses ${plan.keywords.join(", ").toLowerCase()} as its three-word spine, cuts on a ${plan.bpm} BPM grid, and ships with a generated score (press **Sound on**).`,
    "",
    "It's open in the preview canvas: press **Play**, switch **16:9 / 9:16**, scrub the timeline, or **Export .webm** to save the film as video with sound. **Publish** shares the playable film page. The frame and end card are white-label — your title and words, with no tool branding burned in.",
    "",
    "Send a new `@motion` brief to change the subject, mood, colour, pace or ratio — a new brief directs a new film.",
    "",
    "```html",
    html,
    "```",
  ].join("\n");
}
