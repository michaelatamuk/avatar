# Avatar hero banner — alternative concepts

> **Decision (2026-12-19): Concept 03 — A Room of Your Own was chosen** as the
> README hero because its card-stack panel feels like a friendly mobile product
> and leads with privacy, consent and staying in charge. The portrait is a
> real lip-synced **speaking frame** from a warm greeting clip generated with
> the same MuseTalk pipeline (Uncle Fu voice: "Hey there! So glad you stopped
> by. Tell me, how has your day been so far?", t = 2.50 s), chosen by the
> project owner for a natural, flattering open smile while speaking, and saved
> as [`host-speaking-frame.jpg`](../assets/hero-concepts/host-speaking-frame.jpg),
> so the `SPEAKING` badge matches the face. The chosen draft is baked to
> [`docs/assets/banner-hero-v2.jpg`](../assets/banner-hero-v2.jpg) (1200×600),
> [`banner-hero-v2-2x.jpg`](../assets/banner-hero-v2-2x.jpg) (2400×1200) and
> [`banner-hero-v2-social.jpg`](../assets/banner-hero-v2-social.jpg) (1280×640
> social preview); `README.md` uses `banner-hero-v2.jpg` (the new name busts
> GitHub's image cache). The earlier `banner.svg` remains in the repo as the
> previous hero. Everything below is the original exploration.

Design exploration for the GitHub README hero. Three of the concepts
below are drafted as lightweight SVG mockups in
[`docs/assets/hero-concepts/`](../assets/hero-concepts/), each with a baked
1200×600 preview image.

**Design brief applied here:** the hero must feel warm and human first. It is
not a technical diagram or a feature sheet. No stack names, model names,
protocols, terminals, code, file paths, pipeline charts or infrastructure
motifs in the copy or the visuals. The message is what a person gets: a private
AI presence you can talk to, that listens, speaks with a face and a voice,
remembers what matters, helps you practise or get things done, and stays under
your control.

---

## 1. Critique of the current banner

The current file is [`docs/assets/banner.svg`](../assets/banner.svg): a
1600×520 night-studio poster, displayed full-width at the top of the README.

### What works

- **On-brand mood.** Graphite backdrop, ivory type, rose `#ff5d8f` and mint
  `#8fe3c8`, a faint grid, and a rose→mint hairline along the top edge. It
  feels like the same studio as the app.
- **A real brand lockup.** Reticle tile, tracked `AVATAR` wordmark and the
  `PRIVATE · SELF-HOSTED` pill give the top-left corner a recognisable anchor.
- **A good headline.** “Your own AI presence — with a face, a voice and a
  memory.” is the README's own promise, and colouring *face* rose and *voice*
  mint is a neat, legible device.
- **One human moment.** “Good evening. Ready when you are.” is the warmest
  thing in the banner and the right tone for the product.
- **Clean craft.** Self-contained gradients, accessible `<title>`/`<desc>`, and
  a small file.

### What could be stronger for a README hero

1. **It shows a glyph where it promises a face.** The right-hand card is a
   reticle, a waveform and a status pill. It is tasteful, but it is also the
   exact visual language of dozens of generic voice-assistant and
   “AI companion” repositories. Avatar's most disarming asset — a real,
   smiling person on camera in a calm studio — is absent, so the banner says
   “AI presence” while looking like an audio dashboard.
2. **The copy drifts into a spec sheet.** The five chips (`Voice in 10
   languages`, `Voice cloning`, `Lip-synced video`, `Presenter MP4`, `Tools
   with approval`) read like a product matrix. `Presenter MP4` is plumbing,
   not a feeling; `Voice cloning` sounds faintly clinical next to the
   trust-building idea of consent; the chips compete with the subhead for the
   same job. The human benefits (company, practice, a helping hand, being in
   charge) never appear.
3. **It gets small quickly.** The 1600×520 canvas is 3.08:1, far wider than
   the ~2:1 shape of GitHub's social preview (1280×640 / 1200×630). At a
   typical ~900 px README column it scales to 56%: the headline is fine
   (~35 px), but the subhead drops to ~11.5 px, the chips to ~7.6 px, the
   pill to ~6.5 px and the `SPEAKING` / `VOICE ON` labels to ~6 px. In the
   current banner the chips, pills and subhead are carrying key information
   at sizes that stop being readable on a phone width (≈ 600 px, where they
   fall to 5–8 px). As a social card the 3:1 strip either letterboxes or gets
   cropped.
4. **No single focal point.** Headline, five chips, two status pills, a
   waveform, a reticle and a greeting bubble all ask for attention. At
   thumbnail size the eye has nowhere to land first.
5. **The privacy and control story is only a badge.** `PRIVATE ·
   SELF-HOSTED` is present, but nothing visual reassures the reader that
   it asks before acting, remembers only what you choose, or lives on your
   own machine. That is the part that separates Avatar from a demo reel.
6. **Redundant status.** `SPEAKING` and `VOICE ON` both describe the same
   state; one would do.

### What to keep

The night-studio palette, the reticle-tile lockup, the top gradient hairline,
the rose-for-face / mint-for-voice colour coding, the `PRIVATE · SELF-HOSTED`
pill, and a single warm greeting line. All three drafts keep these.

---

## 2. Concepts at a glance

| # | Concept | Hook | Real face? | Copy weight | Assets | Difficulty |
|---|---|---|---|---|---|---|
| 01 | **The Face Is the Interface** ★ | A smiling host, a greeting, three quiet promises | Yes, large | Light | SVG + portrait | S |
| 02 | **No More Text Box** ★ | A grey chat card vs. a presence that steps out of it | Yes, medium | Light | SVG + portrait | S |
| 03 | **A Room of Your Own** ★ | A private space with promises to remember, ask and yield | Yes, medium | Medium | SVG + portrait | M |
| 04 | **A Look Inside the Studio** | Real product screen, framed warmly | Yes, in screenshot | Light | Screenshot + SVG/raster | M |
| 05 | **From a Photo to a Presence** | Before → after story in three acts | Yes, twice | Light | SVG + portrait | M |
| 06 | **It Listens. It Speaks. It Remembers. It Asks First.** | Four promises staged as a friendly exchange | Yes, small | Medium | SVG + portrait | M–L |
| 07 | **Big Hello** | One oversized warm greeting + portrait medallion | Small medallion | Very light | SVG + portrait | S |
| 08 | **Pick Your Persona** | Four friendly ways to be there | Optional tiny | Medium | SVG only | M |
| 09 | **Take a Bow** | A warm on-air strip for people with something to say | Yes, filmstrip | Light | GIF/MP4 frames + SVG | M–L |
| 10 | **A Little Alive** | A calm presence card with gentle motion | No (reticle) | Light | SVG only, animated | M |

★ = drafted in `docs/assets/hero-concepts/` and recommended top three.

All copy suggestions below are written in plain, warm language. “Self-hosted”
is kept only inside the small brand pill, for continuity with the README
badges and the current banner; a softer plain-language alternative is
`PRIVATE · ON YOUR OWN MACHINE`.

---

## 3. The concepts in detail

### 01 · The Face Is the Interface ★ (draft)

**Concept.** Make the face the hero. A real, smiling host sits in a warm
night-studio frame with a voice waveform and one friendly greeting; three
quiet promises (“Private by design”, “Consent first”, “You stay in charge”)
replace the feature chips. The reader feels what Avatar is before reading a
single spec.

**Composition (1200×600).**

- Full-bleed night-studio background: graphite `#0c0b10` → `#12101a`, a rose
  glow behind the portrait (centre 960, 280), a faint mint glow bottom-left,
  a 40 px grid at 3.5% ivory, and the 4 px rose→mint gradient line along the
  top edge.
- Left column (x = 72–630): lockup at y = 52–104 (52 px rose reticle tile,
  23 px `AVATAR` wordmark with 5.5 px tracking, `PRIVATE · SELF-HOSTED`
  pill). Headline 64 px / 800 at y = 196 and 266: “Your own AI” /
  “presence.” (rose full stop). Second tier 30 px / 700 at y = 324: “With a
  face, a voice and a memory.” (*face* rose, *voice* mint). Subhead 18 px,
  two lines at y = 376 / 402. Inline trust row 15 px / 600 at y = 455 with
  mint, rose and amber dots.
- Right stage (x = 672–1232, y = 76–528; bleeds 32 px off the right edge):
  rounded 34 px card holding the portrait (centre x ≈ 952), a rose-black
  gradient scrim over the lower half, a `● SPEAKING` pill top-left, a
  26-bar rose→mint waveform (x = 704–984, centre y ≈ 428), and a floating
  greeting bubble overlapping the card's lower-left edge (x = 640, y = 472,
  400×58). A dashed mint reticle orbit (r = 272) and a faint rose ring peek
  above and below the card, with two small accent dots.

**Copy.**

- Headline: **“Your own AI presence. With a face, a voice and a memory.”**
- Subline: “Talk, listen, and watch it speak. It remembers what matters —
  private, on your own machine, and always under your rules.”
- Supporting: “Private by design · Consent first · You stay in charge”;
  bubble “Good evening. Ready when you are.”; pill `PRIVATE · SELF-HOSTED`.

**Palette & typography.** Night studio: `#0c0b10` / `#13111b` / ivory
`#f5f0e8`; rose `#ff5d8f`–`#ff83a8` for warmth and the face; mint `#8fe3c8`
for voice and privacy; amber `#f5c26b` only as the control dot. System UI
sans, weights 800 (display) and 600–700 (support). Cascadia
Code / Consolas mono for small badges only.

**Asset needs.** SVG only plus the allowed portrait
(`https://michaelatamuk.github.io/assets/photos/1CAM0786-800.jpg`, cropped
into a 678×452 window). No screenshot.

**Pros.** Instant human hook and the warmest first impression of the set;
keeps the established brand line, lockup and mood; mirrors the live studio;
large type and few words survive a 400–600 px thumbnail; lowest production
risk.

**Cons.** One host photo carries the whole banner — it could read as “one
person's demo” rather than a product (a small “Michael · your host” caption or
rotating portrait can fix this). The 32 px bleed at the right edge should be
kept in mind for crops. The remote portrait does not load when the SVG is
used through `<img>` (see §6).

**Difficulty.** S.

---

### 02 · No More Text Box ★ (draft)

**Concept.** Turn the README's own opening line into a picture. On the left,
a dim, dashed chat card answers like every other assistant; an arrow leads
to a warm, lit portrait card that “steps out” of the box, with camera
brackets, a waveform and a greeting.

**Composition (1200×600).**

- Background as above, with a rose glow centred behind the right card and
  the 4 px gradient hairline on top. Lockup top-left (y = 40–86), no
  top-right text.
- Headline block (x = 72): muted line 30 px / 700 at y = 142 (“Most AI
  assistants stop at the text box.”); display line 66 px / 800 at y = 214
  (“Avatar steps out of it.”, *steps out* in a rose→mint gradient); subline
  18.5 px at y = 254.
- Lower band (y = 288–574): **left card** x = 72–428 (356×272, rx 24,
  dashed border, desaturated): three grey dots, `JUST TEXT` tag, a user
  bubble “Hi there”, a flat grey reply “Hello! How can I help you today?”,
  two placeholder bars and an inert input “Type a message…”. **Transition**
  at x = 446–523, y = 440: rose→mint arrow with a mint arrowhead. **Right
  card** x = 544–1128 (584×272, rx 28): the host portrait, rose-to-mint
  scrim, `● SPEAKING` pill top-left, 16-bar waveform bottom-right, greeting
  bubble bottom-left, and four rose/mint camera brackets 8 px outside the
  corners. Labels above the cards at y = 288: `THE TEXT BOX` (dim square
  marker) and `● AVATAR` (rose).
- Deliberate colour logic: the left side carries no rose or mint; all warmth
  belongs to the right side.

**Copy.**

- Headline: **“Most AI assistants stop at the text box. Avatar steps out of
  it.”**
- Subline: “A private AI presence with a face, a voice and a memory — on
  your machine, under your control.”
- Supporting: mock exchange “Hi there” / “Hello! How can I help you
  today?”; bubble “Good evening. Ready when you are.”; labels `THE TEXT BOX`
  / `AVATAR`.

**Palette & typography.** Night studio plus a desaturated grey-violet for
the “old way” card. Display 66 px / 800; supporting 30 px / 700; mono only
for the two card labels and the `SPEAKING` badge.

**Asset needs.** SVG only plus the portrait (584×389 crop, face centred at
x ≈ 836). No screenshot.

**Pros.** A clear point of view with a visual punchline that still works at
400 px; the before/after reads even without the subline; the right half
rewards the eye with colour and a smile; the message is immediately
understandable to non-technical readers.

**Cons.** The left “other assistant” card is intentionally dull and could be
mistaken for Avatar's own UI if the labels are missed; the face is smaller
than in Concept 01; the remote portrait caveat in §5 applies.

**Difficulty.** S.

---

### 03 · A Room of Your Own ★ (draft)

**Concept.** A private studio of one's own. The host portrait lives inside a
softly bounded “Your own private space” panel, beside three plain-language
promises that make Avatar different: it remembers what matters, a voice is
cloned only with permission, and it asks before it acts.

**Composition (1200×600).**

- Background with a rose glow top-left, a mint glow behind the panel, grid
  and the top gradient hairline. Lockup top-left (y = 44–90).
- Left column (x = 70–610): three-line headline 57 px / 800 at y = 168, 234,
  300: “A face. A voice.” (*face* rose, *voice* mint) / “A memory. Yours.” /
  “On your machine.” (*your machine* mint). Subhead 18 px at y = 348 / 372.
  Chips row at y = 406–442 (h 36): “A friendly chat” (rose dot), “Practice &
  feedback” (mint dot), “Help with tasks” (amber dot). Caption 15 px at
  y = 490: “Pick a persona — or dream up someone new.”
- Right panel (x = 642–1142, y = 50–550): a dashed mint boundary (500×500,
  rx 42) around a card (656–1128, 64–536, rx 32, `#13111b`). Header at
  y ≈ 100: mint dot + “Your own private space” (14.5 px / 700) on the left,
  `PRIVATE BY DESIGN` mono on the right, hairline at y = 116.
  - Portrait window x = 680–880, y = 132–456 (200×324, rx 22) with
    `● SPEAKING` pill, rose→mint waveform and caption “Michael · your host”
    at y = 481.
  - Card stack x = 896–1104: **MEMORY** (y = 132–230): “Remembers what
    matters” / “the little things you share”. **CONSENT FIRST**
    (y = 240–340): ticked box, “A voice is cloned only with your
    permission.” and “change or remove it anytime”. **YOU STAY IN CHARGE**
    (y = 350–470, amber-tinted): “It asks before it acts.”, the example
    “buy milk and call mom”, and `Decline` / `Approve` buttons.
  - Footer hairline at y = 488, then “your conversations, memories, photos
    and voice — kept close” at y = 512.

**Copy.**

- Headline: **“A face. A voice. A memory. Yours. On your machine.”**
- Subline: “A private AI presence that listens, speaks, and remembers what
  matters — and always keeps you in charge.”
- Supporting: chips “A friendly chat · Practice & feedback · Help with
  tasks”; caption “Pick a persona — or dream up someone new.”; panel copy as
  above.

**Palette & typography.** Night studio base. Rose = memory, mint = consent
and the privacy boundary, amber = approval only. Headline 57 px / 800; cards
11–13.5 px; mono reserved for card labels (9.5 px) and the footer.

**Asset needs.** SVG only plus the portrait (486×324 source window cropped
into the 200×324 frame, face centred at x = 780).

**Pros.** Turns privacy, consent and the Approve / Decline pause into warm,
human promises instead of spec terms; gives the README an angle no generic
AI-avatar banner occupies; still leads with a real face; previews a real
moment from the product.

**Cons.** The busiest of the three: three small cards and a panel header mean
some supporting text is ~9.5–11 px at full size (about 7–8 px at 900 px), so
it must be treated as texture-level detail rather than reading copy; the face
is smaller than in 01/02; the card column has the tightest cross-font margins.

**Difficulty.** M.

---

### 04 · A Look Inside the Studio

**Concept.** Show the real thing. A warm headline sits beside a real screen
of the night studio — the host on camera, a spoken reply in progress, memory
and voice within easy reach.

**Composition (1200×600).**

- Left column x = 72–470: lockup at top; headline 50 px / 800 at y = 180,
  238, 296; subline 18 px at y = 342 / 366; small caption at y = 420 (“A
  real screen from the studio.”); a single `PRIVATE · SELF-HOSTED` pill at
  y = 452.
- Right window x = 500–1140, y = 86–536 (640×450, rx 24, 1.5 px `#2c2738`
  border, soft rose glow): a real crop of `studio-demo.jpg` focused on the
  host portrait and the reply panel. Dim the far-left sidebar and the bottom
  input with a translucent wash so the portrait and message carry the frame;
  overlay a `● SPEAKING` pill at the window's top-left and a short greeting
  bubble bottom-right; a rose→mint hairline runs along the window's top
  edge.

**Copy.**

- Headline: **“Talk. Listen. Watch it answer.”** (three lines, one verb per
  line)
- Subline: “Your own private AI presence — with a face, a voice and a memory
  for what matters.”
- Caption: “A real screen from the studio.”

**Palette & typography.** Night studio around a real UI capture; preserve
the studio colours inside the window. Display 50 px / 800, subline 18 px, no
mono labels beyond the pill.

**Asset needs.** `docs/assets/studio-demo.jpg` (existing 1440×1000) or,
better, a fresh 1600×1000 capture with the real greeting; the composite
should ship as a baked JPEG/PNG (or base64-in-SVG) so the UI text stays
crisp.

**Pros.** Strongest proof that the product is real and looks good; no
mock-up risk; portrays the actual night studio. **Cons.** UI text inside a
screenshot is unreadable at README width (it reads as texture), so the
headline has to carry the whole message; needs a careful crop and probably a
new capture; heavier than pure SVG; leaves less room for a large emotional
headline.

**Difficulty.** M.

---

### 05 · From a Photo to a Presence

**Concept.** A three-act story strip that explains the magic in one glance:
a plain photo becomes a smiling presence that can speak.

**Composition (1200×600).**

- Top: lockup left; headline at x = 72, y = 150 (56 px / 800): “Give it a
  photo. Meet a presence.”; subline at y = 194.
- Lower band y = 288–574, three acts: **Act 1** x = 72–360 (288×272, rx 22):
  the host photo desaturated and slightly dimmed, like a passport print,
  label below `A PHOTO.`; **transition** centre x ≈ 446: a soft rose→mint
  glow, a small dashed reticle ring and a dotted arc pointing right, label
  below `A VOICE.`; **Act 3** x = 536–1128 (592×272, rx 28): the same
  portrait full colour and warmly lit inside the studio card, with
  `● SPEAKING`, waveform, greeting bubble and corner brackets, label below
  `A PRESENCE.`
- A thin dashed baseline connects the three labels at y = 566.

**Copy.**

- Headline: **“Give it a photo. Meet a presence.”**
- Subline: “Add a photo and a voice, and your AI presence can answer out
  loud, on camera, and remember what matters to you.”
- Labels: `A PHOTO.` · `A VOICE.` · `A PRESENCE.`

**Palette & typography.** Act 1 in muted grey-violet, the transition in a
soft rose→mint bloom, act 3 in full night-studio colour. Display 56 px /
800; mono labels 10.5 px / 700.

**Asset needs.** The portrait twice (one muted copy), SVG; bake to JPEG or
embed the photo for production.

**Pros.** Explains how a photo becomes a presence; the story arc gives the
eye a path; honest wording (“can answer … on camera”, not “live”); strong
payoff in act 3. **Cons.** Needs a decisive transition or it reads as “two
photos of the same man”; three columns of labels shrink quickly on mobile;
act 1 must look intentional rather than broken; more layout risk than 01/02.

**Difficulty.** M.

---

### 06 · It Listens. It Speaks. It Remembers. It Asks First.

**Concept.** A short, friendly exchange stages the four promises: it
listens, answers with a face and voice, remembers, and asks before it acts.

**Composition (1200×600).**

- Left column x = 72–520: lockup; four stacked headline lines 46 px / 800 at
  y = 172, 224, 276, 328 — “It listens.” (ivory) / “It speaks.” (mint) /
  “It remembers.” (ivory) / “It asks first.” (rose); subline 18 px at
  y = 376 / 400; a closing line or single pill at y = 452.
- Right x = 548–1128, y = 70–530 (580×460, rx 28, `#14121b`): a friendly
  conversation card. Header row: 64 px circular portrait, “Michael · your
  host”, `● SPEAKING`. A rose-tinted user bubble top-right: “Could you save
  this for me?”. A host reply row: waveform + “Of course — shall I keep a
  note?”. A small mint “Remembers what matters” tag. At the bottom, an
  amber-tinted approval card: “Save this note? ‘buy milk and call mom’” with
  `Decline` / `Approve`.

**Copy.**

- Headline: **“It listens. It speaks. It remembers. It asks first.”**
- Subline: “A private AI presence for everyday chats, a bit of practice,
  and getting things done — always with your say-so.”
- Supporting: bubbles and approval card as above.

**Palette & typography.** Night studio; each headline line gets one accent
(ivory → mint → ivory → rose); amber only on the approval card. Display
46–48 px / 800; thread UI 12–14 px.

**Asset needs.** Portrait (portrait chip, optionally a larger face) plus SVG
mock UI; could also be assembled from real studio crops. Bake to raster for
production.

**Pros.** A memorable rhythm that turns four benefits into a scene; shows
the “it asks first” moment that generic avatar apps lack; conversational and
warm. **Cons.** The most UI-dense concept; thread text is hard to read below
~900 px; high risk of clutter if spacing slips; can feel like a feature list
drawn as chat.

**Difficulty.** M–L.

---

### 07 · Big Hello

**Concept.** One oversized, warm greeting carries the banner, with a
portrait medallion as its signature. Type does the work; the feeling arrives
before any explanation.

**Composition (1200×600).**

- Night-studio backdrop. Lockup top-left (y = 48–100); pill top-left beside
  the wordmark.
- Left: “Hello,” in 190 px / 800 at x = 70, baseline y = 340 (ivory with a
  rose→mint gradient wash, or ivory with a rose comma). Beneath it “again.”
  in 108 px Georgia italic ivory, baseline y = 462. Subline 18–19 px, two
  lines at y = 530 / 554.
- Right: circular portrait medallion Ø 264 px centred (930, 282) with a
  10 px rose→mint ring and two dashed mint orbit rings (r = 168, 186); a
  9-bar rose→mint waveform sits beneath the medallion at y ≈ 486.

**Copy.**

- Headline: **“Hello, again.”**
- Subline: “It listens, speaks with a face and a voice, and remembers what
  matters — privately, on your own machine.”

**Palette & typography.** Maximum type contrast: system UI 800 for “Hello,”
and Georgia italic for “again.” — the only concept that introduces a serif
accent. Rose/mint on the medallion ring and waveform; mono only for the
pill.

**Asset needs.** SVG plus the portrait in a 264 px circular crop; a photo-free
variant can swap the medallion for the reticle mark.

**Pros.** The warmest single word; the most legible at any scale; very fast
to produce; stands apart from busy AI-banner collages. **Cons.** Carries
little product information — the subline has to do all the explaining;
depends on system fonts (Georgia is not on every Linux install, so a serif
fallback stack is needed); “Hello, again.” can read as a greeting-card line
without the subline.

**Difficulty.** S.

---

### 08 · Pick Your Persona

**Concept.** Four friendly tiles — a companion, a practice partner, a
helping hand and a presenter — show the range of relationships Avatar can
hold inside one private studio.

**Composition (1200×600).**

- Centred or left lockup at top (y = 44) with pill.
- Headline left x = 72, y = 150 / 208 (54 px / 800): “One private studio.”
  / “Four ways to be there.” Subline at y = 250.
- Four cards x = 72–1128, y = 302–568 (252×266 each, 16 px gutters, rx 24,
  `#1a1724`, 1.5 px `#2c2738`), each with a 56 px rounded persona tile in
  the app's sidebar colours: **Nova** (rose) — “Just talk” — “A warm
  companion who remembers.”; **Vera** (mint) — “Practice & feedback” —
  “Rehearse a language, an interview, or a hard talk.”; **Atlas** (blue) —
  “Get a task done” — “A helping hand that asks before it acts.”; **Muse**
  (amber) — “Speak or present” — “Turn an idea into a talk worth sharing.”
  Optional 44 px circular portrait badge overlapping the centre of the
  card row's top edge.

**Copy.**

- Headline: **“One private studio. Four ways to be there.”**
- Subline: “A warm companion, a gentle coach, a helping hand, and a
  presenter — or make someone new.”
- Card copy as above.

**Palette & typography.** Adds the app's soft blue `#8fb8ff` and amber
`#f5c26b` to rose and mint; sans 800 for headline and names, 400–600 for
descriptions; no mono required.

**Asset needs.** SVG only (optional tiny portrait). No remote photo needed.

**Pros.** Shows product breadth and playful personality; the most colourful
option in a feed; no remote-image caveat; naturally reflows to a 2×2 grid on
mobile. **Cons.** A grid of cards is a familiar SaaS pattern; less intimate
than a single face; card descriptions get small at mobile width; four cards
plus headline can feel busy without generous spacing.

**Difficulty.** M.

---

### 09 · Take a Bow (presenter's corner)

**Concept.** A warm “on air” corner for people with something to say: a strip
of the host speaking, a friendly script card, and a soft spotlight that turns
presenting into a stage.

**Composition (1200×600).**

- Night-studio background with a rose spotlight wash falling from top-right.
- Left column x = 72–540: lockup; headline 52 px / 800 at y = 190, 250, 310
  (“Have something / to say? / Give it a voice.” or two lines “Have
  something to say?” / “Give it a voice.”); subline 18 px at y = 366 / 390;
  a small `ON AIR` pill or a “✦ Polish with AI” detail at y = 440.
- Right x = 560–1128: a soft filmstrip card (y = 140–432, rx 28) holding
  four rounded 16:9 portrait frames (about 126×168) along the upper half,
  each showing a different speaking moment of the host (mouth shapes must
  differ subtly), joined by a dotted timeline with a small play node at the
  end. Below, a script card (x = 560–1128, y = 452–548, rx 20) with two
  lines of plain script, a blinking caret and a `✦ Polish with AI` pill.

**Copy.**

- Headline: **“Have something to say? Give it a voice.”**
- Subline: “Turn a rough idea into a short script and a friendly
  talking-head video you can share.”
- Supporting: script sample “A warm hello, three short sentences, and a smile
  at the end.”; pill `ON AIR`.

**Palette & typography.** Night studio with a rose spotlight; photographic
frames provide the color; display 52 px / 800; mono only for small badges.

**Asset needs.** Four or five frames extracted from
`docs/assets/video-reply-demo.gif` (or fresh stills from the MP4), composited
as a JPEG strip or baked raster; script card in SVG.

**Pros.** Distinct cinematic mood; spotlights presenting, a clear human use
case; the strip implies motion and polish. **Cons.** Narrower story — it
sells presenting rather than the everyday companion; needs frame extraction
and a careful pick of natural-looking frames; heavier asset; more production
effort.

**Difficulty.** M–L.

---

### 10 · A Little Alive (static-first, gently animated)

**Concept.** A calm presence card that feels alive. The waveform breathes,
the status quietly cycles between “Listening…”, “Thinking…” and “Speaking…”,
and the greeting types itself in — while the first static frame is a
finished poster for anyone who prefers stillness.

**Composition (1200×600).**

- Night-studio background with the lockup top-left.
- Left x = 72–600: headline 58 px / 800 at y = 196 / 262 (“A presence that
  answers.”, split over two lines); subline 18 px at y = 314 / 338; trust
  row at y = 412.
- Right x = 660–1128, y = 76–524 (468×448, rx 32): the presence card. Inside
  it: a mint dashed orbit (r ≈ 150), a centred reticle-face tile (rose ring,
  ivory dot, mint shoulders) on a rounded `#18141f` plate, a status pill
  cycling `● LISTENING` → `● THINKING` → `● SPEAKING` (static frame shows
  `● SPEAKING`), a 26-bar waveform whose bars gently scale, and a greeting
  bubble with a blinking caret. Two tiny accent dots drift 4 px.
- All motion is CSS/SMIL inside the SVG and wrapped in
  `prefers-reduced-motion: reduce`; the static frame must remain the authored
  layout.

**Copy.**

- Headline: **“A presence that answers.”**
- Subline: “Your own private AI presence — it listens, speaks with a face
  and a voice, and remembers what matters.”
- Supporting: status words “Listening… / Thinking… / Speaking…”; bubble
  “Good evening. Ready when you are.”

**Palette & typography.** Night studio; reticle motif instead of a photo;
58 px / 800 display; mono for status labels only.

**Asset needs.** SVG only; no photo or screenshot; CSS keyframes or SMIL;
file stays well under 15 KB.

**Pros.** A touch of life without a video; dependency-free; the static first
frame doubles as a clean poster; accessible if reduced-motion is honored.
**Cons.** Repeats the current banner's abstract-glyph weakness (no human
face); some embeds and social previews will only ever show the first frame;
animation can feel gimmicky if it is not very restrained; needs cross-browser
testing.

**Difficulty.** M.

---

## 4. Recommendation

1. **Concept 01 — The Face Is the Interface** → lead recommendation.
   It is the warmest, clearest and lowest-risk answer to the brief: a real
   smiling face, the established brand line, three reassurance points in
   plain words, and type large enough to read at phone width. It also looks
   the most like the product a newcomer meets after clicking through.
2. **Concept 02 — No More Text Box** → strongest storytelling alternative.
   The muted-line / big-line headline and the grey-box-to-portrait band give
   the README a point of view in under two seconds. It is the best A/B
   candidate, or the fallback if the team wants the hero to feel more like a
   manifesto and less like a portrait poster.
3. **Concept 03 — A Room of Your Own** → strongest trust-and-control story.
   Its messages (remembers what matters; cloned only with permission;
   asks before it acts) are what make Avatar different from a generic avatar
   demo, and the approval card is a real product moment. Choose it when the
   launch or README emphasis is privacy and consent — and trim the card
   subcopy if the smallest text feels too fine at 900 px.

**Why not the others first.** Concept 04 proves the product but shrinks into
texture at README width; Concept 05 is an excellent explainer but busier than
01/02; Concept 06 is charming and dense; Concept 07 is the most legible but
says the least; Concept 08 is breadth over intimacy; Concept 09 is a narrow
(though lovely) story; Concept 10 is the best “alive” option but returns to
the abstract glyph.

**If two assets are allowed:** ship Concept 01 as the README hero and export
Concept 02 at 1280×640 as the repository social preview for link shares.

---

## 5. Draft mockups

All three drafts are 1200×600, self-contained SVGs using system/UI fonts and
inline gradients, with `role="img"`, `<title>` and `<desc>`. They reference
the allowed portrait
(`https://michaelatamuk.github.io/assets/photos/1CAM0786-800.jpg`). Each has
a baked 1200×600 JPEG preview (Windows Chromium, quality 86) so the design
can be reviewed in any Markdown viewer.

### Draft 01 — The Face Is the Interface

[Source SVG](../assets/hero-concepts/concept-01-face-is-the-interface.svg) ·
9.6 KB

![Concept 01 preview: your own AI presence, with a face, a voice and a memory — portrait hero with SPEAKING pill, waveform and greeting bubble](../assets/hero-concepts/concept-01-face-is-the-interface.preview.jpg)

### Draft 02 — No More Text Box

[Source SVG](../assets/hero-concepts/concept-02-no-more-text-box.svg) ·
10.8 KB

![Concept 02 preview: most AI assistants stop at the text box, Avatar steps out of it — grey chat card, arrow, and smiling portrait card with SPEAKING pill, waveform and greeting bubble](../assets/hero-concepts/concept-02-no-more-text-box.preview.jpg)

### Draft 03 — A Room of Your Own

[Source SVG](../assets/hero-concepts/concept-03-a-room-of-your-own.svg) ·
12.9 KB

![Concept 03 preview: a face, a voice, a memory, yours, on your machine — smiling portrait in a private-space panel with memory, consent and approval cards](../assets/hero-concepts/concept-03-a-room-of-your-own.preview.jpg)

---

## 6. Production notes and open items

**External images inside an SVG used as `<img>` do not load.** Verified in
headless Chromium: when a draft SVG is displayed through an `<img>` tag — the
way GitHub renders images in READMEs and Markdown previews — the browser
does *not* fetch the remote portrait inside `<image href="…">` (a same-origin
image reference behaved the same way), so the portrait area falls back to
the soft gradient scrim. Opened directly as an SVG document or viewed in the
preview JPEGs above, the portrait renders correctly.

Recommended ways to ship the chosen concept:

1. **Bake the hero to a raster image (recommended).** Export the approved
   draft as JPEG/PNG at 1200×600 (and 2× 2400×1200 for crisp HiDPI), plus a
   1280×640 social-preview crop. This renders everywhere, works as the repo's
   link-preview image, and keeps the SVG drafts as editable design source.
   The `.preview.jpg` files in `docs/assets/hero-concepts/` are examples of
   this path.
2. **If the hero must stay a live SVG,** embed the portrait inside it as a
   compressed `data:image/jpeg;base64,…` crop (a 560 px-wide crop at JPEG
   quality ~72 is roughly 25–40 KB, so the finished SVG lands near 35–50 KB —
   still lightweight, though above the ~15 KB draft budget).
3. **Do not hotlink `michaelatamuk.github.io` in the shipped banner.** Even
   where external images are allowed (e.g. opened directly), the hero would
   depend on a personal site's uptime and paths.

**Other production checks.**

- **Fonts vary by OS.** Segoe UI (Windows), SF Pro (macOS) and
  DejaVu/Liberation (many Linux setups) differ in width. Drafts keep
  generous right-side air around display lines; Draft 03's card column has
  the tightest margins — re-render there first after any copy edit.
- **Small text.** Treat anything under 12 px at 1200 px (card subcopy, mono
  labels, pill text) as supporting texture, not essential reading. The
  headline, subhead and portrait must carry the message alone.
- **Portrait licence and rotation.** The README already allows this portrait
  for README/demo use. If the banner becomes a longer-lived brand asset,
  consider alternating hosts or adding a small “Michael · your host” credit
  so it reads as a persona choice rather than “the author's face”.
- **Do not over-claim.** Keep phrases like “can answer on camera” or “watch
  it speak” rather than “live calls”; mention that voice, camera and
  presenter features may need a GPU worker only in the feature docs, not in
  the hero.
- **Accessibility.** Update the `alt` text with the final headline and
  subline, and keep the `<title>`/`<desc>` in the SVG source in sync.
- **Files untouched.** `README.md`, `docs/assets/banner.svg` and the
  existing gallery assets were not modified; nothing was committed.
