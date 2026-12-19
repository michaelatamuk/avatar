# 0003 — Lightweight illustrated companion face for personas without a photo

- **Status:** accepted
- **Context:** Personas without a photo previously showed a static monogram in the presence card.
  The plan asks to evaluate a lighter 2D/3D companion mode alongside the photo + MuseTalk video
  pipeline (plan H3).
- **Options considered:**
  1. Bundle a external rigged 2D/3D runtime and sample models — richer motion, but adds heavy runtime
     dependencies, model-specific licences and asset provenance requirements; sample models
     cannot be shipped without separate licence review.
  2. Ship an original inline SVG illustrated face driven by the existing presence state and
     emotion/gesture side-channel (`emotion-*`, `gesture-*`, `is-thinking`, `is-speaking`).
     Zero extra runtime, works on CPU-only installs and in calm/reduced-motion modes, and keeps
     all artwork original to this repository.
  3. Keep only the monogram — simplest, but makes no-photo personas feel static.
- **Decision:** implement option 2 as the lightweight companion stage
  (`web/src/components/CompanionFace.tsx` + CSS), while keeping the photo/MuseTalk pipeline for
  photoreal lip-sync. The SVG face is drawn from scratch for Avatar (no third-party assets) and
  animates blinking, idle gaze drift, a talking mouth while the persona speaks, emotion-driven
  brows/cheeks/mouth and a soft float. Existing card gesture animations (nod, wave, lean-in,
  tilt) continue to apply around the face.
- **Accessibility:** the SVG exposes `role="img"` with an `aria-label` naming the persona; calm
  mode hides the presence panel as before, and the global `prefers-reduced-motion` rule
  effectively disables the animations.
- **Deferred:** a pluggable rigged 2D/3D runtime engine remains a future option behind an explicit
  asset/licence review; the side-channel vocabulary (`emotion`, `intensity`, `gesture`, `pause`)
  is already engine-agnostic so another renderer can consume it later without changing chat.
