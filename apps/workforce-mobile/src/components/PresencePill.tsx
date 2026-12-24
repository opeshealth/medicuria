/** Says where the doctor is: a shape, a word and a colour together. */
import React from 'react';
import { View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { tintBorder } from '../theme';
import { AppText } from './AppText';

export type PresenceState = 'in_consultation' | 'on_seat' | 'stepped_out' | 'away' | 'offline';

/** Doctor presence. Shape + text + colour (never colour alone). */
const LABELS: Record<PresenceState, [string, string]> = {
  in_consultation: ['In consultation', 'En consultation'],
  on_seat: ['At desk', 'Au poste'],
  stepped_out: ['Stepped out', 'Sorti un instant'],
  away: ['Away', 'Absent'],
  offline: ['Offline', 'Hors ligne'],
};

/** `state` + `label` per contract; `presence` accepted as an alias, label defaults to EN/FR text. */
export function PresencePill(props: { state?: PresenceState; presence?: PresenceState; label?: string }) {
  const { palette, highContrast, language } = useA11y();
  const state: PresenceState = props.state ?? props.presence ?? 'offline';
  const label = props.label ?? (LABELS[state] ?? LABELS.offline)[language === 'fr' ? 1 : 0];
  const map: Record<PresenceState, { bg: string; fg: string; dot: 'filled' | 'ring' | 'dash' }> = {
    in_consultation: { bg: palette.primaryBg, fg: palette.techBlue, dot: 'filled' },
    on_seat: { bg: palette.successBg, fg: palette.success, dot: 'filled' },
    stepped_out: { bg: palette.warningBg, fg: palette.warning, dot: 'ring' },
    away: { bg: palette.dangerBg, fg: palette.danger, dot: 'ring' },
    offline: { bg: palette.glacier, fg: palette.slate, dot: 'dash' },
  };
  const s = map[state] ?? map.offline;
  const bd = { in_consultation: tintBorder.primary, on_seat: tintBorder.success, stepped_out: tintBorder.warning, away: tintBorder.danger, offline: palette.silverMist }[state] ?? palette.silverMist;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        backgroundColor: s.bg,
        borderRadius: 999,
        borderWidth: highContrast ? 2 : 1,
        borderColor: highContrast ? '#000000' : bd,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <View
        style={
          s.dot === 'dash'
            ? { width: 8, height: 3, backgroundColor: s.fg }
            : { width: 8, height: 8, borderRadius: 4, borderWidth: 2, borderColor: s.fg, backgroundColor: s.dot === 'filled' ? s.fg : 'transparent' }
        }
      />
      <AppText variant="secondary" weight="bold" color={s.fg}>
        {label}
      </AppText>
    </View>
  );
}
