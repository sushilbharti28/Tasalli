/**
 * Local text preview of what the reminder call will say, for the check screen (before the
 * medicine exists on the server). Follows docs/call-scripts.md. Safety rule 1: every variable
 * part (name, amount, extra instruction) is inserted VERBATIM as the family typed it; the
 * template never adds, converts or computes an amount.
 *
 * After saving, GET /medicines/{id}/preview (server, recorded voice) is authoritative.
 */
import type { CallLanguage, MedicineCreate } from '@/api/types';

/** D20 Hinglish (founder 11 Dec 2026): both words where people use either, as on the call. Said before "rang ki/ka". */
const HI_COLOUR: Record<string, string> = {
  white: 'safed',
  cream: 'cream',
  yellow: 'peele',
  orange: 'narangi yaani orange',
  pink: 'gulabi yaani pink',
  red: 'laal',
  maroon: 'gehre laal yaani maroon',
  brown: 'bhoore yaani brown',
  green: 'hare',
  blue: 'neele',
  purple: 'baingani yaani purple',
  grey: 'slate yaani grey',
  black: 'kaale',
  silver: 'chaandi yaani silver',
  gold: 'sunehre yaani golden',
  clear: 'sheeshe jaise',
};
const HI_SIZE: Record<string, string> = {
  very_small: 'bahut chhoti si',
  small: 'chhoti si',
  large: 'badi si',
};
const HI_SHAPE: Record<string, string> = {
  round: 'gol',
  oval: 'oval',
  long: 'lambi',
  square: 'chaukor',
};
const HI_KIND: Record<string, string> = {
  tablet: 'goli',
  capsule: 'capsule',
  syrup: 'syrup',
  other: 'dawai',
};
const HI_FOOD: Record<string, string> = {
  before: 'khane se pehle',
  after: 'khane ke baad',
  with: 'khane ke saath',
  any: '',
};
/** Breakfast-time doses: the call says "Nashte se pehle / ke baad" (call-engine templates, food_morning). */
const HI_FOOD_MORNING: Record<string, string> = {
  before: 'nashte se pehle',
  after: 'nashte ke baad',
  with: 'nashte ke saath',
  any: '',
};

export interface PreviewInput {
  medicine: MedicineCreate;
  /** The person's full name; calls greet them by its first word ("Namaste Ramesh ji"), never by the nickname. */
  fullName: string;
  language: CallLanguage;
  scheduleIndex?: number;
}

/**
 * v1.8: mirrors the one-medicine-at-a-time call (services/call-engine, Hindi v1.6 wording, D20 Hinglish): greeting, who is calling,
 * the medicine with its name and look, then the question. Only Hindi calls exist today; other languages show the same.
 */
export function buildPreviewText({
  medicine: m,
  fullName,
  scheduleIndex = 0,
}: PreviewInput): string {
  const s = m.schedules[scheduleIndex] ?? m.schedules[0];
  const a = m.appearance ?? {};
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  const colour = (c?: string) => (c ? (HI_COLOUR[c] ?? c) : '');
  // Tablet: feminine (goli); capsule: masculine. Same sentence as the call: "Yeh chhoti si safed rang ki gol goli hai."
  const fem = m.kind === 'tablet';
  const size = a.size
    ? fem
      ? HI_SIZE[a.size]
      : HI_SIZE[a.size]?.replace(/i si$/, 'a sa').replace(/i$/, 'a')
    : '';
  const look =
    m.kind === 'tablet' || m.kind === 'capsule'
      ? ` Yeh ${[size, a.colourPrimary ? `${colour(a.colourPrimary)} rang ${fem ? 'ki' : 'ka'}` : '', fem && a.shape ? HI_SHAPE[a.shape] : ''].filter(Boolean).join(' ')} ${HI_KIND[m.kind]} hai.`
      : '';
  const pack =
    a.keptIn === 'strip' && a.packColour
      ? ` Iska patta ${colour(a.packColour)} rang ka hai.`
      : a.keptIn === 'bottle' && a.packColour
        ? ` Iski bottle ${colour(a.packColour)} rang ki hai.`
        : a.keptIn === 'loose'
          ? ' Yeh dibbe mein khuli rakhi hai.'
          : '';
  const dis =
    m.numberLabel != null
      ? ` Iske patte par ${m.numberLabel} number likha hai.`
      : m.sayPrintedName
        ? ` Iske patte par ${spell(m.stripName)} likha hai.`
        : '';
  const morning = s?.meal ? s.meal === 'breakfast' : !!s && s.localTime < '11:00';
  const foodWord = s ? (morning ? HI_FOOD_MORNING : HI_FOOD)[s.food] : '';
  const food = foodWord ? ` ${foodWord.charAt(0).toUpperCase()}${foodWord.slice(1)}.` : '';
  const extra = m.extraInstruction ? ` ${m.extraInstruction}.` : '';
  const strength = m.strengthText ? ` ${m.strengthText}` : '';
  // D20: the family's name first, left out when it is the printed name (as on the call).
  const spoken =
    m.spokenName.trim() && m.spokenName.trim().toLowerCase() !== m.stripName.trim().toLowerCase()
      ? ` ${m.spokenName.trim()}.`
      : '';
  return `Namaste ${first} ji. Hum Tasalli app ki taraf se bol rahe hain. Aapki dawai:${spoken} ${m.stripName}${strength}, ${s?.amountText ?? ''}.${look}${pack}${dis}${food}${extra} Dawai lene ke baad, "haan" boliye, ya 1 dabaiye.`;
}

/** "Amlodac" -> "A-M-L-O-D-A-C" (letters of the printed name, as in docs/call-scripts.md). */
export function spell(name: string): string {
  return name
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .split('')
    .join('-');
}

export function speechLocale(language: CallLanguage): string {
  return { hi: 'hi-IN', en: 'en-IN', bn: 'bn-IN', mr: 'mr-IN', ta: 'ta-IN', te: 'te-IN' }[language];
}
