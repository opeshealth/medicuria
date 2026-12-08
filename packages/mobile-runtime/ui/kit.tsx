import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors as theme, typography } from '../../ux-core/src/tokens.ts';

/* One design system on every screen (audit MOB-01..MOB-04): the native kit takes its colours from the same approved
 * light tokens as the web application, uses 48 px touch targets (bedside rule), body text of at least 14 px and an
 * 8 px radius. Flat: no shadow, no gradient. */
export const colors = Object.freeze({
 canvas: theme.canvas, surface: theme.surface, subtle: theme.surfaceSubtle, navy: theme.navy, blue: theme.focus,
 text: theme.textPrimary, muted: theme.textSecondary, border: theme.borderDecorative, control: theme.borderControl,
 selected: theme.selectedBackground,
 dangerBg: theme.dangerBackground, dangerFg: theme.dangerForeground,
 warningBg: theme.warningBackground, warningFg: theme.warningForeground,
 warn: theme.warningForeground, warnBg: theme.warningBackground,
 successBg: theme.successBackground, successFg: theme.successForeground,
 infoBg: theme.infoBackground, infoFg: theme.infoForeground
});
/* 48 px = typography.bedsideTouchPx (the bedside rule); written as a number where the shared contract test reads it. */
const TOUCH = typography.bedsideTouchPx, BODY = typography.bodyPx, LABEL = typography.labelPx, RADIUS = 8;

export function Card({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
 return <View style={s.card}>
  {title ? <Text accessibilityRole="header" style={s.cardTitle}>{title}</Text> : null}
  {subtitle ? <Text style={s.cardSub}>{subtitle}</Text> : null}
  {children}
 </View>;
}
export function P({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
 return <Text style={[s.p, muted && s.pMuted]}>{children}</Text>;
}
export function Row({ label, value }: { label: string; value: React.ReactNode }) {
 return <View accessible style={s.row}><Text style={s.rowLabel}>{label}</Text><Text style={s.rowValue}>{value}</Text></View>;
}
type Tone = 'info' | 'warning' | 'danger' | 'success';
export function Note({ children, alert, tone }: { children: React.ReactNode; alert?: boolean; tone?: Tone }) {
 const t: Tone = tone ?? (alert ? 'warning' : 'info');
 const box = t === 'danger' ? s.noteDanger : t === 'warning' ? s.noteWarning : t === 'success' ? s.noteSuccess : s.noteInfo;
 const text = t === 'danger' ? s.noteDangerText : t === 'warning' ? s.noteWarningText : t === 'success' ? s.noteSuccessText : s.noteInfoText;
 return <View accessibilityRole={alert ? 'alert' : undefined} accessibilityLiveRegion={alert ? 'polite' : undefined} style={[s.note, box]}>
  <Text style={[s.noteText, text]}>{children}</Text>
 </View>;
}
export function Btn({ label, onPress, secondary, disabled }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
 return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
  style={({ pressed }) => [s.btn, secondary && s.btnSecondary, pressed && !secondary && s.btnPressed, disabled && s.btnDisabled]}>
  <Text style={[s.btnText, secondary && s.btnSecondaryText, disabled && s.btnDisabledText]}>{label}</Text>
 </Pressable>;
}
export function Field({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
 return <View style={s.field}><Text style={s.label}>{label}</Text>
  <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} autoCapitalize="none" autoCorrect={false} multiline={multiline} style={[s.input, multiline && s.multiline]} />
 </View>;
}
export function Chips<T extends string>({ items, active, onSelect }: { items: readonly { id: T; label: string }[]; active: T; onSelect: (id: T) => void }) {
 return <View accessibilityRole="tablist" style={s.chips}>
  {items.map(i => {
   const on = i.id === active;
   return <Pressable key={i.id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onSelect(i.id)} style={[s.chip, on && s.chipActive]}>
    <Text style={[s.chipText, on && s.chipTextActive]}>{i.label}</Text>
   </Pressable>;
  })}
 </View>;
}

export interface BottomNavItem<T extends string> { id: T; label: string; badge?: number }
/** Thumb-zone bottom bar: 48 px targets; a long (French) label wraps to two lines instead of being cut. */
export function BottomNav<T extends string>({ items, active, onSelect, accessibilityLabel }: {
 items: readonly BottomNavItem<T>[]; active: T; onSelect: (id: T) => void; accessibilityLabel: string;
}) {
 return <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={s.bottomNav}>
  {items.map(item => {
   const selected = item.id === active;
   const badge = item.badge && item.badge > 0 ? ' (' + item.badge + ')' : '';
   return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label + (badge ? ', ' + item.badge : '')}
    accessibilityState={{ selected }} onPress={() => onSelect(item.id)} style={[s.bottomTab, selected && s.bottomTabActive]}>
    <Text numberOfLines={2} style={[s.bottomTabLabel, selected && s.bottomTabLabelActive]}>{item.label}{badge}</Text>
   </Pressable>;
  })}
 </View>;
}

const s = StyleSheet.create({
 card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: RADIUS, padding: 16, marginBottom: 16 },
 cardTitle: { fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.navy, marginBottom: 4 },
 cardSub: { fontSize: LABEL, lineHeight: 20, color: colors.muted, marginBottom: 8 },
 p: { fontSize: BODY, lineHeight: 24, color: colors.text, marginTop: 8 },
 pMuted: { color: colors.muted },
 row: { paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
 rowLabel: { fontSize: LABEL, lineHeight: 20, fontWeight: '600', color: colors.muted, flexShrink: 1 },
 rowValue: { fontSize: BODY, lineHeight: 24, color: colors.text, fontWeight: '500', textAlign: 'right', flexGrow: 1, flexShrink: 1 },
 note: { borderRadius: RADIUS, padding: 12, marginTop: 12, borderWidth: 1 },
 noteInfo: { backgroundColor: colors.subtle, borderColor: colors.border },
 noteWarning: { backgroundColor: colors.warningBg, borderColor: colors.warningFg },
 noteDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerFg },
 noteSuccess: { backgroundColor: colors.successBg, borderColor: colors.successFg },
 noteText: { fontSize: BODY, lineHeight: 24, fontWeight: '500' },
 noteInfoText: { color: colors.text }, noteWarningText: { color: colors.warningFg }, noteDangerText: { color: colors.dangerFg }, noteSuccessText: { color: colors.successFg },
 btn: { minHeight: 48, minWidth: 48, borderRadius: RADIUS, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: theme.primary, borderWidth: 1, borderColor: theme.primary, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
 btnSecondary: { backgroundColor: colors.surface, borderColor: colors.navy },
 btnPressed: { backgroundColor: theme.primaryPressed },
 btnDisabled: { backgroundColor: theme.neutralBackground, borderColor: theme.borderControl },
 btnText: { color: colors.surface, fontSize: BODY, lineHeight: 24, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
 btnSecondaryText: { color: colors.navy },
 btnDisabledText: { color: theme.neutralForeground },
 field: { marginTop: 12, minWidth: 0 },
 label: { fontSize: LABEL, lineHeight: 20, color: colors.muted, fontWeight: '600' },
 input: { minHeight: TOUCH, borderWidth: 1, borderColor: colors.control, borderRadius: RADIUS, paddingHorizontal: 12, fontSize: BODY, color: colors.text, backgroundColor: colors.surface, marginTop: 8 },
 multiline: { minHeight: 120, textAlignVertical: 'top', paddingVertical: 8 },
 chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
 chip: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, paddingVertical: 8, borderRadius: RADIUS, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
 chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
 chipText: { fontSize: BODY, lineHeight: 24, fontWeight: '600', color: colors.text, textAlign: 'center', flexShrink: 1 },
 chipTextActive: { color: colors.surface },
 bottomNav: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border, minHeight: 56, paddingBottom: 4 },
 bottomTab: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 6, borderTopWidth: 3, borderTopColor: 'transparent' },
 bottomTabActive: { borderTopColor: colors.blue, backgroundColor: colors.selected },
 bottomTabLabel: { fontSize: LABEL, lineHeight: 18, fontWeight: '500', color: colors.muted, textAlign: 'center' },
 bottomTabLabelActive: { fontWeight: '700', color: colors.navy }
});
