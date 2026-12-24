import {router} from 'expo-router';
import {useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';

import {ApiError, errorMessage} from '@/api/errors';
import {SignedUpButLoginFailed, useSession} from '@/auth/session';
import {
  AuthButton,
  AuthError,
  AuthField,
} from '@/components/auth/auth-controls';
import {AuthLayout} from '@/components/auth/auth-layout';
import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Routes} from '@/constants/routes';
import {Colors, Spacing} from '@/constants/theme';

type Step = 1 | 2 | 3;

const PASSWORD_MAX_BYTES = 72;

const TITLES: Record<Step, string> = {
  1: '이메일을 입력해 주세요',
  2: '비밀번호를 정해 주세요',
  3: '이름을 알려 주세요',
};

/**
 * Sign-up in three steps (email → password → name), one question per screen.
 * TODO(needs confirmation: api-spec §5.1): password and email rules are not specified. The
 * app checks only empty fields and the confirmation; the server's 400 `detail` is shown.
 */
export default function SignUpScreen() {
  const {signUp} = useSession();
  const [step, setStep] = useState<Step>(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fail = (fields: string[], message: string) => {
    setInvalid(new Set(fields));
    setError(message);
  };
  const clear = (field: string) => {
    if (invalid.has(field)) {
      const next = new Set(invalid);
      next.delete(field);
      setInvalid(next);
    }
  };
  const goTo = (next: Step) => {
    setInvalid(new Set());
    setError(null);
    setStep(next);
  };

  const back = () => {
    if (step === 1) router.replace(Routes.login);
    else goTo((step - 1) as Step);
  };

  const confirmMatches =
    password !== '' && passwordConfirm !== '' && password === passwordConfirm;

  const submit = async () => {
    if (submitting) return;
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
      setSubmitting(false);
      // TODO(needs confirmation: openapi POST /users 409): the `code` is not specified, so a
      // 409 is read as a duplicate email.
      if (e instanceof ApiError && e.status === 409) {
        setStep(1);
        fail(['email'], '이미 가입된 이메일이에요');
        return;
      }
      setError(errorMessage(e));
    }
  };

  const next = () => {
    if (step === 1) {
      if (email.trim() === '') return fail(['email'], '이메일을 입력해 주세요');
      return goTo(2);
    }
    if (step === 2) {
      const empty = [
        password === '' ? 'password' : null,
        passwordConfirm === '' ? 'passwordConfirm' : null,
      ].filter((f): f is string => f !== null);
      if (empty.length > 0) return fail(empty, '비밀번호를 입력해 주세요');
      // The server hashes passwords with bcrypt, which reads only the first 72 bytes.
      if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
        return fail(
          ['password'],
          '비밀번호가 너무 길어요. 영문 기준 72자, 한글은 24자까지 쓸 수 있어요.',
        );
      }
      if (!confirmMatches) {
        return fail(['passwordConfirm'], '비밀번호가 일치하지 않아요');
      }
      return goTo(3);
    }
    if (displayName.trim() === '') {
      return fail(['displayName'], '이름을 입력해 주세요');
    }
    void submit();
  };

  return (
    <AuthLayout
      title={TITLES[step]}
      pinActionOnPhone
      top={
        <View style={styles.top}>
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={step === 1 ? '로그인으로' : '이전 단계'}
              onPress={back}
              disabled={submitting}
              style={styles.back}
            >
              <Icon name="back" size={22} />
            </Pressable>
            <AppText style={styles.stepText}>{step} / 3</AppText>
            <View style={styles.back} />
          </View>
          <View
            style={styles.progress}
            accessibilityRole="progressbar"
            accessibilityValue={{min: 1, max: 3, now: step}}
          >
            {[1, 2, 3].map(i => (
              <View
                key={i}
                style={[styles.segment, i <= step && styles.segmentDone]}
              />
            ))}
          </View>
        </View>
      }
      action={
        <AuthButton
          label={step === 3 ? '가입하기' : '다음'}
          onPress={next}
          loading={submitting}
        />
      }
    >
      {step === 1 ? (
        <AuthField
          key="email"
          label="이메일"
          value={email}
          onChangeText={value => {
            setEmail(value);
            clear('email');
          }}
          invalid={invalid.has('email')}
          placeholder="name@example.com"
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={next}
        />
      ) : null}

      {step === 2 ? (
        <>
          <AuthField
            key="password"
            label="비밀번호"
            value={password}
            onChangeText={value => {
              setPassword(value);
              clear('password');
            }}
            invalid={invalid.has('password')}
            secure
            autoFocus
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
          />
          <AuthField
            key="passwordConfirm"
            label="비밀번호 확인"
            value={passwordConfirm}
            onChangeText={value => {
              setPasswordConfirm(value);
              clear('passwordConfirm');
            }}
            invalid={invalid.has('passwordConfirm')}
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={next}
          />
          {confirmMatches && !error ? (
            <View style={styles.match}>
              <Icon name="check" size={14} strokeWidth={2.4} />
              <AppText style={styles.matchText}>비밀번호가 일치해요</AppText>
            </View>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <AuthField
            key="displayName"
            label="이름"
            value={displayName}
            onChangeText={value => {
              setDisplayName(value);
              clear('displayName');
            }}
            invalid={invalid.has('displayName')}
            autoFocus
            autoComplete="name"
            textContentType="name"
            returnKeyType="go"
            onSubmitEditing={next}
            editable={!submitting}
          />
          <View style={styles.summary}>
            <AppText style={styles.summaryLabel}>가입할 이메일</AppText>
            <AppText style={styles.summaryValue}>{email.trim()}</AppText>
          </View>
        </>
      ) : null}

      <AuthError message={error} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  top: {gap: Spacing.lg},
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: -Spacing.md,
  },
  back: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  stepText: {fontSize: 14, fontWeight: '500', color: Colors.textSecondary},
  progress: {flexDirection: 'row', gap: 6},
  segment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.surfaceStrong,
  },
  segmentDone: {backgroundColor: Colors.text},
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -6,
  },
  matchText: {fontSize: 14, fontWeight: '500', color: Colors.text},
  summary: {
    gap: 4,
    padding: Spacing.lg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.surfaceStrong,
  },
  summaryLabel: {fontSize: 13, color: Colors.textSecondary},
  summaryValue: {fontSize: 15, fontWeight: '500', color: Colors.text},
});
