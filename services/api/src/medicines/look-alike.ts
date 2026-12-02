/**
 * Look-alike check (#28). Safety rule 2: this compares APPEARANCE ONLY.
 * The input types below deliberately have no name, strength or composition fields,
 * so this module cannot compare what is inside a medicine.
 */
export type MedicineKind = 'tablet' | 'capsule' | 'syrup' | 'drops' | 'inhaler' | 'sachet' | 'injection' | 'other';

export interface AppearanceOnly {
  kind: MedicineKind;
  colourPrimary: string | null;
  colourSecondary: string | null;
  shape: string | null;
  size: string | null;
  marking: string | null;
  keptIn: string | null;
  packColour: string | null;
  printColour: string | null;
  capColour: string | null;
}

export interface LookAlikeCandidate {
  id: string;
  appearance: AppearanceOnly;
  /** The family's own disambiguation choices (not medicine content). */
  numberLabel: number | null;
  sayPrintedName: boolean;
  /** v1.11: sticker or marker colour, or 'none' (left plain in a marked group). */
  colourMark?: string | null;
}

export type AutoResolvedBy = 'pack_colour' | 'cap_colour' | 'print_colour' | 'marking';
export type Recommendation = 'number_label' | 'say_printed_name';

export interface LookAlikeConflict {
  otherMedicineId: string;
  autoResolvedBy: AutoResolvedBy | null;
  recommended: Recommendation;
}

const norm = (v: string | null | undefined): string | null => {
  const t = v?.trim().toLowerCase();
  return t ? t : null;
};
/** Unknown counts as "could be the same": when in doubt, flag it. */
const sameOrUnknown = (a: string | null, b: string | null) => a === null || b === null || a === b;
const bothKnownAndDifferent = (a: string | null, b: string | null) => a !== null && b !== null && a !== b;
const bothKnownAndSame = (a: string | null, b: string | null) => a !== null && b !== null && a === b;

function normalise(a: AppearanceOnly): AppearanceOnly {
  return {
    kind: a.kind,
    colourPrimary: norm(a.colourPrimary),
    colourSecondary: norm(a.colourSecondary),
    shape: norm(a.shape),
    size: norm(a.size),
    marking: norm(a.marking) === 'unknown' ? null : norm(a.marking),
    keptIn: norm(a.keptIn),
    packColour: norm(a.packColour),
    printColour: norm(a.printColour),
    capColour: norm(a.capColour),
  };
}

/**
 * Would the parent possibly mix these two up, judging by what they look like?
 * v1.11 (founder 3 Dec 2026): every kind except "other" (free description) is compared by the fields the app asks for it.
 * Pills: unknown counts as "could be the same". Drops, inhaler, injection, sachet: compared only when both have the
 * colour (older rows saved before the colour question are not flagged).
 */
export function looksAlike(x: AppearanceOnly, y: AppearanceOnly): boolean {
  const a = normalise(x);
  const b = normalise(y);
  if (a.kind !== b.kind) return false; // a syrup bottle never looks like a tablet; tablets and capsules differ
  switch (a.kind) {
    case 'other':
      return false;
    case 'syrup':
      return sameOrUnknown(a.packColour, b.packColour) && sameOrUnknown(a.capColour, b.capColour);
    case 'drops':
      return bothKnownAndSame(a.packColour, b.packColour) && sameOrUnknown(a.capColour, b.capColour);
    case 'sachet':
      return bothKnownAndSame(a.packColour, b.packColour);
    case 'inhaler':
    case 'injection':
      return bothKnownAndSame(a.colourPrimary, b.colourPrimary);
    default:
      return (
        sameOrUnknown(a.colourPrimary, b.colourPrimary) &&
        sameOrUnknown(a.colourSecondary, b.colourSecondary) &&
        sameOrUnknown(a.shape, b.shape) &&
        sameOrUnknown(a.size, b.size)
      );
  }
}

/**
 * For two look-alike pills, a difference in the pack the call can mention: strip or bottle colour, then cap colour
 * (two bottles), then print colour (older rows), then marking. Packs only help when neither is kept loose.
 * Syrup, drops, inhaler, injection and sachet have no separate pack: their colours are already compared above.
 */
export function autoResolve(x: AppearanceOnly, y: AppearanceOnly): AutoResolvedBy | null {
  const a = normalise(x);
  const b = normalise(y);
  if (a.kind !== 'tablet' && a.kind !== 'capsule') return null;
  const packaged = a.keptIn !== 'loose' && b.keptIn !== 'loose';
  if (packaged && bothKnownAndDifferent(a.packColour, b.packColour)) return 'pack_colour';
  if (a.keptIn === 'bottle' && b.keptIn === 'bottle' && bothKnownAndDifferent(a.capColour, b.capColour)) return 'cap_colour';
  if (packaged && bothKnownAndDifferent(a.printColour, b.printColour)) return 'print_colour';
  if (bothKnownAndDifferent(a.marking, b.marking)) return 'marking';
  return null;
}

/** Parent can read the printed name -> say it; otherwise (no / not sure) -> a number written on the strip. */
export function recommend(canReadStrip: 'yes' | 'no' | 'not_sure'): Recommendation {
  return canReadStrip === 'yes' ? 'say_printed_name' : 'number_label';
}

/** The family already told them apart: distinct numbers on both, or the printed name said for both. */
function resolvedByFamily(a: LookAlikeCandidate, b: LookAlikeCandidate): boolean {
  if (a.numberLabel !== null && b.numberLabel !== null && a.numberLabel !== b.numberLabel) return true;
  // v1.11: different colour marks; 'none' (left plain) counts as a mark of its own, but two plain ones do not.
  const ma = a.colourMark ?? null;
  const mb = b.colourMark ?? null;
  if (ma !== null && mb !== null && ma !== mb) return true;
  return a.sayPrintedName && b.sayPrintedName;
}

export function findLookAlikes(
  target: LookAlikeCandidate,
  others: LookAlikeCandidate[],
  canReadStrip: 'yes' | 'no' | 'not_sure',
): LookAlikeConflict[] {
  const out: LookAlikeConflict[] = [];
  for (const other of others) {
    if (other.id === target.id) continue;
    if (!looksAlike(target.appearance, other.appearance)) continue;
    if (resolvedByFamily(target, other)) continue;
    out.push({
      otherMedicineId: other.id,
      autoResolvedBy: autoResolve(target.appearance, other.appearance),
      recommended: recommend(canReadStrip),
    });
  }
  return out;
}

export interface LookAlikeGroup {
  medicineIds: string[];
  recommended: Recommendation;
}

/**
 * v1.11: all of a person's look-alikes as groups. Two medicines are linked when they look alike, nothing in the pack
 * tells them apart and the family has not told them apart; a group is everything linked together (so three look-alike
 * medicines are one group, also when two of them were already numbered). Order follows the input.
 */
export function lookAlikeGroups(meds: LookAlikeCandidate[], canReadStrip: 'yes' | 'no' | 'not_sure'): LookAlikeGroup[] {
  const parent = meds.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const linked = new Set<number>();
  for (let i = 0; i < meds.length; i++) {
    for (let j = i + 1; j < meds.length; j++) {
      const a = meds[i]!;
      const b = meds[j]!;
      if (!looksAlike(a.appearance, b.appearance) || autoResolve(a.appearance, b.appearance) || resolvedByFamily(a, b)) continue;
      parent[find(j)] = find(i);
      linked.add(i).add(j);
    }
  }
  const groups = new Map<number, string[]>();
  for (const i of [...linked].sort((x, y) => x - y)) {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), meds[i]!.id]);
  }
  return [...groups.values()].map((medicineIds) => ({ medicineIds, recommended: recommend(canReadStrip) }));
}
