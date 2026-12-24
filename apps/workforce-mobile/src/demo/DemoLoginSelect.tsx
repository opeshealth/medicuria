/**
 * Demo sign-in of a training server: one drop-down with the hospital's jobs, grouped as on the web sign-in page, and one button.
 * The list opens as a sheet from the bottom on a phone and as a centred panel on a tablet.
 */
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, SectionList, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, Icon } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { DEMO_GROUPS } from '../medicuria/demoAccounts';
import { fold } from '../drawn/wire/util';
import { useCloseOnLock } from '../shell/locked';
import { minTarget, radius, space } from '../theme';

type Row = { role: string; label: string };
type Props = {
  roles: Row[];
  busy: string | null;
  error: string | null;
  /** Placed on a dark page (`<Screen dark>`): the label is light while that page is really navy. */
  dark?: boolean;
  /** The words on the button, where nobody is signing in. */
  go?: string;
  onPick: (role: string) => void;
};

const ORIENTATIONS = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'] as const;

export function DemoLoginSelect({ roles, busy, error, dark, go, onPick }: Props) {
  const { palette, language, highContrast, textScale, haptic, reduceMotion, mood } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en', fr = lang === 'fr';
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tablet = width >= 768;
  // The same rule as components/Screen.tsx: in daylight mood and in high contrast a "dark" page is drawn light.
  const navy = !!dark && !highContrast && mood !== 'daylight';
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const close = () => setOpen(false);
  useCloseOnLock(close);

  // The jobs in their groups, in the app's language; a job this list does not know keeps the label it came with, at the end.
  const offered = new Map(roles.map((r) => [r.role, r]));
  const groups = DEMO_GROUPS.map((g) => ({ title: g[lang], data: g.jobs.filter((j) => offered.has(j.role)).map((j): Row => ({ role: j.role, label: j[lang] })) }));
  const known = new Set(groups.flatMap((g) => g.data.map((r) => r.role)));
  const all = [...groups, { title: fr ? 'Autres postes' : 'Other jobs', data: roles.filter((r) => !known.has(r.role)) }];
  const picked = all.flatMap((g) => g.data).find((r) => r.role === chosen) ?? null;
  const search = roles.length > 8;
  const find = fold(q.trim());
  const sections = all.map((g) => ({ ...g, data: g.data.filter((r) => fold(`${r.label} ${g.title}`).includes(find)) })).filter((g) => g.data.length);

  const title = fr ? 'Choisir un poste' : 'Choose a job';
  const label = fr ? 'Poste' : 'Job';
  const line = { borderWidth: highContrast ? 2 : 1, borderColor: palette.silverMist };
  const locked = !!busy || !roles.length;
  const most = Math.round((height - insets.top) * 0.8);

  return (
    <View style={{ gap: space(2), width: '100%' }}>
      <AppText weight="bold" color={navy ? palette.white : palette.nightNavy} style={{ fontSize: 14 * textScale }}>{label}</AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${picked?.label ?? title}`} accessibilityState={{ expanded: open, disabled: locked }} disabled={locked}
        onPress={() => { haptic('tap'); setQ(''); setOpen(true); }}
        style={({ pressed }) => ({ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.sm, ...line, borderColor: palette.steelGrey, backgroundColor: pressed ? palette.primaryBg : palette.white })}>
        <AppText color={picked ? palette.nightNavy : palette.slate} style={{ flex: 1 }}>{picked?.label ?? title}</AppText>
        <Icon name="chevronDown" size={20} color={palette.clinicalNavy} />
      </Pressable>
      <Button variant={navy ? 'inverse' : 'primary'} label={go ?? (fr ? 'Se connecter' : 'Sign in')}
        icon={<Icon name="arrowRight" size={20} color={navy ? palette.clinicalNavy : palette.white} />}
        loading={!!busy} disabled={!picked} onPress={() => { if (picked) onPick(picked.role); }} />
      {error ? (
        <View style={{ padding: space(3), borderRadius: radius.sm, borderWidth: 1, borderColor: palette.danger, backgroundColor: palette.dangerBg }}>
          <AppText accessibilityRole="alert" accessibilityLiveRegion="assertive" color={palette.danger}>{error}</AppText>
        </View>
      ) : null}

      <Modal visible={open} transparent statusBarTranslucent navigationBarTranslucent supportedOrientations={[...ORIENTATIONS]} animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={close}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: palette.scrim, paddingTop: insets.top, justifyContent: tablet ? 'center' : 'flex-end', alignItems: 'center' }}>
          {/* Touching beside the list closes it; a screen reader uses the close button. */}
          <Pressable accessible={false} importantForAccessibility="no" onPress={close} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
          <View accessibilityViewIsModal onAccessibilityEscape={close}
            style={{ width: '100%', maxWidth: tablet ? 480 : undefined, height: search ? most : undefined, maxHeight: most, flexShrink: 1, overflow: 'hidden', backgroundColor: palette.white, ...line,
              borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderBottomLeftRadius: tablet ? radius.sheet : 0, borderBottomRightRadius: tablet ? radius.sheet : 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingLeft: space(4), paddingRight: space(1), paddingVertical: space(1), borderBottomWidth: 1, borderBottomColor: palette.silverMist }}>
              <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy} style={{ flex: 1, fontSize: 18 * textScale }}>{title}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Fermer' : 'Close'} onPress={close} style={({ pressed }) => ({ minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                <Icon name="close" size={22} color={palette.clinicalNavy} />
              </Pressable>
            </View>
            {search ? (
              <View style={{ paddingHorizontal: space(4), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: palette.silverMist }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), borderRadius: radius.sm, ...line, borderColor: palette.steelGrey }}>
                  <Icon name="search" size={18} color={palette.slate} />
                  <TextInput accessibilityLabel={fr ? 'Rechercher un poste' : 'Search for a job'} placeholder={fr ? 'Rechercher un poste' : 'Search for a job'} placeholderTextColor={palette.slate}
                    value={q} onChangeText={setQ} autoCorrect={false} autoCapitalize="none" returnKeyType="search"
                    style={{ flex: 1, minHeight: minTarget, fontSize: 16 * textScale, color: palette.nightNavy }} />
                </View>
              </View>
            ) : null}
            <SectionList sections={sections} keyExtractor={(r) => r.role} extraData={chosen} style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: tablet ? space(2) : insets.bottom + space(2) }}
              keyboardShouldPersistTaps="handled" stickySectionHeadersEnabled={false} initialNumToRender={20}
              ListEmptyComponent={<AppText color={palette.slate} style={{ padding: space(4) }}>{fr ? 'Aucun poste à ce nom.' : 'No job by that name.'}</AppText>}
              renderSectionHeader={({ section }) => (
                <AppText accessibilityRole="header" variant="caption" weight="bold" color={palette.slate} style={{ paddingHorizontal: space(4), paddingTop: space(3), paddingBottom: space(1) }}>{section.title}</AppText>
              )}
              renderItem={({ item }) => {
                const on = item.role === chosen;
                return (
                  <Pressable accessibilityRole="button" accessibilityLabel={item.label} accessibilityState={{ selected: on }} onPress={() => { haptic('tap'); setChosen(item.role); close(); }}
                    style={({ pressed }) => ({ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(2), borderBottomWidth: 1, borderBottomColor: palette.silverMist, backgroundColor: on || pressed ? palette.primaryBg : palette.white })}>
                    <AppText weight={on ? 'semibold' : 'regular'} color={palette.nightNavy} style={{ flex: 1 }}>{item.label}</AppText>
                    {on ? <Icon name="check" size={20} color={palette.clinicalNavy} /> : null}
                  </Pressable>
                );
              }} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
