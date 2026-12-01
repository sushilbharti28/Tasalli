/** How a saved medicine is described in the light screens (Papa's page, the medicine page). Dosage as saved (rule 1). */
import type { TFunction } from 'i18next';
import type { Medicine } from '@/api/types';
import { displayHhmm } from '@/lib/time';
import { oftenOf } from './day';
import { dosageLabel } from './draft';
import { describeOften } from './screens';

/** "White · Round · Small · In a strip" (appearance only). */
export function looksOf(t: TFunction, m: Medicine): string {
  const a = m.appearance ?? {};
  return [
    a.colourPrimary && t(`colours.${a.colourPrimary}`),
    a.shape && t(`med.shapes.${a.shape}`),
    a.size && t(`med.sizes.${a.size}`),
    a.keptIn && t(`med.kept.${a.keptIn}`),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One line per time: "9:00 AM · Dosage 1 · Every day". */
export function whenLinesOf(t: TFunction, lang: string, m: Medicine): string[] {
  const words = {
    dosage: t('addMed.when.dosage'),
    chammach: t('med.unit.chammach'),
    ml: t('med.unit.ml'),
  };
  return (m.schedules ?? []).map(
    (s) =>
      `${displayHhmm((s.localTime ?? '').slice(0, 5))} · ${dosageLabel(s.amountText ?? '', words)} · ${describeOften(t, lang, oftenOf(s))}`,
  );
}

/** "Glycomet 500 · #2" */
export function fullNameOf(m: Medicine): string {
  return `${m.stripName ?? ''}${m.strengthText ? ` ${m.strengthText}` : ''}${m.numberLabel != null ? ` · #${m.numberLabel}` : ''}`;
}
