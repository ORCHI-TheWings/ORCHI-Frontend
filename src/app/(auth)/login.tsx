import {Link, useLocalSearchParams} from 'expo-router';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {useSession} from '@/auth/session';
import {AuthCard} from '@/components/auth-card';
import {Button} from '@/components/ui/button';
import {ErrorText, TextField} from '@/components/ui/controls';
import {AppText} from '@/components/ui/text';
import {USE_MOCKS} from '@/config';
import {Routes} from '@/constants/routes';
import {Spacing} from '@/constants/theme';

export default function LoginScreen() {
  const {state, signIn, signInDemo} = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {signedUp} = useLocalSearchParams<{signedUp?: string}>();
  const notice =
    signedUp === '1'
      ? '가입은 완료됐어요. 로그인해 주세요.'
      : state.status === 'signedOut'
        ? state.notice
        : undefined;
  const canSubmit = email.trim().length > 0 && password.length > 0;

  const submit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      // The root layout guard switches to the app on success.
    } catch (e) {
      setError(
        errorMessage(e, {
          byCode: {INVALID_CREDENTIALS: '이메일 또는 비밀번호가 맞지 않아요.'},
          byStatus: {401: '이메일 또는 비밀번호가 맞지 않아요.'},
        }),
      );
      setSubmitting(false);
    }
  };

  return (
    <AuthCard title="로그인">
      {notice && !error ? <AppText variant="caption">{notice}</AppText> : null}
      <TextField
        label="이메일"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        editable={!submitting}
      />
      <TextField
        label="비밀번호"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!submitting}
      />
      <ErrorText message={error} />
      <Button
        label="로그인"
        variant="primary"
        size="lg"
        onPress={submit}
        disabled={!canSubmit}
        loading={submitting}
      />
      {USE_MOCKS ? (
        // Shown only with EXPO_PUBLIC_USE_MOCKS=true: browse the app without a server.
        <Button
          label="시연 계정으로 둘러보기"
          size="lg"
          onPress={signInDemo}
          disabled={submitting}
        />
      ) : null}
      <View style={styles.footer}>
        <AppText variant="caption">계정이 없나요?</AppText>
        <Link href={Routes.signup} replace>
          <AppText variant="bodyBold" style={styles.link}>
            회원가입
          </AppText>
        </Link>
      </View>
    </AuthCard>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  link: {textDecorationLine: 'underline'},
});
