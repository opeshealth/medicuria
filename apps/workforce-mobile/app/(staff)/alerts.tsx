/** The alerts of the person signed in, with the emergencies first. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Button, Screen, StateView, Watermark } from '../../src/components';
import { useA11y, HapticKind } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { getAlerts, isUrgentAlert, markRead, StaffAlert } from '../../src/profile/api';
import { useT, ProfileStrings } from '../../src/i18n/profile';
import { router } from 'expo-router';
import { PROFILE_ICONS, StrokeIcon, useConsole } from '../../src/profile/ui';
import { useStatusText } from '../../src/doctor/console';
import { errorText } from '../../src/consult/text';
import { errMsg } from '../../src/components/ErrorCard';
import { showAs } from '../../src/drawn/wire/util';
import { currentRequestLanguage } from '../../src/api/client';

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

function when(t: ProfileStrings, iso: string | null) {
  if (!iso) return '';
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return t.now;
  if (mins < 60) return t.minAgo(mins);
  if (mins < 24 * 60) return t.hAgo(Math.floor(mins / 60));
  if (mins < 48 * 60) return t.yesterday;
  return showAs(iso, { day: 'numeric', month: 'short' }, currentRequestLanguage());
}

/** StaffNotifications design: Night Navy, sound toggle, alert cards with an icon tile; emergencies outlined red. */
export default function StaffAlerts() {
  const t = useT();
  const c = useConsole();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, speak, haptic, readAloud, set, textScale } = useA11y();
  const st = useStatusText();
  const [alerts, setAlerts] = useState<StaffAlert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await getAlerts();
      setError(null);
      if (seen.current) {
        const fresh = list.filter((a) => !a.read_at && !seen.current!.has(a.id));
        if (fresh.length) {
          const a = fresh[0];
          const msg = `${t.newAlert}: ${kindWord(t, a.kind)}. ${a.speech ?? [a.title, a.body].filter(Boolean).join('. ')}`;
          AccessibilityInfo.announceForAccessibility(msg);
          if (readAloud) speak(msg);
          const k: HapticKind = a.kind === 'called' || a.kind === 'next' || a.kind === 'moved' ? a.kind : 'tap';
          haptic(k);
        }
      }
      seen.current = new Set(list.map((a) => a.id));
      setAlerts(list);
    } catch (e) {
      setError(errMsg({ message: errorText(e, t.loadError.startsWith('Chargement') ? 'fr' : 'en') }, t.loadError));
    }
  }, [t, readAloud, speak, haptic]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const id = setInterval(load, 20_000);
    return () => clearInterval(id);
  }, [load]);

  async function mark(ids?: string[]) {
    try {
      await markRead(ids);
      const at = new Date().toISOString();
      setAlerts((cur) => cur?.map((a) => (!ids || ids.includes(a.id) ? { ...a, read_at: a.read_at ?? at } : a)) ?? cur);
    } catch {
      setError(t.loadError);
    }
  }

  const unread = alerts?.filter((a) => !a.read_at).length ?? 0;

  return (
    <Screen night style={{ paddingHorizontal: space(4), gap: space(2) }}>
      <Watermark offset={0.1} />
      <View style={styles.head}>
        <AppText accessibilityRole="header" color={c.text} weight="bold" style={{ fontSize: typeScale.display * textScale, lineHeight: 36 * textScale }}>{t.alerts}</AppText>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={readAloud ? t.soundOn : t.soundOff}
          accessibilityState={{ checked: readAloud }}
          onPress={() => set({ readAloud: !readAloud })}
          style={[styles.sound, { backgroundColor: readAloud ? (c.highContrast ? colors.white : palette.techBlue) : 'transparent', borderColor: c.highContrast ? colors.white : palette.techBlue }]}
        >
          <StrokeIcon d={readAloud ? PROFILE_ICONS.speaker : PROFILE_ICONS.mute} size={26} color={readAloud && c.highContrast ? colors.ink : c.text} />
        </Pressable>
      </View>
      {error ? <StateView kind="error" message={error} onRetry={() => void load()} /> : null}
      {unread > 0 ? <Button label={`${t.markAll} (${unread})`} variant="ghost" onPress={() => mark()} /> : null}
      <View accessibilityRole="list" style={tablet ? styles.grid : { gap: space(2) }}>
        {!alerts && !error ? <StateView kind="loading" /> : null}
        {alerts && alerts.length === 0 ? <StateView kind="empty" message={t.noAlerts} /> : null}
        {alerts?.map((a) => {
          const red = isUrgentAlert(a);
          const title = a.title ?? kindWord(t, a.kind);
          const status = a.read_at ? t.read : t.unread;
          const prio = a.priority ? `${t.priority}: ${t.priorityWord[a.priority] ?? a.priority}` : '';
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={[status, kindWord(t, a.kind), title, a.body, prio, when(t, a.created_at)].filter(Boolean).join('. ')}
              accessibilityHint={t.openAlert ?? undefined}
              onPress={() => { if (!a.read_at) void mark([a.id]); router.push(`/(staff)/alerts/${a.id}` as never); }}
              style={[styles.card, tablet && styles.half, { backgroundColor: c.card, borderColor: red ? palette.danger : c.highContrast ? colors.white : palette.imperial, borderWidth: red ? 2 : 1 }]}
            >
              <View style={styles.tile}>
                <StrokeIcon d={red ? PROFILE_ICONS.pulse : kindIcon(a.kind)} size={25} color={c.text} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.titleRow}>
                  <AppText weight="semibold" color={c.text} style={{ flex: 1 }}>{title}</AppText>
                  <AppText variant="caption" weight="regular" color={c.muted}>{when(t, a.created_at)}</AppText>
                </View>
                {a.body ? <AppText variant="secondary" color={c.body}>{a.body}</AppText> : null}
                <View style={styles.titleRow}>
                  {!a.read_at ? (
                    <AppText variant="caption" color={c.accent}>● {t.unread}</AppText>
                  ) : null}
                  {a.priority ? <AppText variant="caption" weight="regular" color={red ? st.danger : c.muted}>{prio}</AppText> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space(1), paddingTop: space(4), paddingBottom: space(1) },
  sound: { width: minTarget, height: minTarget, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  half: { width: '48.5%' },
  card: { borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, minHeight: minTarget },
  tile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space(2), flexWrap: 'wrap' },
});
