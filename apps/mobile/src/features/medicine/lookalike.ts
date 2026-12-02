/**
 * Look-alike check. Safety rule 2: compares APPEARANCE FIELDS ONLY. It never looks at the
 * name, strength or anything about what is inside a medicine.
 *
 * Same rules as services/api/src/medicines/look-alike.ts (v1.11, founder 3 Dec 2026). Used by the check screen
 * to warn before saving and by the mock API. The real API (GET /people/{id}/look-alikes) is authoritative.
 */
import type { CanReadStrip, LookAlikeConflict, LookAlikeGroup, MedicineCreate } from '@/api/types';

type Comparable = Pick<
  MedicineCreate,
  'kind' | 'appearance' | 'numberLabel' | 'sayPrintedName' | 'colourMark'
> & {
  id?: string;
};

const norm = (v?: string | null) => {
  const t = (v ?? '').trim().toLowerCase();
  return t ? t : null;
};
/** Unknown counts as "could be the same": when in doubt, flag it. */
const sameOrUnknown = (a: string | null, b: string | null) => a === null || b === null || a === b;
const bothKnownAndSame = (a: string | null, b: string | null) =>
  a !== null && b !== null && a === b;
const bothKnownAndDifferent = (a: string | null, b: string | null) =>
  a !== null && b !== null && a !== b;

function looks(c: Comparable) {
  const a = c.appearance ?? {};
  return {
    kind: c.kind,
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

/** Would the parent possibly mix these two up, judging by what they look like? */
export function looksAlike(x: Comparable, y: Comparable): boolean {
  const a = looks(x);
  const b = looks(y);
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'other':
      return false;
    case 'syrup':
      return sameOrUnknown(a.packColour, b.packColour) && sameOrUnknown(a.capColour, b.capColour);
    case 'drops':
      return (
        bothKnownAndSame(a.packColour, b.packColour) && sameOrUnknown(a.capColour, b.capColour)
      );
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

/** For two look-alike pills, a pack difference the call can say. */
export function autoResolve(x: Comparable, y: Comparable): LookAlikeConflict['autoResolvedBy'] {
  const a = looks(x);
  const b = looks(y);
  if (a.kind !== 'tablet' && a.kind !== 'capsule') return null;
  const packaged = a.keptIn !== 'loose' && b.keptIn !== 'loose';
  if (packaged && bothKnownAndDifferent(a.packColour, b.packColour)) return 'pack_colour';
  if (
    a.keptIn === 'bottle' &&
    b.keptIn === 'bottle' &&
    bothKnownAndDifferent(a.capColour, b.capColour)
  )
    return 'cap_colour';
  if (packaged && bothKnownAndDifferent(a.printColour, b.printColour)) return 'print_colour';
  if (bothKnownAndDifferent(a.marking, b.marking)) return 'marking';
  return null;
}

/** Already told apart by the family: different numbers, different colour marks, or printed names on both. */
function toldApart(a: Comparable, b: Comparable): boolean {
  if (a.numberLabel != null && b.numberLabel != null && a.numberLabel !== b.numberLabel)
    return true;
  const ma = a.colourMark ?? null;
  const mb = b.colourMark ?? null;
  if (ma !== null && mb !== null && ma !== mb) return true;
  return !!a.sayPrintedName && !!b.sayPrintedName;
}

const recommend = (canReadStrip: CanReadStrip | undefined) =>
  canReadStrip === 'yes' ? ('say_printed_name' as const) : ('number_label' as const);

/** Conflicts for one medicine (the check screen's warning and green notes). */
export function findLookAlikes(
  candidate: Comparable,
  others: Comparable[],
  canReadStrip: CanReadStrip | undefined,
): LookAlikeConflict[] {
  const out: LookAlikeConflict[] = [];
  for (const other of others) {
    if (other.id && other.id === candidate.id) continue;
    if (!looksAlike(candidate, other) || toldApart(candidate, other)) continue;
    out.push({
      otherMedicineId: other.id,
      autoResolvedBy: autoResolve(candidate, other),
      recommended: recommend(canReadStrip),
    });
  }
  return out;
}

/** All look-alikes as groups: three that look the same are one group (mock API; same as the server). */
export function lookAlikeGroups(
  meds: (Comparable & { id: string })[],
  canReadStrip: CanReadStrip | undefined,
): LookAlikeGroup[] {
  const parent = meds.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const linked = new Set<number>();
  for (let i = 0; i < meds.length; i++)
    for (let j = i + 1; j < meds.length; j++) {
      const a = meds[i]!;
      const b = meds[j]!;
      if (!looksAlike(a, b) || autoResolve(a, b) || toldApart(a, b)) continue;
      parent[find(j)] = find(i);
      linked.add(i).add(j);
    }
  const groups = new Map<number, string[]>();
  for (const i of [...linked].sort((x, y) => x - y)) {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), meds[i]!.id]);
  }
  return [...groups.values()].map((medicineIds) => ({
    medicineIds,
    recommended: recommend(canReadStrip),
  }));
}

/** Smallest positive number label not used by this person's medicines. */
export function nextNumberLabel(used: (number | null | undefined)[], skip: number[] = []): number {
  const taken = new Set([...used.filter((n): n is number => typeof n === 'number'), ...skip]);
  let n = 1;
  while (taken.has(n)) n += 1;
  return n;
}
