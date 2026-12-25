/**
 * Demo session: signed in without a server, as a mock user. Offered only when
 * EXPO_PUBLIC_USE_MOCKS=true. While it is on, data modules that normally call the real API
 * (groups) read the in-memory mocks too. It is not persisted: a reload returns to login.
 */
import type {Schemas} from '@/api/client';

export const DEMO_USER: Schemas['User'] = {
  userId: 'mock-user-me',
  email: 'demo@orchi.app',
  displayName: '시연 사용자',
  accountStatus: 'ACTIVE',
  timezone: 'Asia/Seoul',
};

let demo = false;

export function isDemoSession(): boolean {
  return demo;
}

export function setDemoSession(on: boolean): void {
  demo = on;
}
