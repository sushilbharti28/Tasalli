import type { TFunction } from 'i18next';

/**
 * Why adding a person was refused (POST /people 409 codes), in words the family can act on. Founder 4 Dec 2026:
 * one message for every reason ("asked not to be called, or the limit is reached") was confusing.
 */
export function addPersonError(t: TFunction, body: unknown): string {
  const code = (body as { code?: string } | undefined)?.code;
  switch (code) {
    case 'duplicate_number':
      return t('person.dupNumber');
    case 'number_blocked':
      return t('person.blocked');
    case 'limit_reached':
      return t('person.limit');
    case 'self_exists':
      return t('person.selfExists');
    default:
      return t('common.error');
  }
}
