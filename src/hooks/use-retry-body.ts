import {useRef} from 'react';

/**
 * Keeps the body of a create request whose answer never arrived, so pressing the button again
 * resends it unchanged: same client-made key (sessionId) and same startedAt. The server then
 * treats it as the same request (api-spec §1.5 멱등 판정) instead of a second session.
 * A different `key` (the user changed the settings) makes a fresh body.
 */
export function useRetryBody<T>() {
  const pending = useRef<{key: string; body: T} | null>(null);
  return {
    bodyFor(key: string, make: () => T): T {
      if (pending.current?.key !== key) pending.current = {key, body: make()};
      return pending.current.body;
    },
    /** The request succeeded or was refused for good: the next press starts anew. */
    done() {
      pending.current = null;
    },
  };
}
