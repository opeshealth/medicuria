import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors as theme } from '../../ux-core/src/tokens.ts';

/** Native UI consumes the same approved light semantic tokens as the web application. */
export const colors = Object.freeze({ navy: theme.navy, canvas: theme.canvas, surface: theme.surface, text: theme.textPrimary, muted: theme.textSecondary, border: theme.borderDecorative, control: theme.borderControl, blue: theme.focus, subtle: theme.surfaceSubtle, warn: theme.warningForeground, warnBg: theme.warningBackground });

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
 return <View style={s.card}>{title ? <Text accessibilityRole="header" style={s.title}>{title}</Text> : null}{children}</View>;
}
export function P({ children, muted }: { children: React.ReactNode; muted?: boolean }) { return <Text style={[s.text, muted && s.muted]}>{children}</Text>; }
export function Row({ label, value }: { label: string; value: React.ReactNode }) {
 return <View accessible style={s.row}><Text style={s.label}>{label}</Text><Text style={s.value}>{value}</Text></View>;
}
export function Note({ children, alert }: { children: React.ReactNode; alert?: boolean }) {
 return <Text accessibilityRole={alert ? 'alert' : undefined} accessibilityLiveRegion={alert ? 'polite' : undefined} style={[s.note, alert && s.alert]}>{children}</Text>;
}
export function Btn({ label, onPress, disabled, secondary }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
 return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.btn, secondary && s.btnSecondary, pressed && !secondary && s.btnPressed, disabled && s.btnDisabled]}><Text style={[s.btnText, secondary && s.btnTextSecondary, disabled && s.btnTextDisabled]}>{label}</Text></Pressable>;
}
export function Field({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }) {
 return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={onChange} autoCapitalize="none" autoCorrect={false} multiline={multiline} style={[s.input, multiline && s.multiline]} /></View>;
}
export function Chips<T extends string>({ items, active, onSelect }: { items: readonly { id: T; label: string }[]; active: T; onSelect: (id: T) => void }) {
 return <View accessibilityRole="tablist" style={s.chips}>{items.map(i => <Pressable key={i.id} accessibilityRole="tab" accessibilityState={{ selected: i.id === active }} onPress={() => onSelect(i.id)} style={[s.chip, i.id === active && s.chipActive]}><Text style={[s.chipText, i.id === active && s.chipTextActive]}>{i.label}</Text></Pressable>)}</View>;
}

const s = StyleSheet.create({
 card: { backgroundColor: colors.surface, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginTop: 16 },
 title: { fontSize: 20, lineHeight: 28, fontWeight: '600', color: colors.text },
 text: { fontSize: 16, lineHeight: 24, color: colors.text, marginTop: 8 }, muted: { color: colors.muted },
 row: { paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border },
 label: { fontSize: 14, lineHeight: 20, color: colors.muted, fontWeight: '600' }, value: { fontSize: 16, lineHeight: 24, color: colors.text },
 note: { backgroundColor: colors.subtle, color: colors.text, padding: 12, borderRadius: 8, marginTop: 12, fontSize: 16, lineHeight: 24 },
 alert: { backgroundColor: colors.warnBg, color: colors.warn, fontWeight: '600' },
 btn: { minHeight: 48, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center', borderRadius: 8, backgroundColor: theme.primary, marginTop: 12 },
 btnSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.navy }, btnPressed: { backgroundColor: theme.primaryPressed },
 btnDisabled: { backgroundColor: theme.neutralBackground, borderColor: theme.borderControl }, btnTextDisabled: { color: theme.neutralForeground },
 btnText: { color: colors.surface, fontSize: 16, lineHeight: 24, fontWeight: '600', textAlign: 'center', flexShrink: 1 }, btnTextSecondary: { color: colors.navy },
 field: { marginTop: 12, minWidth: 0 }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.control, borderRadius: 8, paddingHorizontal: 12, fontSize: 16, color: colors.text, backgroundColor: colors.surface, marginTop: 8 }, multiline: { minHeight: 120, textAlignVertical: 'top', paddingVertical: 8 },
 chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
 chip: { minHeight: 48, minWidth: 48, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.surface },
 chipActive: { backgroundColor: colors.navy, borderColor: colors.navy, borderBottomWidth: 3, borderBottomColor: colors.blue }, chipText: { color: colors.text, fontSize: 16, lineHeight: 24, fontWeight: '600', flexShrink: 1, textAlign: 'center' }, chipTextActive: { color: colors.surface }
});
