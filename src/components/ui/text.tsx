import {StyleSheet, Text, type TextProps} from 'react-native';

import {Colors} from '@/constants/theme';

type Variant = 'title' | 'heading' | 'body' | 'bodyBold' | 'caption' | 'label';

export type AppTextProps = TextProps & {
  variant?: Variant;
  muted?: boolean;
};

export function AppText({
  variant = 'body',
  muted = false,
  style,
  ...rest
}: AppTextProps) {
  return (
    <Text style={[styles[variant], muted && styles.muted, style]} {...rest} />
  );
}

const styles = StyleSheet.create({
  title: {fontSize: 20, lineHeight: 28, fontWeight: '700', color: Colors.text},
  heading: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  body: {fontSize: 15, lineHeight: 22, color: Colors.text},
  bodyBold: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: Colors.text,
  },
  caption: {fontSize: 13, lineHeight: 18, color: Colors.textMuted},
  label: {fontSize: 12, lineHeight: 16, color: Colors.text},
  muted: {color: Colors.textMuted},
});
