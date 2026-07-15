---
name: explainer-video
description: "Generate an animated narrated explainer video (MP4). Claude writes a custom HTML animation page tailored to the topic, then the skill handles voiceover, recording (Playwright), and merging (ffmpeg). Use when the user says \"make an..."
id: explainer-video
type: skill
title: "Explainer Video"
action: execute
category: creative-and-design
domain: explainer-video-family
license: "MIT"
source_ref: "skill-provenance:explainer-video"
modified: true
aliases: ["codex-secondary","explainer-video-orpheus"]
---

## Retained compatibility behavior

This skill consolidates 3 reviewed variants. Before execution on a provider, host, version, or backend named below, read its retained variant reference; its stricter approval, safety, trigger, failure, and validation behavior remains binding.

- [codex-secondary](references/variants/codex-secondary.md)
- [explainer-video-orpheus](references/variants/explainer-video-orpheus.md)

Retained review requirements:

- Keep the current multi-backend explainer-video skill; preserve Edge defaults and the old codex-secondary ID as a direct alias with provenance.
- Keep the verified multi-backend explainer-video runtime; attach the unique Orpheus notes as a backend resource and route the Orpheus alias directly to it without duplicating the common workflow.
- Record both source paths and hashes in provenance; do not copy duplicate wrappers into the survivor body.
- Use the existing explainer-video superset as survivor; keep Edge as default and move Orpheus details into a directly referenced backend section/resource. Both old IDs resolve directly to the survivor.

# Explainer Video Skill

End-to-end pipeline: **topic → custom HTML page (you write) → MP4**.

Each video gets its own visual language designed around its topic. A CRISPR video shouldn't look like a quantum computing video shouldn't look like a supply chain video. Design something fresh every time; the skill handles the plumbing.

## Pipeline

```
1. Claude writes the narration script
2. Claude writes a complete custom HTML page (with GSAP animations)
3. Pipeline generates voiceover via the selected TTS backend
4. Pipeline measures audio duration and injects it into the page
5. Page reads window.__AUDIO_DURATION and scales scene timing
6. Pipeline records the page playback via headless Chromium
7. Pipeline merges the recorded video + voiceover MP3 into final MP4
```

## Prerequisites

- `ffmpeg` on PATH
- Run once from this skill's directory: `cd lib && npm install --silent`

No API keys or accounts are required for the default voiceover path, which uses Microsoft Edge's
free neural TTS endpoint. Local backends are available for Orpheus and Pocket TTS.

## How Claude should invoke this skill

### Step 1 — Clarify

Briefly ask the user for: topic, length (60-90s default), TTS backend if they care (`edge` default), voice, and any tone notes. Don't over-ask — sensible defaults are fine.

Natural backend phrases:
- "using Orpheus" → run with `--tts orpheus`; default voice `tara`; built-ins include `tara`, `leah`, `jess`, `leo`, `dan`, `mia`, `zac`, `zoe`.
- "using Pocket TTS" or "using Pocket" → run with `--tts pocket`; default voice `alba`; built-ins include `alba`, `anna`, `charles`, `michael`, `mary`, `jane`, `lola`, `estelle`, `juergen`, `rafael`, `giovanni`, and others.
- "with voice /path/to/voice.wav" while using Pocket → pass that file path as `--voice`; Pocket uses it as the clone/conditioning audio.
- No backend mentioned → use `--tts edge`; default voice `brian`.

### Step 2 — Write the script

150–220 words for 60–90s. TTS-friendly:
- Numbers as words ("three hundred", not "300")
- Em dashes (—) and ellipses (...) for natural pauses
- Short sentences; vocal variety
- Save it to `<workdir>/script.txt`

### Step 3 — Write a custom HTML page

Save to `<workdir>/page.html`. The HTML must satisfy this **contract**:

1. **Viewport: 1280×720.** Set html/body width/height explicitly.
2. **Load GSAP:** `<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>`
3. **Read `window.__AUDIO_DURATION`** (seconds, float) — the pipeline injects this before the page runs. Use it to scale your animation timing so visuals stay synced to the voiceover.
4. **Set `window.__done = true`** when your animation finishes. The pipeline waits for this flag.
5. **No external network requests** other than the jsdelivr GSAP CDN — pipeline runs headless and won't have arbitrary network.

Everything else is up to you: design language, animation style, scene structure, palette, typography, illustrations, motion. Build what fits the topic.

See `examples/quantum.html` for one reference implementation. Don't copy it — design something fresh for the new topic.

### Step 4 — Run the pipeline

From this skill's directory:

```bash
node lib/pipeline.js \
  --html /path/to/page.html \
  --script /path/to/script.txt \
  --tts edge \
  --voice brian \
  --out /path/to/output.mp4
```

Or with a single config JSON:
```json
{
  "title": "My Explainer",
  "tts": "edge",
  "voice": "brian",
  "script": "Full narration...",
  "html": "/abs/path/to/page.html"
}
```
Run with `--config /path/to/config.json --out output.mp4`.

**Audio caching.** Voiceover MP3s are cached by `sha256(voice + script)` at `~/.cache/explainer-video/voice/<hash>.mp3`. Re-running with the same script + voice reuses the cached MP3 (faster startup). Iterate freely on visuals.

To reuse a specific audio file (e.g. one you generated externally), pass `--audio path/to.mp3` and TTS is skipped entirely.

### Step 5 — Report

Give the user the output path. Offer to iterate on script, voice, or visual design.

## TTS Backends And Voices

### Edge TTS

Friendly names map to Azure neural voices:

`brian` (calm documentary) · `adam` (deep authoritative) · `rachel` (warm friendly) · `sarah` (confident modern) · `antoni` (younger energetic) · `emma` · `ryan` (British) · `sonia` (British)

You can also pass any Azure neural voice ID directly (e.g. `en-GB-RyanNeural`, `en-AU-NatashaNeural`, `es-ES-ElviraNeural`).

### Orpheus

Use `--tts orpheus`. Default voice is `tara`; other built-ins are `leah`, `jess`, `leo`, `dan`, `mia`, `zac`, and `zoe`. Requires the local Ollama model named by `ORPHEUS_MODEL` (default `orpheus-tts-local`) and Python dependencies for the SNAC decoder.

### Pocket TTS

Use `--tts pocket`. Default voice is `alba`. Pocket supports predefined voices such as `anna`, `alba`, `charles`, `michael`, `mary`, `jane`, `lola`, `estelle`, `juergen`, `rafael`, and `giovanni`.

For voice cloning/conditioning, pass an audio file as the voice:

```bash
node lib/pipeline.js --html page.html --script script.txt --tts pocket --voice /path/to/anna.wav --out video.mp4
```

For the server path, start Pocket with:

```bash
uvx --with soundfile pocket-tts serve
```

or:

```bash
scripts/start-pocket-tts.sh
```

## Design tips for the HTML you write

- **Match the topic's emotional register.** Quantum → cosmic, mysterious. CRISPR → biological, precise. History → editorial, restrained. Climate → urgent, grounded.
- **Use GSAP timelines** to coordinate entrance/exit/hold for each scene.
- **Kinetic typography** (word-by-word stagger, character splits) reads well at 1280×720.
- **Time the animation to AUDIO_DURATION.** If you have 5 scenes, distribute proportionally to script segments — not equal slices.
- **Avoid arbitrary stock-feel motion.** Make every animation reinforce a specific idea from the narration.
- **Flat colors render well.** Heavy gradients/glows can flash during the headless capture.
- **Keep CSS animations smooth** — Playwright records at ~25fps.

## Gotchas

- The pipeline injects `<script>window.__AUDIO_DURATION=…</script>` just before `</head>`. Make sure your page has a `</head>` tag.
- If your animation never sets `window.__done = true`, the pipeline will timeout after `audioDur + 30s`.
- Render time ≈ realtime (60s of video takes ~60s to record).
