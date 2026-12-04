# @motion — the Corez motion director

`@motion <brief>` turns one sentence into a short, playable motion film. It runs
entirely in the browser: no model round-trip, no external assets, no network
requests in the generated page.

## What the brief controls

The brief is parsed into a creative direction, then a film plan:

| Input | Effect |
| --- | --- |
| Subject (`for a coffee brand`, `about climate change`) | Title, tagline, statement and three-word spine |
| `called X` / `named X` / `X for …` | Brand becomes the title and the end card |
| Mood (`monochrome`, `cinematic`, `playful`, `calm`, `brutalist`, `neon`, `luxury`, `retro`…) | Chooses the art world and palette |
| Colour (`gold`, `blue`, `green`, `pink`, `teal`…) | Overrides the accent colour |
| `NN seconds` / `NN-second` | Duration, clamped to 6–20s |
| `NNN BPM` | Pace and the cut grid, clamped to 80–160 |
| `9:16` / `vertical` / `reels` | Portrait film; otherwise 16:9 |
| Named brand + category | Category-aware copy and a brand end card |

Examples:

```text
@motion a 15-second monochrome launch film for a coffee brand, 120 BPM, 9:16
@motion a 20-second cinematic teaser for a fitness app called Pulse, 140 BPM
@motion a 12-second playful film for a bakery, 9:16
@motion a 10-second brutalist film for a music festival
@motion a film about climate change
```

## White-label by default

Nothing with the Corez name, wordmark or URL is burned into the film. The slate,
scene labels, end card and export filename all belong to the client's title
(`coffee-9x16.webm`, not `corez-motion-coffee-9x16.webm`). Corez appears only in
the chat message that delivers the draft, never in the deliverable itself.

## Art worlds

Each world is a complete direction, not a skin: palette, display/body type,
composition anchor, transition, backdrop texture, motion easing and soundtrack
mood.

| World | Best for | Look |
| --- | --- | --- |
| Noir Editorial | monochrome, luxury, cinematic, watches | near-black, serif display, brass accent, grain and dust |
| Editorial Warmth | coffee, bakeries, food, editorial | cream paper, serif display, terracotta rules, giant study number |
| Kinetic Pop | playful, bold, launches, fitness | off-black, condensed caps, acid/orange blocks, hard cuts |
| Signal Grid | tech, AI, crypto, gaming | deep navy, HUD labels, perspective grid, cyan accents, scan wipe |
| Organic Calm | skincare, wellness, climate, calm | bone/sage/clay gradients, soft type, breathing blobs |
| Brutalist Signal | music, streetwear, events, sport | black/hazard yellow, condensed caps, tape stripes, split-colour end card |
| Riso Print | studios, print, retro, culture | cream/red/blue, offset type shadows, halftone dots, slide cuts |
| Chrome Future | auto, hardware, futuristic luxury | dark chrome, thin arcs, metallic sweep, silver gradients |

No two directions share the same typography stack, so a new brief reads as a
new film rather than the same template with a new title.

## Structure

- **Beat-snapped scenes.** The scene count follows the length (3 scenes up to
  8s, 4 up to 16s, 5 above that) and every internal cut lands on a beat of the
  selected BPM.
- **Subject-first script.** Hook, statement, three-word spine, format slate and
  end card are written from the category and subject; the old Corez slogan
  filler (`TYPE IT`, `Made from a sentence`, `COREZ` keyword rows) is gone.
- **Generated score.** `OfflineAudioContext` renders a deterministic mood-based
  cue (kick/clap/hats, bass, pads, plucks, riser) at the film's BPM. It is off
  until **Sound on** (browser autoplay rules) and is mixed into the export.
- **Video export.** MediaRecorder captures the canvas at 30 fps plus the score's
  audio track as VP9/Opus WebM. If the browser cannot encode audio it records a
  silent video and says so.

## Playback and accessibility

- Autoplays visuals; sound starts from the user's **Sound on** click.
- Play/pause, restart, timeline seek, aspect switch and keyboard shortcuts
  (`Space`, `R`, `S`, `E`).
- `prefers-reduced-motion` starts on a settled poster frame with playback
  paused.
- The canvas has an accessible name and the film's script is available to
  screen readers as a hidden transcript.

## Determinism

The same brief produces the same plan (`world`, palette, copy, scenes, score
parameters), so the preview and an export agree. The plan is a pure function of
the brief plus the current date for the slate.

## Files

- `src/services/ai/motionPipeline.js` — brief parser, director, plan builder,
  generated composition, score and export.
- `src/services/aiService.js` — routes `@motion` to `runMotionCommand` before
  any network/model call.
- `tests/motion-command.test.js` — plan, variety, beat-grid, copy, safety and
  embedded-renderer checks.
