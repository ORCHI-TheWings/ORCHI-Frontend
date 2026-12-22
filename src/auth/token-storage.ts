import * as SecureStore from 'expo-secure-store';
import {Platform} from 'react-native';

const REFRESH_TOKEN_KEY = 'orchi.refreshToken';

// SecureStore has no web implementation. The web build is only for development,
// so it falls back to localStorage there.
const useWebStorage = Platform.OS === 'web';

export async function loadRefreshToken(): Promise<string | null> {
  if (useWebStorage)
    return globalThis.localStorage?.getItem(REFRESH_TOKEN_KEY) ?? null;
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function saveRefreshToken(token: string): Promise<void> {
  if (useWebStorage) {
    globalThis.localStorage?.setItem(REFRESH_TOKEN_KEY, token);
    return;
  }
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearRefreshToken(): Promise<void> {
  if (useWebStorage) {
    globalThis.localStorage?.removeItem(REFRESH_TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}
