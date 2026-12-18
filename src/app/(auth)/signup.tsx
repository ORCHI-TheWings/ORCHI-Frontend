import {Link, router} from 'expo-router';
import {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {errorMessage} from '@/api/errors';
import {SignedUpButLoginFailed, useSession} from '@/auth/session';
import {AuthCard} from '@/components/auth-card';
import {Button} from '@/components/ui/button';
import {ErrorText, TextField} from '@/components/ui/controls';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Spacing} from '@/constants/theme';

export default function SignUpScreen() {
  const {signUp} = useSession();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filled =
    displayName.trim().length > 0 &&
    email.trim().length > 0 &&
    password.length > 0 &&
    passwordConfirm.length > 0;

  const submit = async () => {
    if (!filled || submitting) return;
    // TODO(needs confirmation: api-spec §5.1): password and email rules are not specified.
    // The app only checks the confirmation; the server's 400 `detail` is shown otherwise.
    if (password !== passwordConfirm) {
      setError('비밀번호 확인이 일치하지 않아요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await signUp({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
      });
    } catch (e) {
      if (e instanceof SignedUpButLoginFailed) {
        router.replace(Routes.loginAfterSignUp);
        return;
      }
      setError(
        errorMessage(e, {
          // TODO(needs confirmation: openapi POST /users 409): the `code` is not specified,
          // so a 409 is read as a duplicate email.
          byStatus: {409: '이미 가입된 이메일이에요.'},
        }),
      );
      setSubmitting(false);
    }
  };

  return (
    <AuthCard subtitle="ORCI 계정 만들기">
      <TextField
        label="이름"
        value={displayName}
        onChangeText={setDisplayName}
        autoComplete="name"
        textContentType="name"
        editable={!submitting}
      />
      <TextField
        label="이메일"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        editable={!submitting}
      />
      <TextField
        label="비밀번호"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!submitting}
      />
      <TextField
        label="비밀번호 확인"
        value={passwordConfirm}
        onChangeText={setPasswordConfirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!submitting}
      />
      <ErrorText message={error} />
      <Button
        label="가입하기"
        variant="primary"
        size="lg"
        onPress={submit}
        disabled={!filled}
        loading={submitting}
      />
      <View style={styles.footer}>
        <AppText variant="caption">이미 계정이 있나요?</AppText>
        <Link href={Routes.login} replace>
          <AppText variant="bodyBold" style={styles.link}>
            로그인으로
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
