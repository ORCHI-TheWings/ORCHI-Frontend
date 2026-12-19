import {Link, useLocalSearchParams} from 'expo-router';
import {useRef, useState, type ComponentRef} from 'react';
import {StyleSheet, type TextInput, View} from 'react-native';

import {ApiError, errorMessage} from '@/api/errors';
import {useSession} from '@/auth/session';
import {
  AuthButton,
  AuthError,
  AuthField,
} from '@/components/auth/auth-controls';
import {AuthLayout} from '@/components/auth/auth-layout';
import {AppText} from '@/components/ui/text';
import {USE_MOCKS} from '@/config';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';

const WRONG_CREDENTIALS = '이메일 또는 비밀번호가 맞지 않아요';

type Invalid = {email: boolean; password: boolean};
const NONE: Invalid = {email: false, password: false};

export default function LoginScreen() {
  const {state, signIn, signInDemo} = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<Invalid>(NONE);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const {signedUp} = useLocalSearchParams<{signedUp?: string}>();
  const notice =
    signedUp === '1'
      ? '가입은 완료됐어요. 로그인해 주세요.'
      : state.status === 'signedOut'
        ? state.notice
        : undefined;

  const submit = async () => {
    if (submitting) return;
    const empty = {email: email.trim() === '', password: password === ''};
    if (empty.email || empty.password) {
      setInvalid(empty);
      setError(
        empty.email && empty.password
          ? '이메일과 비밀번호를 입력해 주세요'
          : empty.email
            ? '이메일을 입력해 주세요'
            : '비밀번호를 입력해 주세요',
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    setInvalid(NONE);
    try {
      await signIn(email.trim(), password);
      // The root layout guard switches to the app on success.
    } catch (e) {
      const wrong =
        e instanceof ApiError &&
        (e.code === 'INVALID_CREDENTIALS' || e.status === 401);
      if (wrong) setInvalid({email: true, password: true});
      setError(wrong ? WRONG_CREDENTIALS : errorMessage(e));
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="로그인"
      action={
        <>
          <AuthButton label="로그인" onPress={submit} loading={submitting} />
          {USE_MOCKS ? (
            // Shown only with EXPO_PUBLIC_USE_MOCKS=true: browse the app without a server.
            <AuthButton
              label="시연 계정으로 둘러보기"
              variant="secondary"
              onPress={signInDemo}
              disabled={submitting}
            />
          ) : null}
          <View style={styles.footer}>
            <AppText style={styles.footerText}>계정이 없나요?</AppText>
            <Link href={Routes.signup} replace>
              <AppText style={styles.footerLink}>회원가입</AppText>
            </Link>
          </View>
        </>
      }
    >
      {notice && !error ? (
        <AppText style={styles.notice}>{notice}</AppText>
      ) : null}
      <AuthField
        label="이메일"
        value={email}
        onChangeText={value => {
          setEmail(value);
          if (invalid.email) setInvalid(prev => ({...prev, email: false}));
        }}
        invalid={invalid.email}
        placeholder="name@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!submitting}
      />
      <AuthField
        ref={passwordRef}
        label="비밀번호"
        value={password}
        onChangeText={value => {
          setPassword(value);
          if (invalid.password)
            setInvalid(prev => ({...prev, password: false}));
        }}
        invalid={invalid.password}
        placeholder="비밀번호"
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!submitting}
      />
      <AuthError message={error} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  notice: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  footerText: {fontSize: 14, color: Colors.textSecondary},
  footerLink: {fontSize: 14, fontWeight: '700', color: Colors.text},
});
