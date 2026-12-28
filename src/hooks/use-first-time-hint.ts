import AsyncStorage from '@react-native-async-storage/async-storage';
import {useEffect, useState} from 'react';

const PREFIX = 'orchi.hintSeen.';

/**
 * Whether a how-to hint should show: only until the first time it is shown on this
 * device. Pass `active` while the hint would be visible. The first time it becomes
 * active the hint shows and is marked as seen, and it stays visible until the screen
 * goes away; on later visits it returns false. Until storage is read it returns false,
 * so a hint never flashes for someone who has already seen it.
 */
export function useFirstTimeHint(name: string, active: boolean) {
  const [seen, setSeen] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(PREFIX + name)
      .then(raw => {
        if (alive) setSeen(raw === '1');
      })
      // Unreadable storage: treat the hint as not seen.
      .catch(() => {
        if (alive) setSeen(false);
      });
    return () => {
      alive = false;
    };
  }, [name]);

  // `seen` is read once per screen, so after the first showing it stays false here and the
  // hint keeps showing until the screen goes away.
  const show = active && seen === false;

  useEffect(() => {
    // Failing to store it only means the hint shows once more.
    if (show) AsyncStorage.setItem(PREFIX + name, '1').catch(() => {});
  }, [show, name]);

  return show;
}
