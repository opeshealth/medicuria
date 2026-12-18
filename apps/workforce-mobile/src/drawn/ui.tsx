/**
 * Shared parts of the staff phone drawing (22-staff-phone-app.theme.css, the "flat" block), in the app's own tokens:
 * page head (.vhead), white card (.vcard), steps (.steps), worded buttons two per row (.vbgrid / .vb / .vb.go),
 * page controls (.uxbar), menu group rows (.group) and the "Not connected" notice. 1px borders, no shadows.
 */
import React from 'react';
import { Pressable, View, ViewStyle } from 'react-native';
import { AppText, Icon } from '../components';
import type { IconName } from '../components/Icon';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

/** Drawing radii: cards 9px, buttons and inputs 8px, page controls 10px, list cards 14px. */
export const R = { card: 9, button: 8, bar: 10, row: 14 };

export function PageHead({ icon, title, sub, count }: { icon: IconName; title: string; sub?: string; count?: number }) {
  const { palette } = useA11y();
  return (
    <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
      <Icon name={icon} size={30} color={palette.clinicalNavy} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22, lineHeight: 28 }} color={palette.nightNavy}>
          {title}{count != null ? <AppText color={palette.slate} weight="regular" style={{ fontSize: 22 }}>{` · ${count}`}</AppText> : null}
        </AppText>
        {sub ? <AppText variant="secondary" color={palette.slate}>{sub}</AppText> : null}
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[{ backgroundColor: palette.white, borderColor: highContrast ? palette.ink : palette.silverMist, borderWidth: 1, borderRadius: R.card, padding: space(4), gap: space(3) }, style]}>
      {children}
    </View>
  );
}

/** Steps of a job: done, now, to come (.steps). */
export function Steps({ steps, now = 0 }: { steps: string[]; now?: number }) {
  const { palette } = useA11y();
  if (!steps.length) return null;
  return (
    <View accessibilityRole="list" style={{ flexDirection: 'row', gap: 6 }}>
      {steps.map((s, i) => (
        <View key={i} style={{ flex: 1, borderTopWidth: 3, borderTopColor: i < now ? palette.cyan : i === now ? palette.clinicalNavy : palette.silverMist, paddingTop: 6 }}>
          <AppText variant="caption" weight={i === now ? 'bold' : 'regular'} color={i === now ? palette.nightNavy : palette.slate}>{s}</AppText>
        </View>
      ))}
    </View>
  );
}

export type VbProps = { label: string; icon?: IconName; onPress: () => void; go?: boolean; danger?: boolean; disabled?: boolean; hint?: string };

/** A worded button (.vb); `go` is the main blue one, `danger` red. 48px high. */
export function Vb({ label, icon, onPress, go, danger, disabled, hint }: VbProps) {
  const { palette, haptic, highContrast } = useA11y();
  const bg = danger ? palette.danger : go ? palette.techBlue : palette.white;
  const fg = danger || go ? palette.white : palette.clinicalNavy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => { haptic('tap'); onPress(); }}
      style={({ pressed }) => ({
        minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space(2), paddingVertical: space(2),
        borderRadius: R.button, borderWidth: 1, borderColor: highContrast ? palette.ink : danger ? palette.danger : go ? palette.techBlue : palette.silverMist,
        backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <AppText weight="semibold" center color={fg} style={{ fontSize: 14, lineHeight: 18, flexShrink: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** Neighbouring full-width buttons sit two per row; with an odd number the first spans the row (.vbgrid). */
export function ButtonGrid({ items }: { items: VbProps[] }) {
  if (!items.length) return null;
  const odd = items.length % 2 === 1;
  const rows: VbProps[][] = [];
  let i = 0;
  if (odd && items.length > 1) { rows.push([items[0]]); i = 1; }
  if (items.length === 1) rows.push([items[0]]);
  else for (; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: space(2) }}>
      {rows.map((r, n) => (
        <View key={n} style={{ flexDirection: 'row', gap: space(2) }}>
          {r.map((b, k) => <View key={k} style={{ flex: 1 }}><Vb {...b} /></View>)}
        </View>
      ))}
    </View>
  );
}

/** Page controls (.uxbar): Back and Home on every inner page; Pause and Close on forms. */
export function PageBar({ onBack, onHome, onPause, onClose }: { onBack: () => void; onHome: () => void; onPause?: () => void; onClose?: () => void }) {
  const { palette, language, haptic } = useA11y();
  const fr = language === 'fr';
  const b = (label: string, icon: IconName, on: () => void) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic('tap'); on(); }}
      style={({ pressed }) => ({ flex: 1, minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: palette.white, borderColor: palette.silverMist, borderWidth: 1, borderRadius: R.bar, opacity: pressed ? 0.85 : 1 })}>
      <Icon name={icon} size={16} color={palette.clinicalNavy} />
      <AppText weight="semibold" color={palette.clinicalNavy} style={{ fontSize: 13, lineHeight: 16 }}>{label}</AppText>
    </Pressable>
  );
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={fr ? 'Commandes de page' : 'Page controls'} style={{ flexDirection: 'row', gap: space(2) }}>
      {b(fr ? 'Retour' : 'Back', 'back', onBack)}
      {b(fr ? 'Accueil' : 'Home', 'home', onHome)}
      {onPause ? b('Pause', 'clock', onPause) : null}
      {onClose ? b(fr ? 'Fermer' : 'Close', 'close', onClose) : null}
    </View>
  );
}

/** One menu section (.group): a heading and rows with an icon, a label and a chevron. */
export function MenuGroup({ heading, rows }: { heading: string; rows: { key: string; label: string; icon: IconName; onPress: () => void }[] }) {
  const { palette, haptic } = useA11y();
  if (!rows.length) return null;
  return (
    <View style={{ gap: space(2) }}>
      <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>{heading}</AppText>
      <View style={{ backgroundColor: palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.card, overflow: 'hidden' }}>
        {rows.map((r, i) => (
          <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={r.label} onPress={() => { haptic('tap'); r.onPress(); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 52, paddingHorizontal: 14, paddingVertical: space(2), borderTopWidth: i ? 1 : 0, borderTopColor: palette.silverMist, backgroundColor: pressed ? palette.glacier : palette.white })}>
            <Icon name={r.icon} size={20} color={palette.clinicalNavy} />
            <AppText style={{ flex: 1, fontSize: 15 }} color={palette.nightNavy}>{r.label}</AppText>
            <Icon name="chevronRight" size={18} color={palette.slate} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** "Not connected: <reason>" — shown instead of any figure or list the server cannot give yet. Never sample data. */
export function NotConnected({ reason }: { reason: string }) {
  const { palette, language } = useA11y();
  return (
    <View accessibilityRole="text" style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start', backgroundColor: palette.warningBg, borderColor: palette.warning, borderWidth: 1, borderRadius: R.button, padding: space(3) }}>
      <Icon name="info" size={18} color={palette.warning} />
      <AppText variant="secondary" weight="semibold" color={palette.warning} style={{ flex: 1 }}>
        {(language === 'fr' ? 'Non connecté : ' : 'Not connected: ') + reason}
      </AppText>
    </View>
  );
}
