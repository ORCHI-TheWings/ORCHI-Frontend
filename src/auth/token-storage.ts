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

const PENDING_GROUP_KEY = 'orci.pendingPersonalGroup';

/** The user whose personal group still has to be created (sign-up could not finish it). */
export async function loadPendingPersonalGroup(): Promise<string | null> {
  if (useWebStorage)
    return globalThis.localStorage?.getItem(PENDING_GROUP_KEY) ?? null;
  return SecureStore.getItemAsync(PENDING_GROUP_KEY);
}

/** `mark` is the user id, or `email:<address>` when the id is not known yet; null clears it. */
export async function savePendingPersonalGroup(
  mark: string | null,
): Promise<void> {
  if (useWebStorage) {
    if (mark) globalThis.localStorage?.setItem(PENDING_GROUP_KEY, mark);
    else globalThis.localStorage?.removeItem(PENDING_GROUP_KEY);
    return;
  }
  if (mark) await SecureStore.setItemAsync(PENDING_GROUP_KEY, mark);
  else await SecureStore.deleteItemAsync(PENDING_GROUP_KEY);
}

export async function clearRefreshToken(): Promise<void> {
  if (useWebStorage) {
    globalThis.localStorage?.removeItem(REFRESH_TOKEN_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}
