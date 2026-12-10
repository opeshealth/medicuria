import React from 'react';
import { StyleSheet, Text, TextProps, TextStyle } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, lineHeight, monoFont, type as typeScale } from '../theme';

export type TextVariant = keyof typeof typeScale;

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  weight?: keyof typeof fonts;
  color?: string;
  /** Use on navy backgrounds. */
  inverse?: boolean;
  center?: boolean;
  /** Monospace (door and ticket codes like A102). */
  mono?: boolean;
};

const defaultWeight: Record<TextVariant, keyof typeof fonts> = {
  display: 'bold',
  title: 'bold',
  headline: 'semibold',
  body: 'regular',
  button: 'semibold',
  secondary: 'regular',
  caption: 'semibold',
};

const monoWeight: Record<keyof typeof fonts, TextStyle['fontWeight']> = { regular: '400', medium: '500', semibold: '600', bold: '700' };

export function AppText({ variant = 'body', weight, color, inverse, center, mono, style, ...rest }: AppTextProps) {
  const { textScale, palette } = useA11y();
  const size = typeScale[variant] * textScale;
  const w = weight ?? (mono ? 'semibold' : defaultWeight[variant]);
  const isHeading = variant === 'display' || variant === 'title' || variant === 'headline';
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  // Keep the spec's line-height ratio when a caller overrides only fontSize.
  const lh =
    flat?.fontSize && !flat.lineHeight
      ? Math.round(flat.fontSize * (lineHeight[variant] / typeScale[variant]))
      : Math.round(lineHeight[variant] * textScale);
  const base: TextStyle = {
    fontFamily: mono ? monoFont : fonts[w],
    fontWeight: mono ? monoWeight[w] : undefined,
    fontSize: size,
    lineHeight: lh,
    letterSpacing: variant === 'display' || variant === 'title' ? -0.3 : undefined,
    color: color ?? (inverse ? palette.glacier : variant === 'secondary' || variant === 'caption' ? palette.slate : palette.nightNavy),
    textAlign: center ? 'center' : undefined,
  };
  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={2}
      accessibilityRole={isHeading ? 'header' : 'text'}
      style={StyleSheet.flatten([base, style])}
      {...rest}
    />
  );
}
