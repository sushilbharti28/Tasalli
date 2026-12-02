/**
 * v1.11 (founder 3 Dec 2026): telling a group of look-alike medicines apart. Pure helpers for the look-alike screen.
 * Only the family's own marks (numbers, colour marks, printed names) are involved, never what is in a medicine (rule 2).
 */
import type { Medicine } from '@/api/types';
import { nextNumberLabel } from './lookalike';

export type Method = 'number_label' | 'colour_mark' | 'say_printed_name';

/** The colours a family can mark with (contracts MARK_COLOURS): the first four show first, the rest under "More". */
export const MARK_COLOURS = [
  'red',
  'green',
  'blue',
  'yellow',
  'orange',
  'pink',
  'purple',
  'brown',
  'black',
  'grey',
] as const;
export const FIRST_MARKS = 4;
export const NO_MARK = 'none';

/** The method to show first: the one the group already uses (so existing marks stay), else the recommendation. */
export function startMethod(group: Medicine[], recommended: Method): Method {
  if (group.some((m) => m.numberLabel != null)) return 'number_label';
  if (group.some((m) => m.colourMark)) return 'colour_mark';
  if (group.some((m) => m.sayPrintedName)) return 'say_printed_name';
  return recommended;
}

/** Numbers for the group: existing ones are kept, the rest take the next free numbers of this person. */
export function numbersFor(group: Medicine[], all: Medicine[]): Record<string, number> {
  const inGroup = new Set(group.map((m) => m.id));
  const usedOutside = all.filter((m) => !inGroup.has(m.id)).map((m) => m.numberLabel);
  const out: Record<string, number> = {};
  const kept = new Set<number>();
  for (const m of group) {
    const n = m.numberLabel;
    if (n != null && !kept.has(n) && !usedOutside.includes(n)) {
      out[m.id!] = n;
      kept.add(n);
    }
  }
  for (const m of group) {
    if (out[m.id!] != null) continue;
    const n = nextNumberLabel([...usedOutside, ...Object.values(out)]);
    out[m.id!] = n;
  }
  return out;
}

/** Colour marks are complete when every medicine has one, no colour repeats and at most one is left plain. */
export function marksReady(group: Medicine[], marks: Record<string, string | undefined>): boolean {
  const picked = group.map((m) => marks[m.id!]);
  if (picked.some((x) => !x)) return false;
  if (picked.filter((x) => x === NO_MARK).length > 1) return false;
  return new Set(picked).size === picked.length;
}

/** Who already has a colour in this group (to cross it out on the other rows). */
export function markOwner(
  group: Medicine[],
  marks: Record<string, string | undefined>,
  colour: string,
  self: string,
) {
  return group.find((m) => m.id !== self && marks[m.id!] === colour);
}

const HI_MARK: Record<string, string> = {
  red: 'लाल',
  green: 'हरे',
  blue: 'नीले',
  yellow: 'पीले',
  orange: 'नारंगी',
  pink: 'गुलाबी',
  purple: 'बैंगनी',
  brown: 'भूरे',
  black: 'काले',
  grey: 'स्लेटी',
};

const spell = (name: string) =>
  name
    .toUpperCase()
    .split('')
    .filter((ch) => ch.trim())
    .join('-');

/** What the (Hindi) call says for this medicine with the chosen way (same lines as the call engine). */
export function callLine(m: Medicine, method: Method, value?: number | string): string {
  const pill = m.kind === 'tablet' || m.kind === 'capsule';
  const onStrip = m.appearance?.keptIn === 'strip' || (pill && !m.appearance?.keptIn);
  if (method === 'number_label') return `${onStrip ? 'इसके पत्ते पर' : 'इस पर'} ${value} नंबर लिखा है।`;
  if (method === 'say_printed_name') return `इसके पत्ते पर ${spell(m.stripName ?? '')} लिखा है।`;
  if (value === NO_MARK) return 'इस पर कोई निशान नहीं है।';
  return value ? `इस पर ${HI_MARK[String(value)] ?? value} रंग का निशान है।` : '';
}
