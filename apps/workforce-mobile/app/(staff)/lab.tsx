/**
 * Lab board in the doctor console layout (LabTablet / LabResultEntry): rail on tablet, bottom home
 * buttons on phone, search, status columns, and the verify&release hero card — same shell as the nurse/doctor.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { useSession } from '../../src/shell/session';
import { minTarget, space, type } from '../../src/theme';
import { useT } from '../../src/i18n/g6';
import { listLabOrders, releaseResult, verifyResult, errorMessage, type LabItem, type LabOrder } from '../../src/g6/api';
import { ApiError } from '../../src/api/client';
import { useAnnounce } from '../../src/g6/LabOrderPanel';
import { P, usePermissions } from '../../src/medicuria/permissions';
import { hhmm, Pill } from '../../src/g6/ui';
import { BenchSection } from '../../src/lab/BenchLists';
import { ConsoleRail, ICON, Icon, StaffTabBar, T, useConsole, useStatusText, type Tab } from '../../src/g8/console';

type Col = 'ordered' | 'sample' | 'resulted' | 'verified';
const COLS: Col[] = ['ordered', 'sample', 'resulted', 'verified'];
const ICONS_SCAN = 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10';
const ICONS_SHIELD = 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4';
const colOf = (s: LabItem['status']): Col | null =>
  s === 'ordered' ? 'ordered' : s === 'collected' || s === 'in_progress' ? 'sample' : s === 'resulted' ? 'resulted' : s === 'verified' || s === 'released' ? 'verified' : null;
type Labels = { colOrdered: string; colSample: string; colResulted: string; colVerified: string };
const colLabel = (L: Labels, c: Col) => ({ ordered: L.colOrdered, sample: L.colSample, resulted: L.colResulted, verified: L.colVerified }[c]);

type BoardCard = { order: LabOrder; item: LabItem };

export default function LabBoard() {
  const t = useT();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const c = useConsole();
  const { palette, highContrast, textScale, haptic } = useA11y();
  const announce = useAnnounce();
  const [orders, setOrders] = useState<LabOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [col, setCol] = useState<Col>('ordered');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const { role } = useSession();
  // Imaging roles (radiologist / sonographer) get imaging wording for the same board.
  const imaging = role === 'radiologist' || role === 'sonographer';
  // Verify & release needs both lab grants; imaging roles do not hold them, so the bar is hidden for them.
  const perms = usePermissions();
  const canVerifyRelease = perms.includes(P.labVerify) && perms.includes(P.labRelease);
  const L = {
    colOrdered: imaging ? t.img.colOrdered : t.colOrdered,
    colSample: imaging ? t.img.colSample : t.colSample,
    colResulted: imaging ? t.img.colResulted : t.colResulted,
    colVerified: imaging ? t.img.colVerified : t.colVerified,
    stCollectNow: imaging ? t.img.stCollectNow : t.stCollectNow,
    stWaiting: imaging ? t.img.stWaiting : t.stWaiting,
    stRunning: imaging ? t.img.stRunning : t.stRunning,
    stNeedsVerify: imaging ? t.img.stNeedsVerify : t.stNeedsVerify,
    stVerified: imaging ? t.img.stVerified : t.stVerified,
    stReleased: imaging ? t.img.stReleased : t.stReleased,
    verifyBarHint: imaging ? t.img.verifyBarHint : t.verifyBarHint,
    verifyRelease: imaging ? t.img.verifyRelease : t.verifyRelease,
    searchPh: imaging ? t.img.searchPh : t.searchPh,
    title: imaging ? t.img.title : t.labTitle,
    railLab: imaging ? t.img.railLab : t.rail.lab,
  };
  const load = useCallback(async () => {
    const kind = role === 'radiologist' || role === 'sonographer' ? 'imaging' : undefined;
    try { setOrders(await listLabOrders(kind)); setError(null); } catch { setError(t.loadError); }
  }, [t, role]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);

  const term = q.trim().toLowerCase();
  const match = (o: LabOrder, it: LabItem) => !term || [o.number, o.ticket, o.patient?.full_name, o.patient?.medical_id, it.test?.name, it.specimen_id]
    .some((x) => (x ?? '').toLowerCase().includes(term));
  const cards: Record<Col, BoardCard[]> = { ordered: [], sample: [], resulted: [], verified: [] };
  for (const o of orders ?? []) for (const it of o.items ?? []) { const col2 = colOf(it.status); if (col2 && match(o, it)) cards[col2].push({ order: o, item: it }); }

  const open = (number: string) => router.push(`/(staff)/lab/${encodeURIComponent(number)}` as never);

  const stateOf = ({ order, item }: BoardCard): string => {
    const col2 = colOf(item.status);
    if (col2 === 'ordered') return order.priority === 'routine' ? L.stWaiting : L.stCollectNow;
    if (col2 === 'sample') return L.stRunning;
    if (col2 === 'resulted') return L.stNeedsVerify;
    return item.status === 'released' ? L.stReleased : L.stVerified;
  };
  const st = useStatusText();
  const stateColor = (card: BoardCard): string => {
    if (highContrast) return '#FFFFFF';
    const col2 = colOf(card.item.status);
    if (col2 === 'ordered') return card.order.priority === 'routine' ? st.media : st.danger;
    if (col2 === 'sample') return st.info;
    if (col2 === 'resulted') return st.warning;
    return st.success;
  };

  const renderCard = (card: BoardCard) => {
    const { order, item } = card;
    const urgent = order.priority !== 'routine';
    const prio = order.priority === 'stat' ? t.stat : t.urgent;
    const by = [order.ordered_by?.name, hhmm(order.created_at)].filter(Boolean).join(' · ');
    return (
      <Pressable key={`${order.number}-${item.id}`} onPress={() => open(order.number)} accessibilityRole="button"
        accessibilityLabel={`${item.test?.name ?? ''}, ${order.patient?.full_name ?? ''}, ${order.ticket ? `${t.ticket} ${order.ticket}, ` : ''}${urgent ? `${prio}, ` : ''}${item.is_critical ? `${t.critical}, ` : ''}${stateOf(card)}`}
        style={[styles.card, { backgroundColor: c.panel, borderColor: c.border, borderWidth: highContrast ? 2 : 1 }]}>
        <View style={styles.between}>
          <T size={15} weight="bold" color={c.text} style={{ flexShrink: 1 }}>{item.test?.name ?? '—'}</T>
          <View style={styles.row}>
            {item.is_critical ? <Pill label={t.critical} fg={palette.danger} bg={palette.dangerBg} /> : null}
            {urgent ? <Pill label={prio} fg={palette.danger} bg={palette.dangerBg} /> : null}
          </View>
          <Icon d={ICON.chevronRight} size={20} color={highContrast ? '#FFFFFF' : palette.steelGrey} strokeWidth={2} />
        </View>
        <T size={14} color={c.sub}>
          {order.patient?.full_name ?? '—'}{order.ticket ? ' · ' : ''}
          {order.ticket ? <T size={14} mono color={c.sub}>{order.ticket}</T> : null}
        </T>
        <View style={styles.between}>
          <T size={13} color={c.muted} style={{ flexShrink: 1 }}>{by}</T>
          <T size={13} weight="semibold" color={stateColor(card)}>{stateOf(card)}</T>
        </View>
      </Pressable>
    );
  };

  // Verification bar: the oldest result waiting for a second technician (hero card, doctor `ready` style).
  const pending = cards.resulted[0];
  async function verifyAndRelease() {
    if (!pending) return;
    const name = `${pending.item.test?.name ?? ''} · ${pending.order.patient?.full_name ?? ''}`;
    setBusy(true);
    try {
      await verifyResult(pending.item.id);
      await releaseResult(pending.item.id);
      haptic('tap');
      announce(`${t.released} ${name}`);
      await load();
    } catch (e) {
      // Server enforces the second-technician rule: show its message as-is.
      const msg = e instanceof ApiError ? errorMessage(e.data) ?? e.message : String(e);
      setError(`${t.error}: ${msg}`);
      announce(`${t.error}: ${msg}`);
      await load();
    } finally { setBusy(false); }
  }

  const bar = pending && canVerifyRelease ? (
    <View style={[styles.bar, { backgroundColor: c.raised, borderColor: highContrast ? '#FFFFFF' : palette.signalBlue }]}>
      <Pressable onPress={() => open(pending.order.number)} accessibilityRole="button"
        accessibilityLabel={`${L.verifyBarHint}: ${pending.item.test?.name ?? ''}, ${pending.order.patient?.full_name ?? ''}`}
        style={styles.barMain}>
        <Icon d={ICONS_SHIELD} size={24} color={c.text} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={16} weight="bold" color={c.text}>{pending.item.test?.name ?? '—'} · {pending.order.patient?.full_name ?? '—'}</T>
          <T size={14} color={c.muted}>{L.verifyBarHint}</T>
        </View>
      </Pressable>
      <Pressable onPress={verifyAndRelease} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy, busy }}
        accessibilityLabel={`${L.verifyRelease}: ${pending.item.test?.name ?? ''}, ${pending.order.patient?.full_name ?? ''}`}
        style={[styles.cta, { backgroundColor: highContrast ? '#FFFFFF' : palette.glacier, opacity: busy ? 0.6 : 1 }]} >
        <T size={16} weight="bold" color={st.onChip}>{L.verifyRelease}</T>
      </Pressable>
    </View>
  ) : null;

  const searchBox = (
    <View style={[styles.search, { backgroundColor: palette.imperial, width: tablet ? 320 : '100%', maxWidth: '100%', marginHorizontal: tablet ? 20 : 0 }]}>
      <Icon d={ICONS_SCAN} size={20} color={palette.softSteel} />
      <TextInput value={q} onChangeText={setQ} placeholder={L.searchPh} placeholderTextColor={palette.softSteel}
        accessibilityLabel={L.searchPh} autoCapitalize="characters" returnKeyType="search"
        style={{ flex: 1, minHeight: minTarget, color: palette.glacier, fontSize: type.secondary * textScale }} />
    </View>
  );

  const tabs: Tab[] = [
    { label: L.railLab, icon: ICON.lab, on: true, go: () => undefined },
    ...(imaging ? [] : [{ label: t.critical, icon: ICON.bell, on: false, go: () => router.push('/(staff)/lab-critical' as never) }]),
    { label: t.rail.alerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
    { label: t.rail.me, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
  ];
  const headerScreen = <Stack.Screen options={{
    headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerTitle: '',
  }} />;

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? '#FFFFFF' : palette.glacier }}>
        {headerScreen}
        <ConsoleRail items={tabs} label={L.title} />
        <View style={[styles.listCol, { backgroundColor: c.bg }]}>
          <View style={{ paddingHorizontal: 20, paddingTop: 28, paddingBottom: 14, gap: 4 }}>
            <T size={13} weight="semibold" color={c.accent}>{L.title}</T>
            <T size={26} weight="bold" color={c.text} accessibilityRole="header">
              {t.worklist} <T size={26} weight="medium" color={c.sub}>· {(orders ?? []).length}</T>
            </T>
          </View>
          {searchBox}
          {bar}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 24, gap: 12 }}>
            {error ? <T size={14} weight="semibold" accessibilityRole="alert" color={st.danger}>{error}</T> : null}
            {imaging ? null : <BenchSection />}
            <View style={{ gap: 12 }}>{cards[col].length ? cards[col].map(renderCard) : <T size={15} color={c.sub}>{term ? t.noMatch : t.none}</T>}</View>
            <View style={[styles.tabs, { width: '100%' }]}>
              {COLS.map((colId) => (
                <Pressable key={colId} onPress={() => setCol(colId)} accessibilityRole="tab" accessibilityState={{ selected: col === colId }}
                  accessibilityLabel={`${colLabel(L, colId)}, ${cards[colId].length}`}
                  style={[styles.tab, { borderColor: c.border, backgroundColor: col === colId ? c.raised : 'transparent' }]}>
                  <T size={14} weight="semibold" color={col === colId ? c.text : c.sub}>{colLabel(L, colId)} · {cards[colId].length}</T>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {headerScreen}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 4 }}>
          <T size={14} weight="semibold" color={c.accent}>{L.title}</T>
          <T size={32} weight="bold" color={c.text} accessibilityRole="header" style={{ letterSpacing: -0.6 }}>
            {t.worklist} <T size={32} weight="medium" color={c.sub}>· {(orders ?? []).length}</T>
          </T>
        </View>
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          {searchBox}
          {error ? <T size={14} weight="semibold" accessibilityRole="alert" color={c.accent}>{error}</T> : null}
          <View style={styles.tabs} accessibilityRole="tablist">
            {COLS.map((colId) => (
              <Pressable key={colId} onPress={() => setCol(colId)} accessibilityRole="tab" accessibilityState={{ selected: col === colId }}
                accessibilityLabel={`${colLabel(L, colId)}, ${cards[colId].length}`}
                style={[styles.tab, { borderColor: col === colId ? c.selBorder : c.border, backgroundColor: col === colId ? c.raised : 'transparent' }]}>
                <T size={14} weight="semibold" color={col === colId ? c.text : c.sub}>{colLabel(L, colId)} · {cards[colId].length}</T>
              </Pressable>
            ))}
          </View>
          {bar}
          {imaging ? null : <BenchSection />}
          {cards[col].length ? cards[col].map(renderCard) : <T size={15} color={c.sub}>{term ? t.noMatch : t.none}</T>}
        </View>
      </ScrollView>
      <StaffTabBar items={tabs} label={L.title} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) },
  col: { borderRadius: 20, padding: 14, gap: 10 },
  count: { minWidth: 28, height: 24, paddingHorizontal: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  card: { minHeight: minTarget, borderRadius: 18, padding: 14, gap: 6 },
  search: { minHeight: minTarget, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { marginHorizontal: 16, marginVertical: 6, borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  barMain: { flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: minTarget },
  cta: { minHeight: minTarget, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  tab: { minHeight: minTarget, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: space(4), justifyContent: 'center' },
  listCol: { flex: 1 },
});
