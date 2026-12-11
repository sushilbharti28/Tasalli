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
/** D22: the meal in the opening, as the call says it ({meal_phrase} + "ki"; call-engine mealPhrase). */
const HI_MEAL: Record<string, string> = {
  breakfast: 'nashte',
  lunch: 'dopahar ke khane',
  dinner: 'raat ke khane',
};
const HI_FOOD_REL: Record<string, string> = {
  before: 'se pehle',
  after: 'ke baad',
  with: 'ke saath',
};

/** "nashte ke baad ki", "raat ki" (bedtime), "subah ki" (no food rule): the meal the family picked wins over the hour. */
function mealOf(s?: { localTime: string; food: string; meal?: string | null }): string {
  if (!s) return '';
  const hour = Number(s.localTime.slice(0, 2));
  if (s.meal === 'bedtime') return 'raat ki';
  if (s.food === 'any' || !HI_FOOD_REL[s.food]) {
    return hour < 11 ? 'subah ki' : hour < 16 ? 'dopahar ki' : hour < 19 ? 'shaam ki' : 'raat ki';
  }
  const meal = HI_MEAL[s.meal ?? (hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : 'dinner')];
  return `${meal} ${HI_FOOD_REL[s.food]} ki`;
}

export interface PreviewInput {
  medicine: MedicineCreate;
  /** The person's full name; calls greet them by its first word ("Namaste Ramesh ji"), never by the nickname. */
  fullName: string;
  language: CallLanguage;
  scheduleIndex?: number;
}

/**
 * Mirrors the one-medicine-at-a-time call (services/call-engine, D20 Hinglish): the D22 opening (who is calling, the meal and the
 * family's name for the medicine, "are you ready?"), the medicine with its name and look, then the question. Only Hindi calls exist
 * today; other languages show the same.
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
  const meal = mealOf(s);
  const extra = m.extraInstruction ? ` ${m.extraInstruction}.` : '';
  const strength = m.strengthText ? ` ${m.strengthText}` : '';
  // D20: the family's name first, left out when it is the printed name (as on the call).
  const spoken =
    m.spokenName.trim() && m.spokenName.trim().toLowerCase() !== m.stripName.trim().toLowerCase()
      ? ` ${m.spokenName.trim()}.`
      : '';
  // D22 opening (founder 11 Dec 2026): the family's name for the medicine exactly as typed (safety rules 1 and 2).
  const opening = `${meal.charAt(0).toUpperCase()}${meal.slice(1)} dawai ka time ho gaya hai: ${m.spokenName.trim()}. Kya aap abhi dawai lene ke liye taiyaar hain?`;
  return `Namaste ${first} ji. Hum Tasalli app ki taraf se bol rahe hain. ${opening} Aapki dawai:${spoken} ${m.stripName}${strength}, ${s?.amountText ?? ''}.${look}${pack}${dis}${extra} Ab yeh dawai le lijiye, hum ruke hain. Le lene ke baad "haan" boliye, ya 1 dabaiye.`; // D26: the call's question (D22)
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
