import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {Icon, type IconName} from '@/components/ui/icon';
import {AppText} from '@/components/ui/text';
import {Colors, Radius} from '@/constants/theme';

/** `danger` is for deleting: outlined, red text. */
type Variant = 'primary' | 'secondary' | 'muted' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  /** Drawn before the label, e.g. plus for "악보 올리기". */
  icon?: IconName;
};

export function Button({
  label,
  onPress,
  variant = 'secondary',
  size = 'md',
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
  icon,
}: ButtonProps) {
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{disabled: inactive, busy: loading}}
      disabled={inactive}
      onPress={onPress}
      style={({pressed}) => [
        styles.base,
        styles[size],
        styles[variant],
        inactive && styles.inactive,
        pressed && !inactive && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'primary' ? Colors.onPrimary : Colors.text}
        />
      ) : (
        <>
          {icon ? (
            <Icon
              name={icon}
              size={size === 'sm' ? 16 : 18}
              color={variant === 'primary' ? Colors.onPrimary : Colors.text}
            />
          ) : null}
          <AppText
            style={[
              styles.text,
              variant === 'primary' && styles.primaryText,
              variant === 'danger' && styles.dangerText,
              size === 'sm' && styles.smallText,
            ]}
            numberOfLines={1}
          >
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.lg,
    borderWidth: 1.5,
  },
  // Small keeps its tighter padding and text, but not a smaller touch target (#39).
  sm: {minHeight: 44, paddingHorizontal: 12},
  md: {minHeight: 44, paddingHorizontal: 16},
  lg: {minHeight: 54, paddingHorizontal: 20},
  primary: {backgroundColor: Colors.text, borderColor: Colors.text},
  secondary: {backgroundColor: Colors.background, borderColor: Colors.line},
  muted: {backgroundColor: Colors.fieldFill, borderColor: Colors.fieldFill},
  danger: {backgroundColor: Colors.background, borderColor: Colors.line},
  text: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: Colors.text},
  primaryText: {color: Colors.onPrimary},
  dangerText: {color: Colors.danger},
  smallText: {fontSize: 13},
  inactive: {opacity: 0.45},
  pressed: {opacity: 0.75},
});
