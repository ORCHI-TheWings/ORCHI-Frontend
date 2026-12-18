import {Stack} from 'expo-router';
import {useEffect} from 'react';

import {useCurrentUser} from '@/auth/session';
import {AppShell} from '@/components/shell/app-shell';
import {USE_MOCKS} from '@/config';
import {Colors} from '@/constants/theme';
import {setMockUserId} from '@/mocks/api';

export default function AppLayout() {
  const user = useCurrentUser();
  useEffect(() => {
    if (USE_MOCKS) setMockUserId(user.userId);
  }, [user.userId]);

  return (
    <AppShell>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'none',
          contentStyle: {backgroundColor: Colors.background},
        }}
      />
    </AppShell>
  );
}
