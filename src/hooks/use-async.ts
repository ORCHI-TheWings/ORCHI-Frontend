import {useFocusEffect} from 'expo-router';
import {useCallback, useEffect, useRef, useState} from 'react';

export type AsyncState<T> = {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
};

/**
 * Runs `load` when `key` changes (and on reload). Pass null as key to skip.
 * Results of stale calls are dropped.
 */
export function useAsync<T>(
  key: string | null,
  load: () => Promise<T>,
): AsyncState<T> {
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{
    key: string | null;
    nonce: number;
    data: T | undefined;
    error: unknown;
  }>({key: null, nonce: -1, data: undefined, error: undefined});

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    loadRef.current().then(
      data => {
        if (!cancelled) setState({key, nonce, data, error: undefined});
      },
      (error: unknown) => {
        if (!cancelled) setState({key, nonce, data: undefined, error});
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, nonce]);

  const reload = useCallback(() => setNonce(n => n + 1), []);
  const current = state.key === key && state.nonce === nonce;
  return {
    data: state.key === key ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: key !== null && !current,
    reload,
  };
}

/** Calls `reload` when the screen regains focus (not on the first focus). */
export function useReloadOnFocus(reload: () => void) {
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) reload();
      focusedOnce.current = true;
    }, [reload]),
  );
}
