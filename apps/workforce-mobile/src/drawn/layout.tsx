/**
 * Phone, Android tablet and iPad. The drawing's width step is 760 (22-staff-phone-app.theme.css): below it the phone page as drawn,
 * from it on the list stays at the left with the opened record beside it, and groups sit in columns.
 */
import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { space } from '../theme';

export const WIDE = 760;
export function useLayout() {
  const { width } = useWindowDimensions();
  return { wide: width >= WIDE, columns: width >= 1080 ? 3 : width >= WIDE ? 2 : 1 };
}

/** Puts children in side-by-side columns on a wide screen, filled from the top, in reading order. */
export function Columns({ children }: { children: React.ReactNode }) {
  const { columns } = useLayout();
  const items = React.Children.toArray(children);
  if (columns === 1) return <>{items}</>;
  const size = Math.ceil(items.length / columns);
  return (
    <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>
      {Array.from({ length: columns }, (_, c) => <View key={c} style={{ flex: 1, minWidth: 0, gap: space(4) }}>{items.slice(c * size, (c + 1) * size)}</View>)}
    </View>
  );
}
