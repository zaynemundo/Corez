/**
 * @motion — a first-pass motion-film generator for Corez.
 *
 * The command is handled on the client, without an AI round-trip, so it is
 * deterministic and fast: the brief becomes a small scene plan, the plan becomes
 * one self-contained canvas composition, and the existing preview canvas shows
 * it. The composition includes an in-preview "Export .webm" control that records
 * the canvas with MediaRecorder, so a user can take a video file out of Corez
 * today. Audio and server-side MP4 rendering are the next phase.
 */

const STOPWORDS = new Set(
  `a an the and or but for with without of to in on at by from into over under
   make create generate build design render produce show me my our your their
   film films video videos motion clip clips reel reels promo teaser launch ad
   vertical portrait landscape square wide narrow second seconds sec secs s
   minute minutes min mins bpm ratio aspect monochrome black white dark light
   colour color colour colourless no silent mute muted soundtrack music audio
   using use about as it is are be this that these those we you they i`
    .split(/\s+/)
    .filter(Boolean),
);

const FALLBACK_WORDS = ["TYPE", "IT", "COREZ"];

const GENERIC_WORDS = new Set(
  `brand brands cinematic teaser launch loop promo campaign commercial spot
   film films video videos motion clip clips ad ads app apps website product
   company startup called named project piece`
    .split(/\s+/)
    .filter(Boolean),
);

const STATEMENTS = {
  wide: ["Made from a sentence.", "Cut to the beat.", "Published as one link."],
  portrait: ["Made from a sentence.", "Cut for the feed.", "Published as one link."],
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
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
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
}

function meaningfulWords(text) {
  return text
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(
      (word) =>
        word.length > 2 &&
        !/^\d+$/.test(word) &&
        !STOPWORDS.has(word) &&
        !GENERIC_WORDS.has(word),
    );
}

/**
 * Turn a free-form brief into the tiny plan the canvas renderer consumes.
 * Same brief in → same plan out, so the preview and the export agree.
 */
export function buildMotionPlan(brief) {
  const clean = cleanBrief(brief);
  const durationMatch = clean.match(
    /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s|second)\b|(\d+(?:\.\d+)?)\s*[- ](?:seconds?|secs?|second)\b/i,
  );
  const durationValue = Number(
    durationMatch?.[1] || durationMatch?.[2] || 12,
  );
  const duration = clamp(Math.round(durationValue || 12), 6, 20);

  const bpmMatch = clean.match(/(\d{2,3})\s*bpm\b/i);
  const bpm = clamp(Number(bpmMatch?.[1] || 120) || 120, 80, 160);

  const portrait = /(9\s*:\s*16|vertical|portrait|reels?|tiktok|shorts?)/i.test(
    clean,
  );
  const ratio = portrait ? "9:16" : "16:9";

  const named = clean.match(/\b(?:called|named)\s+["“]?([A-Za-z][A-Za-z0-9'-]{1,30})/i);
  const words = meaningfulWords(clean);
  const titleWords = named ? [named[1]] : words.slice(0, 2);
  const title = `${(titleWords.length ? titleWords.join(" ") : "your film").toUpperCase()}.`;

  const titleSet = new Set(titleWords.map((word) => word.toLowerCase()));
  const keywords = [
    ...new Set(
      words
        .filter((word) => !titleSet.has(word))
        .slice(0, 3)
        .map((word) => word.toUpperCase()),
    ),
  ];
  while (keywords.length < 3) keywords.push(FALLBACK_WORDS[keywords.length]);

  const statements = STATEMENTS[portrait ? "portrait" : "wide"];
  const briefLine = clean.length > 118 ? `${clean.slice(0, 115).trim()}…` : clean;

  return {
    title,
    kicker: "COREZ · MOTION",
    brief: briefLine,
    keywords,
    statements,
    duration,
    bpm,
    ratio,
    createdAt: new Date().toISOString().slice(0, 10),
    note: "Silent draft. Export .webm from the preview.",
  };
}

/**
 * Build the self-contained composition. It deliberately uses no external
 * assets, so it renders identically in the sandboxed preview and when published.
 */
export function buildMotionHtml(plan) {
  const planJson = JSON.stringify(plan).replace(/</g, "\\u003c");
  const title = escapeHtml(plan.title);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Corez motion draft</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; background: #000; color: #f0f0f0; }
  body { overflow: hidden; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
  #shell { width: 100%; height: 100%; padding: 12px; display: flex; flex-direction: column; gap: 9px; }
  #stage { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; }
  canvas { display: block; width: auto; height: auto; max-width: 100%; max-height: 100%; border: 1px solid rgba(255,255,255,0.14); background: #050507; }
  #bar { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font: 10px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: 0.1em; text-transform: uppercase; color: #a2a2a2; }
  button { appearance: none; padding: 7px 10px; border: 1px solid rgba(255,255,255,0.2); border-radius: 999px; background: transparent; color: #f0f0f0; font: inherit; letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer; }
  button:hover { border-color: #f0f0f0; background: rgba(255,255,255,0.06); }
  button:disabled { opacity: 0.5; cursor: default; }
  #status { margin-left: auto; color: #6f6f78; }
  @media (max-width: 520px) { #bar { gap: 6px; font-size: 9px; } button { padding: 6px 8px; } #status { width: 100%; margin-left: 0; } }
</style>
</head>
<body>
<div id="shell">
  <div id="stage"><canvas id="c"></canvas></div>
  <div id="bar">
    <button id="play" type="button">Pause</button>
    <button id="restart" type="button">Restart</button>
    <button id="ratio" type="button">9:16</button>
    <button id="export" type="button">Export .webm</button>
    <span id="status">silent draft · 30 fps</span>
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
  var exportBtn = document.getElementById("export");
  var statusEl = document.getElementById("status");

  var ratio = PLAN.ratio === "9:16" ? "9:16" : "16:9";
  var W = 1600;
  var H = 900;
  var playing = true;
  var elapsed = 0;
  var lastTime = 0;
  var exporting = false;

  var INK = "#f0f0f0";
  var DIM = "#b4b4b4";
  var MUTED = "#a2a2a2";
  var FAINT = "#6f6f78";
  var LINE = "rgba(255,255,255,0.12)";

  var DISPLAY = '"Outfit", "Helvetica Neue", Helvetica, Arial, sans-serif';
  var MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  function clamp01(value) { return Math.max(0, Math.min(1, value)); }
  function ease(value) { return 1 - Math.pow(1 - clamp01(value), 3); }
  function segment(t, start, end) { return clamp01((t - start) / (end - start)); }
  function font(size, weight) { return (weight || 400) + " " + size + "px " + DISPLAY; }
  function mono(size) { return size + "px " + MONO; }
  function measure(text, css) { ctx.font = css; return ctx.measureText(text).width; }

  function configure() {
    var wide = ratio === "16:9";
    W = wide ? 1600 : 900;
    H = wide ? 900 : 1600;
    canvas.width = W;
    canvas.height = H;
    ratioBtn.textContent = wide ? "9:16" : "16:9";
  }

  function drawText(text, x, y, css, color, align) {
    ctx.font = css;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y);
  }

  function drawSpread(text, x, y, size, color, tracking) {
    ctx.font = mono(size);
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    var cursor = x;
    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);
      ctx.fillText(ch, cursor, y);
      cursor += ctx.measureText(ch).width + tracking;
    }
  }

  function spreadWidth(text, size, tracking) {
    ctx.font = mono(size);
    var width = 0;
    for (var i = 0; i < text.length; i += 1) {
      width += ctx.measureText(text.charAt(i)).width + tracking;
    }
    return width;
  }

  function drawSpreadRight(text, right, y, size, color, tracking) {
    drawSpread(text, right - spreadWidth(text, size, tracking), y, size, color, tracking);
  }

  function drawSpreadCenter(text, y, size, color, tracking) {
    drawSpread(text, W / 2 - spreadWidth(text, size, tracking) / 2, y, size, color, tracking);
  }

  function wipeText(text, x, y, css, color, progress, align, maxWidth) {
    var width = Math.min(measure(text, css), maxWidth || W);
    var size = parseInt(css, 10) || 40;
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      x - (align === "center" ? width / 2 : 0) - 24,
      y - size * 1.2,
      width + 48,
      size * 1.45
    );
    ctx.clip();
    ctx.font = css;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(text, x, y + size * 1.35 * (1 - progress));
    ctx.restore();
  }

  function fitSize(text, maxWidth, weight, base) {
    var size = base;
    while (size > 12 && measure(text, font(size, weight)) > maxWidth) size -= 2;
    return size;
  }

  function wrapLines(text, css, maxWidth, limit) {
    var words = String(text).split(/\\s+/);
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

  function progressLine(margin, y) {
    var p = clamp01(elapsed / PLAN.duration);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(margin, y, W - margin * 2, 1);
    ctx.fillStyle = INK;
    ctx.fillRect(margin, y, (W - margin * 2) * p, 1);
  }

  function beatPulse(margin, y) {
    var beats = elapsed * PLAN.bpm / 60;
    var phase = beats - Math.floor(beats);
    var radius = 2 + 4 * (1 - phase);
    ctx.beginPath();
    ctx.arc(W - margin, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255," + (0.18 + 0.55 * (1 - phase)).toFixed(3) + ")";
    ctx.fill();
  }

  function drawIntro(t) {
    var margin = W * (ratio === "9:16" ? 0.08 : 0.06);
    var local = segment(t, 0, 0.3);
    var size = Math.min(W * 0.19, H * 0.24);
    var css = font(size, 800);
    var titleLines = wrapLines(PLAN.title, css, W - margin * 2, 2);
    if (titleLines.length > 1) {
      size = Math.min(size, (W - margin * 2) / 5.1);
      css = font(size, 800);
      titleLines = wrapLines(PLAN.title, css, W - margin * 2, 2);
    }
    drawSpread("COREZ MOTION · " + PLAN.createdAt, margin, H * 0.2, Math.max(10, W * 0.009), FAINT, W * 0.004);
    var top = H * 0.36;
    for (var i = 0; i < titleLines.length; i += 1) {
      var p = ease(segment(local, 0.06 + i * 0.08, 0.72 + i * 0.08));
      ctx.font = css;
      var fit = Math.min(size, fitSize(titleLines[i], W - margin * 2, 800, size));
      wipeText(titleLines[i], margin, top + i * fit * 1.02, font(fit, 800), INK, p, "left", W - margin * 2);
    }
    var ruleP = ease(segment(local, 0.34, 0.8));
    ctx.fillStyle = LINE;
    ctx.fillRect(margin, top + titleLines.length * size * 1.02 + H * 0.03, W - margin * 2, 1);
    ctx.fillStyle = INK;
    ctx.fillRect(margin, top + titleLines.length * size * 1.02 + H * 0.03, (W - margin * 2) * 0.26 * ruleP, 1);
    var note = ease(segment(local, 0.48, 0.95));
    var noteCss = font(Math.max(18, W * 0.018), 300);
    drawText("A film made from a sentence.", margin, top + titleLines.length * size * 1.02 + H * 0.095, noteCss, DIM);
    drawSpread("TYPE IT.", margin, H * 0.885, Math.max(10, W * 0.009), FAINT, W * 0.004);
  }

  function drawBrief(t) {
    var margin = W * (ratio === "9:16" ? 0.08 : 0.06);
    var local = segment(t, 0.3, 0.56);
    drawSpread("01 / BRIEF", margin, H * 0.2, Math.max(10, W * 0.009), FAINT, W * 0.004);
    var line = PLAN.statements[0];
    var size = Math.min(W * 0.062, H * 0.105);
    var css = font(size, 700);
    var lines = wrapLines(line, css, W - margin * 2, 2);
    var top = H * 0.42;
    for (var i = 0; i < lines.length; i += 1) {
      var p = ease(segment(local, 0.1 + i * 0.1, 0.65 + i * 0.1));
      wipeText(lines[i], margin, top + i * size * 1.02, css, INK, p, "left", W - margin * 2);
    }
    var briefCss = font(Math.max(15, W * 0.016), 300);
    var briefLines = wrapLines(PLAN.brief, briefCss, W - margin * 2, 2);
    var briefTop = top + lines.length * size * 1.02 + H * 0.06;
    for (var j = 0; j < briefLines.length; j += 1) {
      drawText(briefLines[j], margin, briefTop + j * H * 0.028, briefCss, MUTED);
    }
    ctx.fillStyle = LINE;
    ctx.fillRect(margin, H * 0.875, W - margin * 2, 1);
  }

  function drawWords(t) {
    var margin = W * (ratio === "9:16" ? 0.08 : 0.06);
    var local = segment(t, 0.56, 0.82);
    drawSpread("02 / WORDS", margin, H * 0.2, Math.max(10, W * 0.009), FAINT, W * 0.004);
    var rowTop = H * 0.3;
    var rowHeight = H * 0.185;
    for (var i = 0; i < 3; i += 1) {
      var reveal = ease(segment(local, 0.06 + i * 0.14, 0.5 + i * 0.14));
      var y = rowTop + i * rowHeight;
      ctx.fillStyle = LINE;
      ctx.fillRect(margin, y, W - margin * 2, 1);
      drawText("0" + (i + 1), margin, y + rowHeight * 0.42, mono(Math.max(10, W * 0.009)), FAINT);
      var size = Math.min(W * 0.088, H * 0.13);
      var css = font(size, 800);
      var word = PLAN.keywords[i] || "COREZ";
      var fit = fitSize(word, W - margin * 2 - W * 0.06, 800, size);
      ctx.save();
      ctx.globalAlpha = reveal;
      ctx.translate((1 - reveal) * W * 0.05, 0);
      drawText(word, margin + W * 0.055, y + rowHeight * 0.72, font(fit, 800), INK);
      ctx.restore();
    }
    ctx.fillStyle = LINE;
    ctx.fillRect(margin, rowTop + 3 * rowHeight, W - margin * 2, 1);
  }

  function drawEnd(t) {
    var margin = W * (ratio === "9:16" ? 0.08 : 0.06);
    var local = segment(t, 0.82, 1);
    var size = Math.min(W * 0.18, H * 0.23);
    drawSpread("COREZ · MOTION", margin, H * 0.2, Math.max(10, W * 0.009), FAINT, W * 0.004);
    var title = "COREZ";
    var css = font(size, 800);
    var fit = Math.min(size, fitSize(title, W - margin * 2, 800, size));
    var reveal = ease(segment(local, 0.02, 0.42));
    ctx.save();
    ctx.globalAlpha = reveal;
    drawText(title, W / 2, H * 0.48, font(fit, 800), INK, "center");
    ctx.restore();
    var rule = ease(segment(local, 0.25, 0.65));
    ctx.fillStyle = LINE;
    ctx.fillRect(W / 2 - W * 0.045, H * 0.54, W * 0.09, 1);
    ctx.fillStyle = INK;
    ctx.fillRect(W / 2 - W * 0.045, H * 0.54, W * 0.09 * rule, 1);
    var line = ease(segment(local, 0.36, 0.8));
    ctx.save();
    ctx.globalAlpha = line;
    drawSpreadCenter("TURN IDEAS INTO WEBSITES, APPS & GAMES", H * 0.61, Math.max(11, W * 0.011), DIM, W * 0.0035);
    drawSpreadCenter("COREZ.PRO", H * 0.68, Math.max(11, W * 0.011), MUTED, W * 0.0045);
    ctx.restore();
    drawSpread("TYPE IT.", margin, H * 0.885, Math.max(10, W * 0.009), FAINT, W * 0.004);
  }

  function drawFrame(t) {
    var margin = W * (ratio === "9:16" ? 0.08 : 0.06);
    ctx.clearRect(0, 0, W, H);
    var bg = ctx.createRadialGradient(W / 2, H * 0.05, 0, W / 2, H * 0.05, H * 1.15);
    bg.addColorStop(0, "#15151c");
    bg.addColorStop(0.55, "#0a0a0e");
    bg.addColorStop(1, "#050507");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = LINE;
    ctx.fillRect(margin, H * 0.085, W - margin * 2, 1);
    ctx.fillRect(margin, H * 0.925, W - margin * 2, 1);
    drawSpread("COREZ / MOTION", margin, H * 0.062, Math.max(9, W * 0.008), FAINT, W * 0.0035);
    drawSpreadRight("DRAFT · " + ratio, W - margin, H * 0.062, Math.max(9, W * 0.008), FAINT, W * 0.0035);
    drawSpread("SILENT", margin, H * 0.955, Math.max(9, W * 0.008), FAINT, W * 0.0035);
    drawSpreadRight("COREZ.PRO", W - margin, H * 0.955, Math.max(9, W * 0.008), FAINT, W * 0.0035);

    if (t < 0.3) drawIntro(t);
    else if (t < 0.56) drawBrief(t);
    else if (t < 0.82) drawWords(t);
    else drawEnd(t);

    progressLine(margin, H * 0.94);
    beatPulse(margin, H * 0.94);
  }

  function setPlaying(next) {
    playing = next;
    playBtn.textContent = playing ? "Pause" : "Play";
    lastTime = performance.now();
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    var dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    if (playing) {
      elapsed += dt;
      if (elapsed > PLAN.duration) elapsed = 0;
    }
    drawFrame(elapsed / PLAN.duration);
    requestAnimationFrame(loop);
  }

  function restart() {
    elapsed = 0;
    drawFrame(0);
    setPlaying(true);
  }

  playBtn.addEventListener("click", function () { setPlaying(!playing); });
  restartBtn.addEventListener("click", restart);
  ratioBtn.addEventListener("click", function () {
    ratio = ratio === "16:9" ? "9:16" : "16:9";
    configure();
    drawFrame(elapsed / PLAN.duration);
  });

  exportBtn.addEventListener("click", function () {
    if (exporting) return;
    if (!canvas.captureStream || !window.MediaRecorder) {
      statusEl.textContent = "export not supported in this browser";
      return;
    }
    var types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    var mime = "";
    for (var i = 0; i < types.length; i += 1) {
      if (MediaRecorder.isTypeSupported(types[i])) { mime = types[i]; break; }
    }
    if (!mime) { statusEl.textContent = "no webm encoder in this browser"; return; }

    exporting = true;
    exportBtn.disabled = true;
    exportBtn.textContent = "Recording…";
    elapsed = 0;
    setPlaying(true);
    var stream = canvas.captureStream(30);
    var chunks = [];
    var recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3500000 });
    } catch (error) {
      exporting = false;
      exportBtn.disabled = false;
      exportBtn.textContent = "Export .webm";
      statusEl.textContent = "could not start the encoder";
      return;
    }
    recorder.ondataavailable = function (event) {
      if (event.data && event.data.size) chunks.push(event.data);
    };
    recorder.onstop = function () {
      var blob = new Blob(chunks, { type: mime });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "corez-motion-" + ratio.replace(":", "x") + ".webm";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      exporting = false;
      exportBtn.disabled = false;
      exportBtn.textContent = "Export .webm";
      statusEl.textContent = "saved .webm · " + Math.round(blob.size / 1024) + " KB";
      try {
        window.parent.postMessage({ type: "corez:motion-export", name: anchor.download, size: blob.size, ratio: ratio }, "*");
      } catch (error) { /* same-origin preview */ }
    };
    recorder.start();
    setTimeout(function () { if (recorder.state !== "inactive") recorder.stop(); }, (PLAN.duration + 0.25) * 1000);
  });

  configure();
  var initialParam = parseFloat(new URLSearchParams(location.search).get("t"));
  if (Number.isFinite(initialParam)) {
    elapsed = clamp01(initialParam) * PLAN.duration;
    playing = false;
    playBtn.textContent = "Play";
  }
  drawFrame(elapsed / PLAN.duration);
  requestAnimationFrame(loop);
  window.__COREZ_MOTION__ = { plan: PLAN, canvas: canvas };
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
      "Tell me what the film is for and I’ll draft it — for example:",
      "",
      "> @motion a 15-second monochrome launch film for a coffee brand, 120 BPM, 9:16",
      "",
      "You can include the subject, length, aspect ratio and pace. I’ll put a playable draft in the preview canvas, with an **Export .webm** button.",
    ].join("\n");
  }

  const plan = buildMotionPlan(clean);
  const html = buildMotionHtml(plan);
  const ratioLabel = plan.ratio === "9:16" ? "9:16 portrait" : "16:9 wide";

  return [
    `Draft ready — **${plan.title}** · ${plan.duration}s · ${ratioLabel} · ${plan.bpm} BPM.`,
    "",
    "It’s open in the preview canvas: press **Play**, switch **16:9 / 9:16**, or **Export .webm** to save a silent video clip. **Publish** in the canvas shares the playable motion page. This first pass is template-driven and silent; audio and a server-rendered MP4 are the next step.",
    "",
    "Send a new `@motion` brief to change the title, words, pace or ratio.",
    "",
    "```html",
    html,
    "```",
  ].join("\n");
}
