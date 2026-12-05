import * as SecureStore from 'expo-secure-store';

/** Phones: SecureStore (encrypted on the device). The website uses store.web.ts. */
export const store = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
