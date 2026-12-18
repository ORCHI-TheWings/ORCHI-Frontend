import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {useCurrentUser, useSession} from '@/auth/session';
import {Button} from '@/components/ui/button';
import {ScreenBody, ScreenHeader, Section} from '@/components/ui/layout';
import {AppText} from '@/components/ui/text';
import {Spacing} from '@/constants/theme';

/**
 * Temporary settings screen: account name and logout only.
 * The full account screen (N7: name, password, withdrawal) is a later bundle.
 */
export default function SettingsScreen() {
  const user = useCurrentUser();
  const {signOut} = useSession();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <>
      <ScreenHeader title="설정" />
      <ScreenBody>
        <Section title="계정">
          <View style={styles.account}>
            <AppText variant="bodyBold">{user.displayName}</AppText>
            {user.email ? (
              <AppText variant="caption">{user.email}</AppText>
            ) : null}
          </View>
        </Section>
        <Button
          label="로그아웃"
          onPress={async () => {
            setSigningOut(true);
            await signOut();
          }}
          loading={signingOut}
          style={styles.button}
        />
      </ScreenBody>
    </>
  );
}

const styles = StyleSheet.create({
  account: {gap: Spacing.xs},
  button: {alignSelf: 'flex-start'},
});
