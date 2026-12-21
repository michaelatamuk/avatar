import { describe, expect, it } from 'vitest';
import { APP_ROUTE_PATTERNS, PUBLIC_ROUTE_PATTERNS, ROUTES, isAppRoute } from './routes';

describe('routes', () => {
  it('builds typed paths with encoded ids', () => {
    expect(ROUTES.start).toBe('/');
    expect(ROUTES.home).toBe('/home');
    expect(ROUTES.apps).toBe('/apps');
    expect(ROUTES.practiceSession('s 1')).toBe('/practice/s/s%201');
    expect(ROUTES.practiceReview('abc')).toBe('/practice/s/abc/review');
    expect(ROUTES.presentClip('clip-1')).toBe('/present/clip-1');
    expect(ROUTES.askThread('t1')).toBe('/ask/t/t1');
    expect(ROUTES.studio('memoir')).toBe('/studios/memoir');
    expect(ROUTES.persona('p1', 'memory')).toBe('/personas/p1/memory');
    expect(ROUTES.settings()).toBe('/settings');
    expect(ROUTES.settings('data-privacy')).toBe('/settings/data-privacy');
    expect(ROUTES.share('tok')).toBe('/share/tok');
    expect(ROUTES.embed('tok')).toBe('/embed/tok');
  });

  it('covers the planned app and public route patterns', () => {
    expect(APP_ROUTE_PATTERNS).toContain('/practice/s/:id/review');
    expect(APP_ROUTE_PATTERNS).toContain('/present/new');
    expect(APP_ROUTE_PATTERNS).toContain('/personas/:id/:tab?');
    expect(APP_ROUTE_PATTERNS).toContain('/settings/:section?');
    expect(PUBLIC_ROUTE_PATTERNS).toEqual(['/verify', '/share/:token', '/embed/:token']);
  });

  it('classifies app, public and server paths', () => {
    expect(isAppRoute('/')).toBe(true);
    expect(isAppRoute('/home')).toBe(true);
    expect(isAppRoute('/apps')).toBe(true);
    expect(isAppRoute('/practice/s/abc/review')).toBe(true);
    expect(isAppRoute('/imagine')).toBe(true);
    expect(isAppRoute('/animate')).toBe(true);
    expect(isAppRoute('/look')).toBe(true);
    expect(isAppRoute('/sing')).toBe(true);
    expect(isAppRoute('/sound')).toBe(true);
    expect(isAppRoute('/enhance')).toBe(true);
    expect(isAppRoute('/cutout')).toBe(true);
    expect(isAppRoute('/personas/p1/memory')).toBe(true);
    expect(isAppRoute('/studio')).toBe(true);
    expect(isAppRoute('/share/token')).toBe(false);
    expect(isAppRoute('/embed/token')).toBe(false);
    expect(isAppRoute('/verify')).toBe(false);
  });
});
