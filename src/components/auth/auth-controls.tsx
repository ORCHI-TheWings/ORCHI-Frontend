import {useState, type ComponentRef, type Ref} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

import {Icon} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Spacing} from '@/constants/theme';

const FIELD_HEIGHT = 54;
const RADIUS = 12;

type AuthFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Red border (empty on submit, or rejected by the server). */
  invalid?: boolean;
  /** Password field with a show/hide button. */
  secure?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

/** Filled input of login/sign-up: gray fill, black border on focus, red when invalid. */
export function AuthField({
  label,
  invalid = false,
  secure = false,
  ref,
  onFocus,
  onBlur,
  ...input
}: AuthFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.field}>
      <AppText style={styles.label}>{label}</AppText>
      <View style={styles.inputRow}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityState={{disabled: input.editable === false}}
          aria-invalid={invalid}
          placeholderTextColor="#8A8A8E"
          secureTextEntry={secure && !revealed}
          onFocus={e => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            secure && styles.inputWithButton,
            focused && styles.inputFocused,
            invalid && styles.inputInvalid,
          ]}
          {...input}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? '비밀번호 숨기기' : '비밀번호 보기'}
            onPress={() => setRevealed(value => !value)}
            style={styles.eye}
            hitSlop={4}
          >
            <Icon
              name={revealed ? 'eyeOff' : 'eye'}
              size={20}
              color={Colors.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Red message under a field or the form. */
export function AuthError({message}: {message: string | null | undefined}) {
  if (!message) return null;
  return (
    <AppText
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.error}
    >
      {message}
    </AppText>
  );
}

/** Black full-width button of login/sign-up. */
export function AuthButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const inactive = loading || disabled;
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled: inactive, busy: loading}}
      disabled={inactive}
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        disabled && styles.buttonDisabled,
        pressed && !inactive && styles.buttonPressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? Colors.onPrimary : Colors.text} />
      ) : (
        <AppText
          style={[styles.buttonText, primary && styles.buttonTextPrimary]}
        >
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {gap: Spacing.sm},
  label: {fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#3A3A3C'},
  inputRow: {justifyContent: 'center'},
  input: {
    height: FIELD_HEIGHT,
    paddingHorizontal: Spacing.lg,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: Colors.fieldFill,
    fontSize: 16,
    color: Colors.text,
  },
  inputWithButton: {paddingRight: 52},
  inputFocused: {borderColor: Colors.text},
  inputInvalid: {borderColor: Colors.danger},
  eye: {
    position: 'absolute',
    right: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    marginTop: -8,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: Colors.danger,
  },
  button: {
    height: FIELD_HEIGHT,
    borderRadius: RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  buttonPrimary: {backgroundColor: Colors.text, borderColor: Colors.text},
  buttonSecondary: {
    backgroundColor: Colors.background,
    borderColor: Colors.surfaceStrong,
  },
  buttonDisabled: {opacity: 0.45},
  buttonPressed: {opacity: 0.8},
  buttonText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: Colors.text,
  },
  buttonTextPrimary: {color: Colors.onPrimary},
});
