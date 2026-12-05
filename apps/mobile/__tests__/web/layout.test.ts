/** Website laptop layout (founder 5 Dec 2026, web phase 2): when it applies and where the menu shows. */
import { centred, isLaptop, LAPTOP_MIN_WIDTH, showsNav } from '@/lib/layout';
import { spaced } from '@/components/DayTimeline';

describe('laptop layout rules', () => {
  it('laptop layout only on the website and only from 900 px wide', () => {
    expect(isLaptop(LAPTOP_MIN_WIDTH, 'web')).toBe(true);
    expect(isLaptop(1280, 'web')).toBe(true);
    expect(isLaptop(899, 'web')).toBe(false); // phone browsers and small windows: phone layout
    expect(isLaptop(1280, 'android')).toBe(false); // the phone app never
  });

  it('the left menu shows on the four tabs and a person page, not on step screens', () => {
    for (const p of ['/', '/history', '/plans', '/settings', '/person/abc'])
      expect(showsNav(p)).toBe(true);
    for (const p of [
      '/sign-in',
      '/setup',
      '/person/abc/medicine/new',
      '/person/abc/look-alike',
      '/person/add',
    ])
      expect(showsNav(p)).toBe(false);
  });

  it('centres a column and keeps a minimum side space', () => {
    expect(centred(1280, 640)).toBe(320);
    expect(centred(600, 640)).toBe(0);
    expect(centred(1040, 1200, 40)).toBe(40);
  });

  it('Call Papa on a laptop shows the number spaced for reading', () => {
    expect(spaced('+919876512861')).toBe('+91 98765 12861');
    expect(spaced('+14155550100')).toBe('+14155550100');
  });
});
