import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Medicuria v2.2 warm clinical light tokens for React Native surfaces. */
export const colors = {
  canvas: '#F7F5F0',
  surface: '#FFFFFF',
  subtle: '#F0EEE7',
  navy: '#073656',
  blue: '#0B4AA2',
  text: '#172B4D',
  muted: '#475569',
  border: '#DEDCD5',
  control: '#64748B',
  selected: '#E8F0FE',
  dangerBg: '#FDECEC',
  dangerFg: '#B42318',
  warningBg: '#FFF4D6',
  warningFg: '#854D0E',
  successBg: '#E6F4EA',
  successFg: '#137333'
} as const;

export function Card({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <View style={s.card}>
      {title ? <Text accessibilityRole="header" style={s.cardTitle}>{title}</Text> : null}
      {subtitle ? <Text style={s.cardSub}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

export function P({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <Text style={[s.p, muted && s.pMuted]}>{children}</Text>;
}

export function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{value}</Text>
    </View>
  );
}

export function Note({ children, alert, tone }: { children: React.ReactNode; alert?: boolean; tone?: 'info' | 'warning' | 'danger' | 'success' }) {
  const resolvedTone = tone ?? (alert ? 'warning' : 'info');
  const boxStyle =
    resolvedTone === 'danger'
      ? s.noteDanger
      : resolvedTone === 'warning'
        ? s.noteWarning
        : resolvedTone === 'success'
          ? s.noteSuccess
          : s.noteInfo;
  const textStyle =
    resolvedTone === 'danger'
      ? s.noteDangerText
      : resolvedTone === 'warning'
        ? s.noteWarningText
        : resolvedTone === 'success'
          ? s.noteSuccessText
          : s.noteInfoText;
  return (
    <View accessibilityRole={alert ? 'alert' : 'text'} style={[s.note, boxStyle]}>
      <Text style={[s.noteText, textStyle]}>{children}</Text>
    </View>
  );
}

export function Btn({
  label,
  onPress,
  secondary,
  disabled
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[s.btn, secondary && s.btnSecondary, disabled && s.btnDisabled]}
    >
      <Text style={[s.btnText, secondary && s.btnSecondaryText, disabled && s.btnDisabledText]}>{label}</Text>
    </Pressable>
  );
}

export function Chips<T extends string>({
  items,
  active,
  onSelect
}: {
  items: readonly { id: T; label: string }[];
  active: T;
  onSelect: (id: T) => void;
}) {
  return (
    <View style={s.chips} accessibilityRole="tablist">
      {items.map(item => {
        const isActive = item.id === active;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => onSelect(item.id)}
            style={[s.chip, isActive && s.chipActive]}
          >
            <Text style={[s.chipText, isActive && s.chipTextActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface BottomNavItem<T extends string> {
  id: T;
  label: string;
  badge?: number;
}

/** Fixed thumb-zone 4-tab bottom bar (min 48px touch targets, <= 64px bar height). */
export function BottomNav<T extends string>({
  items,
  active,
  onSelect,
  accessibilityLabel
}: {
  items: readonly BottomNavItem<T>[];
  active: T;
  onSelect: (id: T) => void;
  accessibilityLabel: string;
}) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={s.bottomNav}>
      {items.map(item => {
        const selected = item.id === active;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityLabel={item.badge ? `${item.label}, ${item.badge}` : item.label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(item.id)}
            style={[s.bottomTab, selected && s.bottomTabActive]}
          >
            <Text numberOfLines={1} style={[s.bottomTabLabel, selected && s.bottomTabLabelActive]}>
              {item.label}
              {item.badge && item.badge > 0 ? ` (${item.badge})` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    marginBottom: 14
  },
  cardTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.navy,
    marginBottom: 4
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    marginBottom: 10
  },
  p: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
    marginTop: 6
  },
  pMuted: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20
  },
  row: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12
  },
  rowLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.muted,
    flexShrink: 0
  },
  rowValue: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    fontWeight: '500',
    textAlign: 'right',
    flex: 1
  },
  note: {
    borderRadius: 8,
    padding: 12,
    marginTop: 10,
    borderWidth: 1
  },
  noteInfo: { backgroundColor: colors.subtle, borderColor: colors.border },
  noteWarning: { backgroundColor: colors.warningBg, borderColor: colors.warningFg },
  noteDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerFg },
  noteSuccess: { backgroundColor: colors.successBg, borderColor: colors.successFg },
  noteText: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  noteInfoText: { color: colors.text },
  noteWarningText: { color: colors.warningFg },
  noteDangerText: { color: colors.dangerFg },
  noteSuccessText: { color: colors.successFg },
  btn: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.navy,
    borderWidth: 1,
    borderColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10
  },
  btnSecondary: {
    backgroundColor: colors.surface,
    borderColor: colors.control
  },
  btnDisabled: {
    backgroundColor: colors.subtle,
    borderColor: colors.border
  },
  btnText: {
    color: colors.surface,
    fontSize: 15,
    fontWeight: '600'
  },
  btnSecondaryText: {
    color: colors.navy
  },
  btnDisabledText: {
    color: colors.muted
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: 6
  },
  chip: {
    minHeight: 44,
    minWidth: 48,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.control,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center'
  },
  chipActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text
  },
  chipTextActive: {
    color: colors.surface
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
    minHeight: 56,
    paddingBottom: 4
  },
  bottomTab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderTopWidth: 3,
    borderTopColor: 'transparent'
  },
  bottomTabActive: {
    borderTopColor: colors.blue,
    backgroundColor: colors.selected
  },
  bottomTabLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.muted,
    textAlign: 'center'
  },
  bottomTabLabelActive: {
    fontWeight: '700',
    color: colors.navy
  }
});
