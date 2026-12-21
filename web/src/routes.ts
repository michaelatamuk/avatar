export const ROUTES = {
  start: '/',
  home: '/home',
  apps: '/apps',
  chat: '/chat',
  talk: '/talk',
  welcome: '/welcome',
  practice: '/practice',
  practiceSession: (id: string) => `/practice/s/${encodeURIComponent(id)}`,
  practiceReview: (id: string) => `/practice/s/${encodeURIComponent(id)}/review`,
  imagine: '/imagine',
  animate: '/animate',
  look: '/look',
  sing: '/sing',
  sound: '/sound',
  enhance: '/enhance',
  cutout: '/cutout',
  clean: '/clean',
  revoice: '/revoice',
  sculpt: '/sculpt',
  restyle: '/restyle',
  dress: '/dress',
  relight: '/relight',
  present: '/present',
  presentQuick: '/present/quick',
  presentNew: '/present/new',
  presentClip: (id: string) => `/present/${encodeURIComponent(id)}`,
  ask: '/ask',
  askThread: (id: string) => `/ask/t/${encodeURIComponent(id)}`,
  studios: '/studios',
  studio: (id: string) => `/studios/${encodeURIComponent(id)}`,
  library: '/library',
  persona: (id: string, tab?: string) =>
    tab ? `/personas/${encodeURIComponent(id)}/${encodeURIComponent(tab)}` : `/personas/${encodeURIComponent(id)}`,
  settings: (section?: string) => (section ? `/settings/${encodeURIComponent(section)}` : '/settings'),
  labs: '/labs',
  login: '/login',
  register: '/register',
  legacyStudio: '/studio',
  verify: '/verify',
  share: (token: string) => `/share/${encodeURIComponent(token)}`,
  embed: (token: string) => `/embed/${encodeURIComponent(token)}`,
} as const;

/** React Router path patterns for the app shell routes (everything renders Studio for now). */
export const APP_ROUTE_PATTERNS = [
  '/',
  '/home',
  '/apps',
  '/studio',
  '/welcome',
  '/welcome/memoir',
  '/login',
  '/register',
  '/practice',
  '/practice/s/:id',
  '/practice/s/:id/review',
  '/imagine',
  '/animate',
  '/look',
  '/sing',
  '/sound',
  '/enhance',
  '/cutout',
  '/clean',
  '/revoice',
  '/sculpt',
  '/restyle',
  '/dress',
  '/relight',
  '/present',
  '/present/quick',
  '/present/new',
  '/present/:clipId',
  '/ask',
  '/ask/t/:threadId',
  '/studios',
  '/studios/memoir',
  '/studios/memoir/record',
  '/studios/memoir/legacy',
  '/studios/memoir/:chapterId',
  '/studios/storybook',
  '/studios/dub',
  '/studios/lesson',
  '/studios/podcast',
  '/studios/docent',
  '/studios/care',
  '/studios/:studioId?',
  '/tools',
  '/tools/scan',
  '/tools/verify',
  '/tools/scribe',
  '/tools/mirror',
  '/tools/gesture',
  '/tools/diagram',
  '/tools/vector',
  '/tools/mix-master',
  '/tools/sense',
  '/kitchen',
  '/talk',
  '/library',
  '/personas/:id/:tab?',
  '/settings/:section?',
  '/labs',
] as const;

export const PUBLIC_ROUTE_PATTERNS = ['/verify', '/share/:token', '/embed/:token'] as const;

/** Server-rendered pages owned by the backend, never handled by the React router. */
export const SERVER_PAGE_PATHS = [
  '/kiosk',
  '/overlay',
  '/puppet',
  '/traces',
  '/accessibility',
] as const;

export function isAppRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/studio') return true;
  if (PUBLIC_ROUTE_PATTERNS.some((pattern) => matchPattern(pattern, clean))) return false;
  return (
    clean === '/' ||
    clean === '/home' ||
    clean === '/welcome' ||
    clean.startsWith('/welcome/') ||
    [
      '/home',
      '/apps',
      '/welcome',
      '/login',
      '/register',
      '/practice',
      '/imagine',
      '/animate',
      '/look',
      '/sing',
      '/sound',
      '/enhance',
      '/cutout',
      '/revoice',
      '/restyle',
      '/dress',
  '/relight',
      '/present',
      '/ask',
      '/studios',
      '/tools',
      '/kitchen',
      '/talk',
      '/library',
      '/labs',
    ].includes(clean) ||
    /^\/(practice|imagine|animate|look|sing|sound|enhance|cutout|clean|sculpt|revoice|restyle|dress|relight|kitchen|tools|present|ask|studios|personas|settings)(\/|$)/.test(clean)
  );
}

function matchPattern(pattern: string, pathname: string): boolean {
  if (pattern.endsWith('/*')) return pathname.startsWith(pattern.slice(0, -1));
  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) return false;
  return patternParts.every((part, index) => part.startsWith(':') || part === pathParts[index]);
}
