/**
 * Website (founder 5 Dec 2026, web phase 1): browser storage in place of SecureStore, which phones only have.
 * Same keys and values as the app. Signing out clears them (removeItem).
 */
const ls = (): Storage | null => (typeof window !== 'undefined' ? window.localStorage : null);

export const store = {
  get: async (key: string) => ls()?.getItem(key) ?? null,
  set: async (key: string, value: string) => {
    ls()?.setItem(key, value);
  },
  remove: async (key: string) => {
    ls()?.removeItem(key);
  },
};
