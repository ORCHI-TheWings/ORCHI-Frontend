import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {AppText} from '@/components/ui/text';
import {Colors, Radius} from '@/constants/theme';

type Variant = 'primary' | 'secondary' | 'muted';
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
        <AppText
          variant={size === 'sm' ? 'label' : 'bodyBold'}
          style={[
            variant === 'primary' && styles.primaryText,
            size === 'sm' && styles.smallText,
          ]}
          numberOfLines={1}
        >
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  sm: {minHeight: 32, paddingHorizontal: 12},
  md: {minHeight: 40, paddingHorizontal: 16},
  lg: {minHeight: 48, paddingHorizontal: 20},
  primary: {backgroundColor: Colors.primary, borderColor: Colors.primary},
  secondary: {backgroundColor: Colors.background, borderColor: Colors.border},
  muted: {backgroundColor: Colors.surfaceStrong, borderColor: Colors.border},
  primaryText: {color: Colors.onPrimary},
  smallText: {fontWeight: '500', fontSize: 13},
  inactive: {opacity: 0.45},
  pressed: {opacity: 0.75},
});
