# 0002 — Clean-room implementation, licensing and originality policy

- Status: accepted
- Date: 2026-12-19
- Supersedes: nothing; complements [0001-foundation](0001-foundation.md)

## Context

Avatar operates in a busy category (open-source talking-avatar servers, commercial digital-human
platforms, companion apps). During planning we reviewed many public projects and products to
understand user needs, protocols and pitfalls (see `docs/plan.md`). Those reviews must never turn
into copied code, copied assets, copied marketing text or confusingly similar branding.

Copyright protects concrete expression (source code, artwork, text, UI screenshots, assets) — not
ideas, features or common interaction patterns. Trademark and passing-off law protect names,
logos and brand identity. Model weights and bundled binaries carry their own licenses.

We want a reviewer, a competitor or a user to be able to see clearly that Avatar is an
independent implementation with its own voice and design.

## Decision

1. **Independent implementation.** Every line of Avatar source code, every prompt, scenario pack,
   document, SVG/JPEG/GIF asset and UI component is written or generated inside this repository by
   the Avatar team. We may read public documentation, READMEs and architecture descriptions to
   learn requirements; we do not copy source code, UI layouts, icons, screenshots, prompts or
   datasets from other projects — including permissively licensed ones.
2. **No restricted code.** No GPL/AGPL/SSPL/non-commercial/restricted-license code is copied or
   adapted into Avatar. Where a feature pattern comes from a project with such a license (for
   example CyberVerse or Duix/HeyGem), it is re-implemented from scratch from the publicly
   described behaviour, or replaced with a permissively licensed library.
3. **Libraries over copy-paste.** Third-party functionality is consumed through package managers
   with its license recorded in [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) and in the
   SBOM. If a small upstream bug fix is ever needed, prefer updating the dependency; otherwise
   record the source, license and attribution in the commit and notices.
4. **Model weights are reviewed separately.** Code license ≠ weight license. Qwen3-TTS,
   faster-whisper/Whisper and MuseTalk are used via their own packages/scripts; any extra
   checkpoints downloaded by setup scripts (VAE, face parsing, whisper components, ffmpeg build)
   are noted in `THIRD_PARTY_NOTICES.md` and must be re-verified before commercial redistribution
   or a paid hosted offering.
5. **Original copy and identity.** README text, product taglines, banner artwork, icon set,
   persona names/prompts (Nova, Vera, Atlas, Lyra), coach scenarios, UI microcopy and release
   notes are original. We do not use competitor names/logos as our branding, do not market Avatar
   as an "X clone", and do not reuse competitor screenshots or marketing phrases. Built-in persona
   names avoid sounding like avatar-engine or competitor trademarks (the presenter persona was
   renamed from "Muse" to "Lyra" to avoid closeness to the MuseTalk engine name).
6. **Transparent research, separate from product surface.** Competitor/peer names may appear only
   in research/planning/legal documents (`docs/plan.md`, `docs/positioning.md`,
   `THIRD_PARTY_NOTICES.md`, this decision). They must not appear in the shipped studio UI, API
   responses, README, marketing copy or code. `scripts/check_originality.py` enforces this on all
   shipped surfaces and runs in CI.
7. **Facts stay checkable.** Product claims in README/docs describe what is implemented and
   tested; "category-standard" patterns are acknowledged as such in `docs/positioning.md` rather
   than claimed as inventions.
8. **Review gate for every new slice.** Before merging a feature inspired by a studied project,
   the author asks: (a) is any code/asset/text copied? (b) is a new dependency or model license
   recorded? (c) could a user confuse our naming/UI with the source? (d) does the originality
   check still pass? For the planned WebRTC media gateway (A1) this means using a library such as
   `aiortc`/`wrtc` or writing our own code — never pasting Mynah/CyberVerse handlers.

## Consequences

- Some features take slightly longer to build because we re-implement patterns ourselves.
- The public repository can honestly cite its research and still be defended as original work.
- `THIRD_PARTY_NOTICES.md`, `docs/positioning.md` and `scripts/check_originality.py` become
  release-blocking artifacts updated with each release (and at v0.1.0).
- If a future contributor submits code or assets that appear copied, the review gate requires
  rejection or clean-room replacement before merge.

## Alternatives considered

- **Copy MIT/Apache code with attribution for speed.** Rejected: even where legally allowed, it
  muddies authorship and makes "they copied X" criticism likely; using libraries directly gives
  the same speed with cleaner provenance.
- **Hide all research references.** Rejected: transparency is a trust feature, and the research
  documents are useful to contributors. Keeping references to research docs and off shipped
  surfaces balances honesty and originality.
