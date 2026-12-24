import React, { useCallback, useEffect, useRef, useState } from 'react';
import { VerifyGate } from '../patient-code/booking/VerifyGate';
import { useT as useGateT , useT } from '../patient-code/words/records';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { AppText, Button, Card, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { AppNotification, getNotifications, markRead } from '../patient-code/records/api';
import { useAnnounce } from '../patient-code/shared/hooks';
import { Icon, IconName } from '../patient-code/booking/icons';

/** Pick the design icon from the notification kind (falls back to a bell). */
function iconFor(kind: string | null): IconName {
  const k = (kind ?? '').toLowerCase();
  if (/call|turn|room/.test(k)) return 'heart';
  if (/next|queue|wait/.test(k)) return 'clock';
  if (/lab|result/.test(k)) return 'flask';
  if (/pay|receipt|bill|invoice/.test(k)) return 'card';
  if (/appoint|booking|remind/.test(k) && !/medic|drug|pill/.test(k)) return 'calendar';
  if (/medic|drug|pill|prescri|pharm/.test(k)) return 'pill';
  return 'bell';
}

function NotificationsInner() {
  const t = useT();
  const { language, palette, highContrast, textScale } = useA11y();
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<AppNotification[] | undefined>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await getNotifications();
      setItems(list);
      setError(false);
      // Announce alerts that arrived since the last poll.
      const fresh = list.filter((n) => !n.read_at && seen.current && !seen.current.has(n.id));
      if (fresh.length) announce(fresh.length === 1 ? fresh[0].speech || fresh[0].title || t.newCount(1) : t.newCount(fresh.length), 'next');
      seen.current = new Set(list.map((n) => n.id));
    } catch {
      setError(true);
    }
  }, [announce, t]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [load]);

  async function read(ids?: string[]) {
    setBusy(true);
    try {
      await markRead(ids);
      const at = new Date().toISOString();
      setItems((cur) => cur?.map((n) => (!ids || ids.includes(n.id) ? { ...n, read_at: n.read_at ?? at } : n)));
      announce(t.marked, 'tap');
    } catch {
      announce(t.error, 'tap');
    } finally {
      setBusy(false);
    }
  }

  const unread = items?.filter((n) => !n.read_at).length ?? 0;
  const when = (iso: string | null) => {
    if (!iso) return '';
 
    const d = new Date(iso);
// eslint-disable-next-line react-hooks/purity
    const mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (mins < 1) return t.justNow;
    if (mins < 60) return t.minAgo(mins);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (d >= today) return t.hAgo(Math.floor(mins / 60));
    const yest = new Date(today); yest.setDate(yest.getDate() - 1);
    if (d >= yest) return t.yesterday;
    return d.toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' });
  };

  const border = highContrast ? '#000' : palette.silverMist;

  return (
    <Screen accessibilityLabel={t.notifications} style={{ paddingHorizontal: space(4) }}>
      <Watermark opacity={0.05} size={280} />
      <View style={{ gap: space(2), maxWidth: width >= 768 ? 760 : undefined, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2), flexWrap: 'wrap', paddingHorizontal: space(1), paddingBottom: space(1) }}>
          <AppText variant="display" accessibilityRole="header" style={{ letterSpacing: -0.6 }}>
            {t.notifications}
          </AppText>
          {unread > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t.markAll}. ${t.newCount(unread)}`}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={() => read()}
              style={{ minHeight: minTarget, minWidth: minTarget, justifyContent: 'center' }}
            >
              <AppText weight="semibold" color={highContrast ? '#000' : palette.techBlue} style={{ fontSize: 15 * textScale, lineHeight: 21 * textScale }}>{t.markAllShort}</AppText>
            </Pressable>
          ) : null}
        </View>
        {unread > 0 ? <AppText variant="secondary" accessibilityLiveRegion="polite" style={{ paddingHorizontal: space(1) }}>{t.newCount(unread)}</AppText> : null}
        {error && !items ? (
          <Card>
            <AppText>{t.error}</AppText>
            <Button label={t.retry} variant="secondary" onPress={load} />
          </Card>
        ) : !items ? (
          <AppText>{t.loading}</AppText>
        ) : !items.length ? (
          <AppText>{t.noNotifications}</AppText>
        ) : (
          items.map((n) => {
            const isNew = !n.read_at;
            const label = [isNew ? t.unread : null, n.title, n.body, when(n.created_at)].filter(Boolean).join('. ');
            const iconBg = 'transparent';
            const iconFg = highContrast ? '#000' : isNew ? palette.clinicalNavy : palette.slate;
            return (
              <Pressable
                key={n.id}
                accessibilityRole={isNew ? 'button' : 'text'}
                accessibilityLabel={label}
                accessibilityHint={isNew ? t.tapToRead : undefined}
                disabled={!isNew || busy}
                onPress={() => read([n.id])}
                style={{
                  backgroundColor: isNew || highContrast ? palette.white : palette.glacier, borderWidth: isNew && highContrast ? 3 : 1, borderColor: border,
                  borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'flex-start', minHeight: minTarget,
                }}
              >
                <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: iconBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={iconFor(n.kind)} size={25} color={iconFg} />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2) }}>
                    <AppText weight="semibold" style={{ flexShrink: 1 }}>{n.title ?? ''}</AppText>
                    <AppText variant="caption" weight="regular">{isNew ? `${t.newWord} · ${when(n.created_at)}` : when(n.created_at)}</AppText>
                  </View>
                  {n.body ? <AppText variant="secondary" style={{ fontSize: 15 * textScale, lineHeight: 21 * textScale }}>{n.body}</AppText> : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </Screen>
  );
}

/** Private: asks for the SMS phone check in place (never the first screen of the app). */
export default function Notifications() {
  const g = useGateT();
  return (
    <VerifyGate title={g.gateTitle} body={g.gateNotifications} verify={g.gateVerify} checkIn={g.gateCheckIn}>
      <NotificationsInner />
    </VerifyGate>
  );
}
