/**
 * Medicine names for autocomplete (v1.9, founder 1 Dec 2026): read a CSV with a name column (the GitHub
 * junioralive/Indian-Medicine-Dataset for now; docs/research/medicine-name-sources.md), keep names only (safety rule 2),
 * drop discontinued rows, read the kind from the name ("… Tablet", "… Syrup"), and store them in medicine_names.
 * Pure parts are unit tested; the CLI is src/db/medicine-names-cli.ts.
 */
export type NameKind = 'tablet' | 'capsule' | 'syrup' | 'drops' | 'inhaler' | 'sachet' | 'injection' | 'other';

/** Splits CSV text into rows. Handles quoted fields, doubled quotes and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const KIND_WORDS: [RegExp, NameKind][] = [
  [/\b(tablets?|tab)\b/i, 'tablet'],
  [/\b(capsules?|cap)\b/i, 'capsule'],
  [/\b(syrup|suspension|oral solution|elixir|linctus)\b/i, 'syrup'],
  [/\b(drops?|eye drop|ear drop)\b/i, 'drops'],
  [/\b(inhaler|rotacaps?|respules?|redicaps?)\b/i, 'inhaler'],
  [/\b(sachets?)\b/i, 'sachet'],
  [/\b(injection|inj)\b/i, 'injection'],
];

/** The kind printed in the name, e.g. "Dolo 650 Tablet" -> tablet; anything else -> other. */
export function kindFromName(name: string): NameKind {
  for (const [re, kind] of KIND_WORDS) if (re.test(name)) return kind;
  return 'other';
}

/** Unique, trimmed names with their kind; discontinued rows dropped. */
export function namesFromCsv(text: string): { name: string; kind: NameKind }[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const cols = header.map((h) => h.trim().toLowerCase());
  const nameCol = cols.findIndex((h) => h === 'name' || h === 'medicine_name' || h === 'medicine name');
  if (nameCol < 0) throw new Error('No "name" column in the CSV header');
  const discCol = cols.findIndex((h) => h.includes('discontinued'));
  const seen = new Map<string, { name: string; kind: NameKind }>();
  for (const r of rows) {
    if (discCol >= 0 && /^(true|yes|1)$/i.test((r[discCol] ?? '').trim())) continue;
    const name = (r[nameCol] ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 120) continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) seen.set(key, { name, kind: kindFromName(name) });
  }
  return [...seen.values()];
}
