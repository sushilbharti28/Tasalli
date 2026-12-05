/**
 * Website laptop layout (founder 5 Dec 2026, web phase 2; canvas https://claude.ai/artifact/Tpn2iqEzAnZHDVjuysTPPb).
 * Under 900 px wide (phones, phone browsers, small windows) everything stays the phone layout.
 */
import { Platform, useWindowDimensions } from 'react-native';

export const LAPTOP_MIN_WIDTH = 900;
/** The left menu's width and the most the content grows to. */
export const NAV_WIDTH = 240;
export const CONTENT_MAX = 1200;
/** Step-by-step (dark) screens: one centred column of this width. */
export const STEP_WIDTH: Record<string, number> = {
  welcome: 520,
  'sign-in': 520,
  'person/[id]/look-alike': 720,
};
export const STEP_DEFAULT_WIDTH = 640;

export function isLaptop(width: number, os: string = Platform.OS): boolean {
  return os === 'web' && width >= LAPTOP_MIN_WIDTH;
}

export function useLaptop(): boolean {
  const { width } = useWindowDimensions();
  return isLaptop(width);
}

/** Side padding that keeps a column of `column` px centred in `width` px (never less than `min`). */
export function centred(width: number, column: number, min = 0): number {
  return Math.max(min, Math.floor((width - column) / 2));
}

/** Screens that show the left menu on a laptop: the four tabs and a person's page. */
export function showsNav(pathname: string): boolean {
  if (['/', '/history', '/plans', '/settings'].includes(pathname)) return true;
  // A person's page is /person/<id>; /person/add is the add-someone questions (a step screen).
  return /^\/person\/[^/]+$/.test(pathname) && pathname !== '/person/add';
}
