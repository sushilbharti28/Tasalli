import { Inject, Injectable } from '@nestjs/common';
import { AppConfig, CONFIG } from '../config';
import { Db } from '../db/db.service';
import { MedicineKind } from './look-alike';

export const MEDICINE_NAME_SOURCE = Symbol('MEDICINE_NAME_SOURCE');

export interface MedicineName {
  name: string;
  kind: MedicineKind;
}

/**
 * Autocomplete source (#30). Names only: no composition, no equivalence (safety rule 2).
 * FOLLOW-UP: replace the seed list with an import of the government drug-code data
 * once its licence has been confirmed for this use.
 */
export interface MedicineNameSource {
  search(q: string, kind: MedicineKind | undefined, limit: number): Promise<MedicineName[]>;
}

/** A small seed list of common names on Indian strips and bottles. */
export const SEED_MEDICINE_NAMES: MedicineName[] = [
  ['Amlodac', 'tablet'], ['Amlong', 'tablet'], ['Atorva', 'tablet'], ['Azithral', 'tablet'], ['Calpol', 'tablet'],
  ['Cardace', 'tablet'], ['Concor', 'tablet'], ['Crocin', 'tablet'], ['Dolo 650', 'tablet'], ['Ecosprin', 'tablet'],
  ['Eltroxin', 'tablet'], ['Galvus', 'tablet'], ['Gemer', 'tablet'], ['Glycomet', 'tablet'], ['Janumet', 'tablet'],
  ['Losar', 'tablet'], ['Met XL', 'tablet'], ['Pan 40', 'tablet'], ['Rosuvas', 'tablet'], ['Shelcal', 'tablet'],
  ['Stamlo', 'tablet'], ['Telma', 'tablet'], ['Thyronorm', 'tablet'], ['Zyloric', 'tablet'],
  ['Becosules', 'capsule'], ['Evion', 'capsule'], ['Omez', 'capsule'], ['Pantocid DSR', 'capsule'], ['Rabekind DSR', 'capsule'],
  ['Revital', 'capsule'], ['Uprise D3', 'capsule'],
  ['Ascoril', 'syrup'], ['Benadryl', 'syrup'], ['Cremaffin', 'syrup'], ['Cuff-off', 'syrup'], ['Digene', 'syrup'],
  ['Duphalac', 'syrup'], ['Grilinctus', 'syrup'], ['Liv 52', 'syrup'], ['Mucaine', 'syrup'],
].map(([name, kind]) => ({ name, kind: kind as MedicineKind }));

@Injectable()
export class SeedMedicineNameSource implements MedicineNameSource {
  async search(q: string, kind: MedicineKind | undefined, limit: number): Promise<MedicineName[]> {
    const needle = q.trim().toLowerCase();
    const matches = SEED_MEDICINE_NAMES.filter((m) => (!kind || m.kind === kind) && m.name.toLowerCase().includes(needle));
    // Prefix matches first, then alphabetical.
    matches.sort((a, b) => {
      const pa = a.name.toLowerCase().startsWith(needle) ? 0 : 1;
      const pb = b.name.toLowerCase().startsWith(needle) ? 0 : 1;
      return pa - pb || a.name.localeCompare(b.name);
    });
    return matches.slice(0, limit);
  }
}

/**
 * v1.9 (founder 1 Dec 2026): names from the medicine_names table (imported with `pnpm --filter @tasalli/api
 * import:medicine-names <csv>`), behind MEDICINE_NAMES_ENABLED. Off = no suggestions. While the table is empty
 * (local development) the seed list above is used. Prefix match on the lowercased name; shorter names first.
 */
@Injectable()
export class DbMedicineNameSource implements MedicineNameSource {
  private readonly seed = new SeedMedicineNameSource();
  constructor(
    private readonly db: Db,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  async search(q: string, kind: MedicineKind | undefined, limit: number): Promise<MedicineName[]> {
    if (!this.config.medicineNamesEnabled) return [];
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const any = await this.db.one(this.db, 'select 1 from medicine_names limit 1');
    if (!any) return this.seed.search(q, kind, limit);
    const like = needle.replace(/[\\%_]/g, (c) => `\\${c}`) + '%';
    const { rows } = await this.db.query<MedicineName>(
      `select name, kind::text as kind from medicine_names
        where lower(name) like $1 and ($2::medicine_kind is null or kind = $2::medicine_kind)
        order by length(name), name limit $3`,
      [like, kind ?? null, limit],
    );
    return rows;
  }
}
