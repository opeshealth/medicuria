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
import { useLayout } from './layout';
import { IOS, R, TEXT } from './look';
import { shortest } from './words';

export { R };

export function PageHead({ icon, title, sub, count, eyebrow }: { icon: IconName; title: string; sub?: string; count?: number; eyebrow?: string }) {
  const { palette } = useA11y();
  // The drawing gives a page with a small line over its name (.eyebrow) a smaller, bold name.
  if (eyebrow) return (
    <View>
      <AppText weight="semibold" style={{ fontSize: 13, lineHeight: 18 }} color={palette.slate}>{eyebrow}</AppText>
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20, lineHeight: 26 }} color={palette.nightNavy}>{title}</AppText>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
      {IOS ? null : <Icon name={icon} size={24} color={palette.clinicalNavy} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText accessibilityRole="header" weight={TEXT.titleWeight} style={TEXT.title} color={palette.nightNavy}>
          {title}{count != null ? <AppText color={palette.slate} weight="regular" style={TEXT.title}>{` · ${count}`}</AppText> : null}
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
        <View key={i} style={{ flex: 1, borderTopWidth: 3, borderTopColor: i < now ? palette.success : i === now ? palette.clinicalNavy : palette.silverMist, paddingTop: 6 }}>
          <AppText variant="caption" weight={i === now ? 'bold' : 'regular'} color={i === now ? palette.nightNavy : i < now ? palette.success : palette.slate}>{`${i + 1}. ${s.replace(/^\d+\.\s*/, '')}`}</AppText>
        </View>
      ))}
    </View>
  );
}

export type VbProps = { /** Opens a paper to print. */ print?: boolean; /** A page action (.cta): full width, under each other. */ cta?: boolean; /** Alone on its line: 15px, two on a line: 14px. */ alone?: boolean; outlined?: boolean; label: string; icon?: IconName; onPress: () => void; go?: boolean; danger?: boolean; disabled?: boolean; hint?: string; /** The full label, read by a screen reader, when the button shows a short one. */ say?: string };

/** A small heading over a list or a group (h2). */
export function SectionTitle({ children }: { children: string }) {
  const { palette } = useA11y();
  return <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 11, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase', marginTop: 6 }}>{children}</AppText>;
}

/** The line at the foot of every page (.credit). */
export function Credit() {
  const { palette, language } = useA11y();
  return <AppText center weight="regular" color={palette.slate} style={{ fontSize: 11, lineHeight: 16, paddingTop: 14, marginTop: 'auto' }}>{language === 'fr' ? 'Une solution ' : 'Powered by '}<AppText weight="bold" color={palette.clinicalNavy} style={{ fontSize: 11, lineHeight: 16 }}>OPES Health Systems</AppText></AppText>;
}

/** A worded button (.vb); `go` is the main dark-blue one, `danger` red. 48px high. */
export function Vb({ label, icon, onPress, go, danger, outlined, disabled, hint, alone, say }: VbProps) {
  const { palette, haptic, highContrast } = useA11y();
  const bg = danger ? palette.danger : go ? palette.techBlue : palette.white;
  const fg = danger || go ? palette.white : palette.clinicalNavy;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={say ?? label} accessibilityHint={hint} accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => { haptic('tap'); onPress(); }}
      style={({ pressed }) => ({
        minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: alone ? 14 : space(2), paddingVertical: space(2),
        borderRadius: R.button, borderWidth: 1, borderColor: highContrast ? palette.ink : danger ? palette.danger : go || outlined ? palette.techBlue : palette.silverMist,
        backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      {icon ? <View style={{ flexShrink: 0 }}><Icon name={icon} size={22} color={fg} /></View> : null}
      <AppText weight="semibold" center color={fg} style={{ fontSize: alone ? 15 : 14, lineHeight: alone ? 20 : 18, flexShrink: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** Page actions stand under each other (.cta); other buttons sit two per row, and with an odd number the first spans the row (.vbgrid). */
export function ButtonGrid({ items: given, wide }: { items: VbProps[]; /** Full page width: three or four in a row on tablets and iPad. */ wide?: boolean }) {
  const layout = useLayout(), lang = useA11y().language === 'fr' ? 'fr' : 'en';
  if (!given.length) return null;
  const words = shortest(given, lang), items = given.map((b, k) => ({ ...b, label: words[k], say: b.say ?? b.label }));
  if (wide && layout.wide) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {items.map((b, k) => <View key={k} style={{ flexGrow: 1, flexBasis: 200 }}><Vb {...b} /></View>)}
      </View>
    );
  }
  const rows: VbProps[][] = items.filter((b) => b.cta).map((b) => [b]);
  const pairs = items.filter((b) => !b.cta);
  const odd = pairs.length % 2 === 1;
  let i = 0;
  if (odd) { rows.push([pairs[0]]); i = 1; }
  for (; i < pairs.length; i += 2) rows.push(pairs.slice(i, i + 2));
  return (
    <View style={{ gap: space(2) }}>
      {rows.map((r, n) => (
        <View key={n} style={{ flexDirection: 'row', gap: space(2) }}>
          {r.map((b, k) => <View key={k} style={{ flex: 1 }}><Vb {...b} alone={b.cta || pairs.length === 1} /></View>)}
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
      style={({ pressed }) => ({ flex: 1, minHeight: TEXT.barHeight, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6, backgroundColor: palette.white, borderColor: palette.silverMist, borderWidth: 1, borderRadius: R.bar, opacity: pressed ? 0.85 : 1 })}>
      <Icon name={icon} size={16} color={palette.clinicalNavy} />
      <AppText color={palette.clinicalNavy} style={TEXT.bar}>{label}</AppText>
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
export function MenuGroup({ heading, rows }: { heading: string; rows: { key: string; label: string; say?: string; icon: IconName; onPress: () => void }[] }) {
  const { palette, haptic } = useA11y();
  if (!rows.length) return null;
  return (
    <View style={{ gap: space(2) }}>
      <SectionTitle>{heading}</SectionTitle>
      <View style={{ gap: space(2) }}>
        {rows.map((r) => (
          <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={r.say ?? r.label} onPress={() => { haptic('tap'); r.onPress(); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 52, paddingHorizontal: 14, paddingVertical: space(2), borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.bar, backgroundColor: pressed ? palette.primaryBg : palette.white })}>
            <Icon name={r.icon} size={20} color={palette.clinicalNavy} />
            <AppText style={{ flex: 1, fontSize: 15 }} color={palette.nightNavy}>{r.label}</AppText>
            <Icon name="chevronRight" size={18} color={palette.slate} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A page or a form of another job, opened by a link. */
/** off: the hospital switched off the module behind the page, which has nothing to do with the person's job. */
export function NotYourJob({ off }: { off?: boolean } = {}) {
  const { palette, language } = useA11y();
  const fr = language === 'fr';
  return (
    <Card>
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20, lineHeight: 26 }} color={palette.nightNavy}>{off ? (fr ? 'Non activé dans cet établissement' : 'Not switched on at this hospital') : fr ? 'Hors de votre fonction' : 'Not part of your job'}</AppText>
      <AppText color={palette.slate}>{off ? (fr ? 'L’établissement a désactivé cette partie de Medicuria. Elle revient dès qu’il la réactive.' : 'The hospital has switched this part of Medicuria off. It comes back as soon as it is switched on again.') : fr ? 'Votre fonction ne donne pas accès à cette page.' : 'Your job does not give access to this page.'}</AppText>
    </Card>
  );
}

/** "Not connected: <reason>" — shown instead of any figure or list the server cannot give yet. Never sample data. */
export function NotConnected({ reason }: { reason: string }) {
  const { palette, language } = useA11y();
  return (
    <View accessibilityRole="text" style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start', backgroundColor: palette.warningBg, borderColor: palette.warning, borderWidth: 1, borderRadius: R.field, padding: space(3) }}>
      <Icon name="info" size={18} color={palette.warning} />
      <AppText variant="secondary" weight="semibold" color={palette.warning} style={{ flex: 1 }}>
        {(language === 'fr' ? 'Non connecté : ' : 'Not connected: ') + reason}
      </AppText>
    </View>
  );
}
