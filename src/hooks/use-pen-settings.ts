import AsyncStorage from '@react-native-async-storage/async-storage';
import {useCallback, useEffect, useState} from 'react';

import {
  DEFAULT_PEN_SETTINGS,
  readPenSettings,
  type PenSettings,
} from '@/score/pen-style';

const KEY = 'orchi.penSettings.v1';

/**
 * Pen slot colors, sizes and added colors, kept on this device so the tool bar looks the
 * same next time. Until the stored settings are read the defaults are used.
 */
export function usePenSettings() {
  const [settings, setSettings] = useState<PenSettings>(DEFAULT_PEN_SETTINGS);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY)
      .then(raw => {
        if (active && raw) setSettings(readPenSettings(JSON.parse(raw)));
      })
      // Unreadable settings: keep the defaults.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const update = useCallback((change: (prev: PenSettings) => PenSettings) => {
    setSettings(prev => {
      const next = change(prev);
      // Losing the settings only resets the tool bar, so a failed write is ignored.
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return {settings, update};
}
