/**
 * Alert detail (StaffNotifications style): icon tile, kind + priority pills, full body, mark-read on
 * open, and the server's web deep-link when present. Colours follow the colour mood (midnight/daylight).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Screen, Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, space } from '../../../src/theme';
import { getAlerts, isUrgentAlert, markRead, type StaffAlert } from '../../../src/profile/api';
import { useT, type ProfileStrings } from '../../../src/i18n/profile';
import { PROFILE_ICONS, StrokeIcon, useConsole } from '../../../src/profile/ui';
import { hospitalToday, showAs, showTime } from '../../../src/drawn/wire/util';
import { currentRequestLanguage } from '../../../src/api/client';

function kindWord(t: ProfileStrings, kind: string | null) {
  if (kind === 'called') return t.kind_called;
  if (kind === 'next') return t.kind_next;
  if (kind === 'moved') return t.kind_moved;
  return t.kind_other;
}

function kindIcon(kind: string | null) {
  if (kind === 'called' || kind === 'next') return PROFILE_ICONS.heart;
  if (kind === 'moved') return PROFILE_ICONS.pulse;
  return PROFILE_ICONS.message;
}

function full(lang: 'en' | 'fr', iso: string | null) {
  if (!iso) return '';
  const time = showTime(iso, lang);
  return hospitalToday(new Date(iso)) === hospitalToday() ? time : `${showAs(iso, { day: 'numeric', month: 'short' }, lang)} · ${time}`;
}

export default function AlertDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const c = useConsole();
  const { palette, mood } = useA11y();
  const [alert, setAlert] = useState<StaffAlert | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await getAlerts();
      const found = list.find((a) => a.id === String(id)) ?? null;
      setAlert(found);
      if (found && !found.read_at) {
        // When this is not received the alert stays new, here and in the list.
        const kept = await markRead([found.id]).then(() => true, () => false);
        if (kept) setAlert({ ...found, read_at: new Date().toISOString() });
      }
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [id, t]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const a = alert;
  const red = !!a && isUrgentAlert(a);
  const title = a?.title ?? (a ? kindWord(t, a.kind) : '');
  const prio = a?.priority ? `${t.priority}: ${t.priorityWord[a.priority] ?? a.priority}` : '';
  const status = !a ? '' : a.read_at ? t.read : t.unread;
  const link = a?.url && /^https?:\/\//i.test(a.url) ? a.url : null;

  const pill = (label: string, solid: boolean) => (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.pill, { backgroundColor: solid ? (palette.dangerBg) : c.card, borderColor: red ? palette.danger : c.highContrast ? '#FFFFFF' : palette.imperial }]}>
      <AppText variant="caption" weight="bold" color={solid ? palette.danger : c.muted}>{label}</AppText>
    </View>
  );

  return (
    <Screen night style={{ paddingHorizontal: space(3), gap: space(2) }}>
      <Watermark offset={0.1} />
      <View style={styles.backRow}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t.back}
          style={[styles.back, { borderColor: c.highContrast ? '#FFFFFF' : palette.imperial }]}>
          <StrokeIcon d="M15 18l-6-6 6-6" size={22} color={c.text} />
        </Pressable>
      </View>

      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}

      {a ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: red ? palette.danger : c.highContrast ? '#FFFFFF' : palette.imperial, borderWidth: red ? 2 : 1 }]}>
          <View style={styles.top}>
            <View style={[styles.tile, { borderColor: red ? palette.danger : c.highContrast ? '#FFFFFF' : palette.imperial, backgroundColor: mood === 'daylight' ? '#F3F7F9' : 'transparent' }]}>
              <StrokeIcon d={red ? PROFILE_ICONS.pulse : kindIcon(a.kind)} size={25} color={c.text} />
            </View>
            <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
              <AppText accessibilityRole="header" weight="bold" color={c.text} style={{ fontSize: 20 }}>{title}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5), alignItems: 'center' }}>
                {pill(status, false)}
                {prio ? pill(prio, red) : null}
                <AppText variant="caption" color={c.muted} accessible>{full(currentRequestLanguage(), a.created_at)}</AppText>
              </View>
            </View>
          </View>

          {a.speech ? <AppText color={c.body} style={{ fontSize: 16 }}>{a.speech}</AppText> : null}
          {a.body ? <AppText color={c.body}>{a.body}</AppText> : null}
          {!a.speech && !a.body ? <AppText color={c.muted}>{kindWord(t, a.kind)}</AppText> : null}

          {link ? (
            <Pressable onPress={() => { void Linking.openURL(link); }} accessibilityRole="link" accessibilityLabel={t.openLink}
              style={[styles.link, { borderColor: c.highContrast ? '#FFFFFF' : palette.imperial }]}>
              <StrokeIcon d="M14 3h7v7M21 3l-9 9M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" size={18} color={c.accent} />
              <AppText weight="semibold" color={c.accent}>{t.openLink}</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!a && !error ? <AppText color={c.body}>{a === undefined ? t.loading : t.notFound}</AppText> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: { flexDirection: 'row', paddingTop: space(2), paddingBottom: space(1) },
  back: { width: minTarget, height: minTarget, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 18, padding: 16, gap: space(2), minHeight: minTarget, borderWidth: 1 },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  link: { minHeight: minTarget, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
});
