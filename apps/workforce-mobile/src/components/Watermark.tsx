/** The faint seal behind a page. */
import React, { createContext, useContext } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';

/** True inside a page that already shows the seal, so it is never drawn twice. */
export const SealShown = createContext(false);

/** Faint OPES seal behind a screen. Decorative: hidden from screen readers, ignores touches. Off in high contrast. */
export function Watermark({ opacity = 0.06, size = 280, offset = 0.1 }: { opacity?: number; size?: number; /** Push the seal below centre (designs place it at ~55% height). */ offset?: number }) {
  const { highContrast } = useA11y();
  const shown = useContext(SealShown);
  if (highContrast || shown) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { paddingTop: `${Math.round(offset * 100)}%` }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={require('../../assets/medicuria-seal.png')} style={{ width: size, height: size, maxWidth: '100%', opacity }} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
