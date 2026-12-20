import {Stack} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {StatusBar} from 'expo-status-bar';
import {StyleSheet} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {SessionProvider, useSession} from '@/auth/session';
import {Colors} from '@/constants/theme';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const {state} = useSession();
  // The splash screen stays up while the session is restored (see SessionProvider).
  if (state.status === 'loading') return null;
  const signedIn = state.status === 'signedIn';

  // The only login guard in the app: screens in (app) exist only while signed in.
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {backgroundColor: Colors.background},
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SessionProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({root: {flex: 1}});
