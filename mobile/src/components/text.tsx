import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, type } from '@/theme/tokens';

type Kind = 'title' | 'headline' | 'body' | 'caption' | 'eyebrow' | 'data';

export function AppText({
  kind = 'body',
  style,
  ...props
}: TextProps & { kind?: Kind }) {
  return <Text {...props} style={[styles.base, styles[kind], style]} />;
}

export function Muted({ children }: PropsWithChildren) {
  return (
    <AppText kind="caption" style={styles.muted}>
      {children}
    </AppText>
  );
}

const styles = StyleSheet.create({
  base: {
    color: colors.ink,
    fontFamily: type.body,
  },
  title: {
    fontFamily: type.heading,
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  headline: {
    fontFamily: type.heading,
    fontSize: 16,
    fontWeight: '700',
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
  },
  eyebrow: {
    color: colors.blueDark,
    fontFamily: type.data,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  data: {
    fontFamily: type.data,
    fontSize: 12,
  },
  muted: {
    color: colors.muted,
  },
});
