import { ROUTES } from '../routes';
import type { IconName } from '../ui/Icon';

export type AppCategoryId =
  | 'stage'
  | 'visual'
  | 'motion'
  | 'vision'
  | 'audio'
  | 'identity';

export interface AppCategory {
  id: AppCategoryId;
  title: string;
  description: string;
  plannedModes: string[];
}

export interface AppCatalogEntry {
  id: string;
  title: string;
  description: string;
  to: string;
  icon: IconName;
  category: AppCategoryId;
  keywords: string;
  labelKey?: string;
  cta?: string;
}

export const APP_CATEGORIES: AppCategory[] = [
  {
    id: 'stage',
    title: 'Talking video & chat',
    description: 'Face, voice and camera: the everyday stage apps.',
    plannedModes: ['Interpreter (live)'],
  },
  {
    id: 'visual',
    title: 'Images',
    description: 'Pictures from prompts, edits and restoration.',
    plannedModes: ['Edit', 'Cutout', 'Restyle'],
  },
  {
    id: 'motion',
    title: 'Animation & 3D',
    description: 'Living photos, motion capture and 3D.',
    plannedModes: ['Mirror', 'Gesture', 'Sculpt', 'Capture'],
  },
  {
    id: 'vision',
    title: 'Photo & video questions',
    description: 'Looking at photos, video and text.',
    plannedModes: ['Watch', 'Scan', 'Verify'],
  },
  {
    id: 'audio',
    title: 'Music & sound',
    description: 'Songs, sound and voice performance.',
    plannedModes: ['Clean', 'Revoice'],
  },
  {
    id: 'identity',
    title: 'Characters',
    description: 'The character that powers every other app.',
    plannedModes: ['Voice Design'],
  },
];

export const APP_CATALOG: AppCatalogEntry[] = [
  {
    id: 'photo-clip',
    title: 'Photo Clip',
    description: 'One photo + one line → a lip-synced talking clip with captions.',
    to: ROUTES.presentQuick,
    icon: 'image',
    category: 'stage',
    keywords: 'photo talking clip lipsync quick video',
    labelKey: 'nav.photoClip',
    cta: 'Open Photo Clip',
  },
  {
    id: 'talk',
    title: 'Talk & Play',
    description: 'Chat by text or voice, start a live call and watch video replies.',
    to: ROUTES.talk,
    icon: 'sparkles',
    category: 'stage',
    keywords: 'chat voice call memory persona',
    labelKey: 'nav.talk',
    cta: 'Open Talk & Play',
  },
  {
    id: 'present',
    title: 'Present',
    description: 'Script → a captioned talking presenter video with signed provenance.',
    to: ROUTES.present,
    icon: 'play',
    category: 'stage',
    keywords: 'presenter video script captions render broadcast',
    labelKey: 'nav.present',
    cta: 'Open Present',
  },
  {
    id: 'imagine',
    title: 'Imagine',
    description: 'Describe a picture and let a local image model draw it — with optional reference.',
    to: ROUTES.imagine,
    icon: 'palette',
    category: 'visual',
    keywords: 'image picture draw generate style local',
    labelKey: 'nav.imagine',
    cta: 'Open Imagine',
  },
  {
    id: 'animate',
    title: 'Animate',
    description: 'Bring a photo to life with motion presets — a silent clip or living-portrait loop.',
    to: ROUTES.animate,
    icon: 'film',
    category: 'motion',
    keywords: 'animate motion video loop living portrait',
    labelKey: 'nav.animate',
    cta: 'Open Animate',
  },
  {
    id: 'look',
    title: 'Look',
    description: 'Show a picture and let your persona answer in character, aloud or on video.',
    to: ROUTES.look,
    icon: 'eye',
    category: 'vision',
    keywords: 'vision see picture describe answer persona',
    labelKey: 'nav.look',
    cta: 'Open Look',
  },
  {
    id: 'sing',
    title: 'Sing',
    description: 'Write a few lines and let a local music model sing them — listen or make a clip.',
    to: ROUTES.sing,
    icon: 'music',
    category: 'audio',
    keywords: 'song music vocals lyrics sing',
    labelKey: 'nav.sing',
    cta: 'Open Sing',
  },
  {
    id: 'sound',
    title: 'Sound',
    description: 'Describe a sound or pick a preset — rain, footsteps, chimes or a room hum — as a local clip.',
    to: ROUTES.sound,
    icon: 'wave',
    category: 'audio',
    keywords: 'sound effects sfx ambience rain wind footsteps chime audio',
    labelKey: 'nav.sound',
    cta: 'Open Sound',
  },
  {
    id: 'personas',
    title: 'Personas & Casting Room',
    description: 'Set a character’s photo, voice, memory and roles once; reuse it everywhere.',
    to: '/personas/new',
    icon: 'studios',
    category: 'identity',
    keywords: 'persona character casting photo voice memory roles',
    cta: 'Open Personas & Casting Room',
  },
  {
    id: 'enhance',
    title: 'Enhance',
    description: 'Upscale, sharpen or gently restore a photo on this machine.',
    to: ROUTES.enhance,
    icon: 'image',
    category: 'visual',
    keywords: 'upscale sharpen restore photo enhance',
    cta: 'Open Enhance',
  },
  {
    id: 'cutout',
    title: 'Cutout',
    description: 'Remove a background and download a transparent PNG.',
    to: ROUTES.cutout,
    icon: 'image',
    category: 'visual',
    keywords: 'background cutout transparent png remove',
    cta: 'Open Cutout',
  },
  {
    id: 'dress',
    title: 'Dress',
    description: 'Try a garment on a photo locally and download the result.',
    to: ROUTES.dress,
    icon: 'image',
    category: 'visual',
    keywords: 'dress tryon garment clothes outfit photo',
    cta: 'Open Dress',
  },
  {
    id: 'clean',
    title: 'Clean',
    description: 'Reduce background noise or split vocals from a stereo track.',
    to: ROUTES.clean,
    icon: 'wave',
    category: 'audio',
    keywords: 'audio denoise clean vocal split',
    cta: 'Open Clean',
  },
  {
    id: 'revoice',
    title: 'Revoice',
    description: 'Convert a speech recording into a local target voice with consent.',
    to: ROUTES.revoice,
    icon: 'music',
    category: 'audio',
    keywords: 'revoice voice convert speech recording',
    cta: 'Open Revoice',
  },
  {
    id: 'sculpt',
    title: 'Sculpt',
    description: 'Turn a photo into a turntable preview or a local GLB model.',
    to: ROUTES.sculpt,
    icon: 'film',
    category: 'motion',
    keywords: 'sculpt 3d glb turntable photo model',
    cta: 'Open Sculpt',
  },
  {
    id: 'restyle',
    title: 'Restyle',
    description: 'Restyle a video clip with local colour filters or AI frames.',
    to: ROUTES.restyle,
    icon: 'film',
    category: 'motion',
    keywords: 'restyle video filter style clip',
    cta: 'Open Restyle',
  },
  {
    id: 'relight',
    title: 'Relight',
    description: 'Relight a photo locally with IC-Light or a simple colour grade.',
    to: ROUTES.relight,
    icon: 'image',
    category: 'visual',
    keywords: 'relight photo light ic-light grade',
    cta: 'Open Relight',
  },
];

export const DEFAULT_PINNED_APP_IDS = ['photo-clip', 'talk', 'imagine', 'present'];
export const MAX_PINNED_APPS = 4;

export function findApp(appId: string): AppCatalogEntry | undefined {
  return APP_CATALOG.find((app) => app.id === appId);
}

export function categoryById(categoryId: AppCategoryId): AppCategory {
  return APP_CATEGORIES.find((category) => category.id === categoryId) ?? APP_CATEGORIES[0];
}

/** Map a route path to the app id that owns it, or null for non-app routes. */
export function appIdForPath(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === ROUTES.presentQuick) return 'photo-clip';
  if (path === ROUTES.talk || path === '/chat') return 'talk';
  if (path === ROUTES.present || path.startsWith('/present/')) return 'present';
  if (path === ROUTES.imagine || path.startsWith('/imagine/')) return 'imagine';
  if (path === ROUTES.animate || path.startsWith('/animate/')) return 'animate';
  if (path === ROUTES.look || path.startsWith('/look/')) return 'look';
  if (path === ROUTES.sing || path.startsWith('/sing/')) return 'sing';
  if (path === ROUTES.sound || path.startsWith('/sound/')) return 'sound';
  if (path === '/personas' || path.startsWith('/personas/')) return 'personas';
  if (path === ROUTES.enhance) return 'enhance';
  if (path === ROUTES.cutout) return 'cutout';
  if (path === ROUTES.dress) return 'dress';
  if (path === ROUTES.clean) return 'clean';
  if (path === ROUTES.revoice) return 'revoice';
  if (path === ROUTES.sculpt) return 'sculpt';
  if (path === ROUTES.restyle) return 'restyle';
  if (path === ROUTES.relight) return 'relight';
  return null;
}
