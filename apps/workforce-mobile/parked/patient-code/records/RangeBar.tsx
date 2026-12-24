import React from 'react';
import { View } from 'react-native';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { AppText, Badge } from '../../../src/components';
import { space } from '../../../src/theme';
import { useT } from '../words/records';
import type { LabParameter } from './api';

/** One result value: label, value + unit, the word Normal/LOW/HIGH and a normal-range bar. */
export function ResultRow({ p }: { p: LabParameter }) {
  const { palette, highContrast } = useA11y();
  const t = useT();
  const word = { normal: t.normal, low: t.low, high: t.high, abnormal: t.abnormal }[p.interpretation];
  const tone = p.interpretation === 'normal' ? 'success' : 'warning';
  const value = `${p.display}${p.unit ? ' ' + p.unit : ''}`;
  const spoken = `${p.label}: ${value}. ${word}.${p.range_text ? ` ${t.range} ${p.range_text}${p.unit ? ' ' + p.unit : ''}.` : ''}`;

  // Bar: normal band in the middle third; the marker sits proportionally inside, or beyond it.
  let marker: number | null = null;
  if (p.type === 'numeric' && typeof p.value === 'number' && (p.low !== null || p.high !== null)) {
    const lo = p.low ?? (p.high as number) * 0.5;
    const hi = p.high ?? lo * 2;
    const span = hi - lo || 1;
    marker = Math.max(0, Math.min(1, (p.value - (lo - span)) / (span * 3)));
  }

  return (
    <View accessible accessibilityLabel={spoken} style={{ gap: space(2), paddingVertical: space(2) }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
        <View style={{ flexShrink: 1 }}>
          <AppText variant="secondary">{p.label}</AppText>
          <AppText variant="headline">{value}</AppText>
        </View>
        <Badge tone={tone} label={word} />
      </View>
      {marker !== null ? (
        <View importantForAccessibility="no-hide-descendants" style={{ height: 12, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', borderWidth: highContrast ? 1 : 0, borderColor: '#000' }}>
            <View style={{ flex: 1, backgroundColor: palette.silverMist }} />
            <View style={{ flex: 1, backgroundColor: highContrast ? '#FFF' : palette.successBg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: palette.success }} />
            <View style={{ flex: 1, backgroundColor: palette.silverMist }} />
          </View>
          <View style={{ position: 'absolute', left: `${marker * 100}%`, marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: palette.nightNavy, borderWidth: 2, borderColor: palette.white }} />
        </View>
      ) : null}
      {p.range_text ? (
        <AppText variant="caption">
          {t.range}: {p.range_text}
          {p.unit && p.type === 'numeric' ? ` ${p.unit}` : ''}
        </AppText>
      ) : null}
    </View>
  );
}
