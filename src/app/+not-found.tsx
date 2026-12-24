import {router, Stack} from 'expo-router';
import {StyleSheet, View} from 'react-native';

import {useSession} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {EmptyView} from '@/components/ui/layout';
import {Routes} from '@/constants/routes';
import {Colors} from '@/constants/theme';

/**
 * Any address the app has no screen for (#40). Replaces Expo Router's English default. Home is
 * behind the login guard, so a signed-out visitor is sent to the login screen instead.
 */
export default function NotFoundScreen() {
  const signedIn = useSession().state.status === 'signedIn';
  return (
    <View style={styles.root}>
      <Stack.Screen options={{title: '페이지를 찾을 수 없어요'}} />
      <EmptyView
        title="페이지를 찾을 수 없어요"
        body="주소가 바뀌었거나 없는 화면이에요."
        action={
          <Button
            label={signedIn ? '홈으로' : '로그인으로'}
            variant="primary"
            onPress={() =>
              router.replace(signedIn ? Routes.home : Routes.login)
            }
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: Colors.background},
});
