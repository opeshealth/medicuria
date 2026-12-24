/** Icons of the nurse's pages. */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

/** Stroke icon paths copied from the nurse designs (24x24, round caps). */
export const ICON = {
  pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
  plus: 'M12 5v14M5 12h14',
  services: 'M18 2l4 4M17 7l3-3M19 9l-8.7 8.7a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6',
  bed: 'M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9',
  thermo: 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5c0 2.3 1.5 4 3 5.5l7 7z',
  drop: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z',
  wind: 'M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2',
  weight: 'M6 3h12l3 18H3zM12 7v4',
  ruler: 'M12 2v20M8 6h4M8 10h4M8 14h4M8 18h4',
  scan: 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10',
  check: 'M5 12l5 5L20 7',
} as const;

export function Icon({ d, size = 24, color, strokeWidth = 1.8 }: { d: string; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={d} />
    </Svg>
  );
}
