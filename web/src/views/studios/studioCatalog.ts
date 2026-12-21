export type StudioCategoryId =
  | 'stage-play'
  | 'stories-memory'
  | 'work-learning'
  | 'access-trust'
  | '3d-venues';

export type StudioStatus = 'available' | 'planned';

export interface StudioCategory {
  id: StudioCategoryId;
  title: string;
  description: string;
}

export interface StudioCatalogEntry {
  id: string;
  title: string;
  headline?: string;
  description: string;
  category: StudioCategoryId;
  status: StudioStatus;
  to?: string;
  actionKey?: string;
  keywords?: string;
}

export const STUDIO_CATEGORIES: StudioCategory[] = [
  {
    id: 'stage-play',
    title: 'Stage & Play',
    description: 'Shows, music videos, clips, tabletop and play.',
  },
  {
    id: 'stories-memory',
    title: 'Stories & Memory',
    description: 'Books, memoirs, archives and branching stories.',
  },
  {
    id: 'work-learning',
    title: 'Work, Learning & Commerce',
    description: 'Practice, lessons, interviews, translation, briefings and campaigns.',
  },
  {
    id: 'access-trust',
    title: 'Access & Trust',
    description: 'Accessibility and media provenance.',
  },
  {
    id: '3d-venues',
    title: '3D & Venues',
    description: 'Exhibits, dioramas and immersive spaces.',
  },
];

export const STUDIO_CATALOG: StudioCatalogEntry[] = [
  /* Stories & Memory — available */
  {
    id: 'storybook',
    title: 'Storybook Studio',
    headline: 'Bedtime stories in a parent voice',
    description:
      'Record about one minute of a parent voice, pick a theme and a value, and listen with word highlighting. The child avatar is always an illustration, never a clone.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/storybook',
    actionKey: 'studios.openStorybook',
    keywords: 'bedtime story child parent voice narration',
  },
  {
    id: 'memoir',
    title: 'Memoir Studio',
    headline: 'Keep the stories in your own voice',
    description:
      'A weekly prompt, real recordings with photos, a printable book and an audiobook pack. Family links open one chapter read-only.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/memoir',
    actionKey: 'studios.openMemoir',
    keywords: 'memoir memories family book audiobook real voice',
  },
  /* Stories & Memory — planned */
  {
    id: 'family-archive',
    title: 'Family Archive / Restoration Studio',
    headline: 'Keep family photos and restore them locally',
    description:
      'Collect old photos with dates, people and memories, restore them locally while preserving the original, and export a self-contained HTML or PDF slideshow.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/archive',
    actionKey: 'studios.openArchive',
    keywords: 'archive restore enhance colorize photos family slideshow',
  },
  {
    id: 'documentary',
    title: 'Documentary / Biopic Studio',
    headline: 'Plan a documentary with honest labels',
    description:
      'Collect real interview and archive notes labelled Real source, write narration chapters marked editor-written or synthetic, cite sources and export a self-contained HTML treatment.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/documentary',
    actionKey: 'studios.openDocumentary',
    keywords: 'documentary biopic interview film archive labels treatment',
  },
  {
    id: 'storyboard',
    title: 'Storyboard / Animatic Studio',
    headline: 'Turn a script into a storyboard',
    description:
      'Break a script into panels, capture speaker and dialogue, generate panel images locally and export a self-contained HTML or PDF storyboard.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/storyboard',
    actionKey: 'studios.openStoryboard',
    keywords: 'storyboard animatic panels script comic export pdf html',
  },
  {
    id: 'visual-novel',
    title: 'Interactive Story / Visual Novel Studio',
    headline: 'Write an illustrated story',
    description:
      'Write ordered scenes with speaker text, simple branching choices (up to 6 per scene), generate local scene illustrations and export a self-contained playable HTML reader with Next/Back, arrow keys and number-key choices.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/visual-novel',
    actionKey: 'studios.openVisualNovel',
    keywords: 'visual novel branching story game choices illustrated',
  },
  /* Work, Learning & Commerce — available */
  {
    id: 'practice',
    title: 'Practice Studio',
    headline: 'Rehearse real conversations',
    description:
      'Practise an interview, presentation or hard conversation with a coach and get scored feedback and a practice plan.',
    category: 'work-learning',
    status: 'available',
    to: '/practice',
    actionKey: 'studios.openPractice',
    keywords: 'practice interview coach rehearse conversation',
  },
  {
    id: 'lesson',
    title: 'Lesson Studio',
    headline: 'Turn a topic or notes into a short lesson',
    description:
      'Get a plain-language summary, key points and a quick quiz, listen in a persona voice or render a talking-head lesson.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/lesson',
    actionKey: 'studios.openLesson',
    keywords: 'lesson learn quiz teach notes summary',
  },
  {
    id: 'podcast',
    title: 'Podcast / Interview Studio',
    headline: 'Record an interview with a persona host',
    description:
      'The host asks the questions, you answer in your own words, and at the end you get a summary, show notes and clip ideas.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/podcast',
    actionKey: 'studios.openPodcast',
    keywords: 'podcast interview host episode show notes',
  },
  {
    id: 'dub',
    title: 'Dub Studio',
    headline: 'Dub a video into another language',
    description:
      'Paste the script, translate it, hear it in a persona voice and render a talking-head version in the target language.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/dub',
    actionKey: 'studios.openDub',
    keywords: 'dub translate language voice video',
  },
  /* Work, Learning & Commerce — planned */
  {
    id: 'briefing',
    title: 'Briefing / Meeting Intelligence Studio',
    headline: 'Turn a transcript into a local briefing',
    description:
      'Paste meeting notes or a transcript, run a deterministic local pass for summary lines, decisions, action items and questions, and export an HTML or JSON briefing pack; not an LLM summary.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/briefing',
    actionKey: 'studios.openBriefing',
    keywords: 'meeting briefing transcript decisions action items questions notes',
  },
  {
    id: 'language',
    title: 'Language Studio',
    headline: 'Build a local phrasebook and flashcards',
    description:
      'Write your own phrase pairs, review click-to-reveal cards and export a self-contained HTML phrasebook; no automatic translation or cloud calls.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/language',
    actionKey: 'studios.openLanguage',
    keywords: 'language learn phrasebook flashcards phrases practice',
  },
  {
    id: 'lookbook',
    title: 'Fashion / Lookbook Studio',
    headline: 'Build an editorial lookbook',
    description:
      'Plan looks with garment notes, generate local look illustrations labelled AI-generated and export a self-contained HTML lookbook; garment try-on is not applied yet.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/lookbook',
    actionKey: 'studios.openLookbook',
    keywords: 'fashion lookbook style try-on dress editorial',
  },
  {
    id: 'campaign',
    title: 'Campaign / Ad Studio',
    headline: 'Draft campaign copy from a short brief',
    description:
      'Describe product, audience, key message, tone and channels, generate local template-based copy drafts and export an HTML or JSON campaign pack; not an LLM.',
    category: 'work-learning',
    status: 'available',
    to: '/studios/campaign',
    actionKey: 'studios.openCampaign',
    keywords: 'campaign ads marketing product copy templates channels',
  },
  /* Stage & Play - available */
  {
    id: 'music-video',
    title: 'Music Video Studio',
    headline: 'Turn a song into a scene board',
    description:
      'Pick a Sing song or lyric beats, plan one scene per beat, describe the artwork and let the local image model or built-in demo renderer draw each frame.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/music-video',
    actionKey: 'studios.openMusicVideo',
    keywords: 'music video song scenes sing animate clip storyboard',
  },
  /* Stage & Play - planned */
  {
    id: 'shorts',
    title: 'Shorts / Clip Studio',
    headline: 'Cut vertical moments from a long clip',
    description:
      'Upload a long video or audio file, mark clip moments with captions, export a JSON plan and SRT offline, and render 9:16 MP4 clips when local ffmpeg is available.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/shorts',
    actionKey: 'studios.openShorts',
    keywords: 'shorts clips vertical captions repurpose podcast ffmpeg',
  },
  {
    id: 'live-show',
    title: 'Live Show / Stream Studio',
    headline: 'Plan a live show rundown',
    description:
      'Build a timed cue sheet with segments, overlay text and notes and export a self-contained HTML/JSON rundown; live switching and OBS/RTMP control are not applied yet.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/live-show',
    actionKey: 'studios.openLiveShow',
    keywords: 'live show stream host overlays episodes rundown cues',
  },
  {
    id: 'choreo',
    title: 'Choreo / Dance Studio',
    headline: 'Write a dance routine sheet',
    description:
      'Build an ordered move list with counts, formations and estimated timing from the BPM and export a self-contained HTML/JSON routine sheet; motion transfer and AI dance video are not applied yet.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/choreo',
    actionKey: 'studios.openChoreo',
    keywords: 'dance choreo counts routine sheet motion transfer tutorial',
  },
  {
    id: 'karaoke',
    title: 'Karaoke / Cover Studio',
    headline: 'Sing along with synced lyrics',
    description:
      'Bring a Sing song or audio track, paste LRC or plain lyrics, play along with timed lines, use a basic stereo backing track from Clean and export LRC/SRT; AI cover conversion needs a local worker and consent.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/karaoke',
    actionKey: 'studios.openKaraoke',
    keywords: 'karaoke cover sing voice conversion lyrics lrc srt',
  },
  {
    id: 'tabletop',
    title: 'Game Master / Tabletop Studio',
    headline: 'Run a local tabletop campaign',
    description:
      'Keep a campaign with NPC cast, local dice rolls, shared inventory and session notes — stored on this machine with no per-line cloud calls.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/tabletop',
    actionKey: 'studios.openTabletop',
    keywords: 'tabletop game master rpg campaign dice roleplay inventory notes',
  },
  {
    id: 'puppet',
    title: 'Puppet Theater / Kids Play Studio',
    headline: 'Write a gentle puppet play for kids',
    description:
      'Pick from a built-in puppet cast, write short scenes with a simple moral and sound-effect cues, and export a self-contained HTML play reader with a guardian note; no child voice or face cloning.',
    category: 'stage-play',
    status: 'available',
    to: '/studios/puppet',
    actionKey: 'studios.openPuppet',
    keywords: 'puppet kids children theater play safe guardian',
  },
  /* Access & Trust - available */
  {
    id: 'audio-description',
    title: 'Audio Description Studio',
    headline: 'Describe a film for listeners',
    description:
      'Upload a clip, write timed audio description cues, export SRT and synthesize a local narration track with the local TTS voice.',
    category: 'access-trust',
    status: 'available',
    to: '/studios/audio-description',
    actionKey: 'studios.openAudioDescription',
    keywords: 'audio description accessibility film narration srt cues',
  },
  /* Access & Trust - planned */
  {
    id: 'access',
    title: 'Access Studio',
    headline: 'Draft a clear easy-read page',
    description:
      'Paste a long text, get an editable draft of short easy-read lines from a local rule-based pass and export a high-contrast HTML page with large text; review before publishing.',
    category: 'access-trust',
    status: 'available',
    to: '/studios/access',
    actionKey: 'studios.openAccess',
    keywords: 'accessibility easy read plain language summary captions',
  },
  {
    id: 'provenance',
    title: 'Provenance / Media Desk Studio',
    headline: 'Keep a local media ledger and disclosure pages',
    description:
      'Register incoming files with a local copy, SHA-256 hash, source, licence and disclosure status, and export a self-contained HTML disclosure page; not a C2PA signature.',
    category: 'access-trust',
    status: 'available',
    to: '/studios/provenance',
    actionKey: 'studios.openProvenance',
    keywords: 'provenance verify media desk disclosure sources audit sha256',
  },
  /* 3D & Venues - available */
  {
    id: 'exhibit',
    title: '3D Exhibit / Diorama Studio',
    headline: 'Build a small curator-approved exhibit',
    description:
      'Add object photos with facts and sources, approve what may be published, synthesize labelled local guide narration and export a self-contained exhibit page; the 3D viewer is not applied yet.',
    category: '3d-venues',
    status: 'available',
    to: '/studios/exhibit',
    actionKey: 'studios.openExhibit',
    keywords: '3d exhibit diorama museum docent guide sculpt approved facts',
  },
  /* 3D & Venues - planned */
  {
    id: 'venue',
    title: 'Immersive Venue / Space Studio',
    headline: 'Build a guided venue walkthrough',
    description:
      'Add ordered spots with captions, access notes and local spot images via Imagine, and export a self-contained walkthrough with Previous/Next navigation and an accessible text version; true 360 capture and VR viewer are not applied yet.',
    category: '3d-venues',
    status: 'available',
    to: '/studios/venue',
    actionKey: 'studios.openVenue',
    keywords: 'venue space immersive walkthrough accessible spots',
  },
  {
    id: 'docent',
    title: 'Curator Docent Studio',
    headline: 'A kiosk guide that answers only from approved notes',
    description:
      'Approve facts and answers, print QR posters and run a visitor kiosk with visible sources and an AI-docent label.',
    category: '3d-venues',
    status: 'available',
    to: '/studios/docent',
    actionKey: 'studios.openDocent',
    keywords: 'docent museum kiosk guide curator approved sources qr',
  },
  /* Stories & Memory - care sessions */
  {
    id: 'care',
    title: 'Care Sessions Studio',
    headline: 'Staff-facilitated reminiscence sessions',
    description:
      'Pick a theme, bring photos or a song, skip the camera and keep usage stats only unless staff opt in to notes.',
    category: 'stories-memory',
    status: 'available',
    to: '/studios/care',
    actionKey: 'studios.openCare',
    keywords: 'care reminiscence sessions memory staff photos music',
  },
];

export function findStudio(studioId: string): StudioCatalogEntry | undefined {
  return STUDIO_CATALOG.find((studio) => studio.id === studioId);
}

export function studioCategoryById(categoryId: StudioCategoryId): StudioCategory {
  return (
    STUDIO_CATEGORIES.find((category) => category.id === categoryId) ?? STUDIO_CATEGORIES[0]
  );
}
