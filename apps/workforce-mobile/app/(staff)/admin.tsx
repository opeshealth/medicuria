/** AdminTablet design: night operations console with KPIs, quick access, waiting-by-department bars, consult room grid. */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { minTarget, radius, space } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import { useT } from '../../src/i18n/g8';
import { useAnnounce } from '../../src/g8/ui';
import { Toggle } from '../../src/g4/ui';
import { hhmm, KBar, KButton, KField, KI, KIcon, KMessage, KPanel, KScreen, KStat, Seal, useKit , usePoll } from '../../src/g7/kit';
import { ICON, StaffTabBar, type Tab } from '../../src/g8/console';
import { deptIconPath } from '../../src/icons/departments';
import {
  declareIncident, getActiveIncident, getDepartments, getDiseaseStats, getOverview, getRooms,
  type AdminRoom, type Department, type DiseaseStats, type Incident, type Overview,
} from '../../src/g8/api';
import { getSettings, updateSettings, getGoLiveReadiness, type FacilitySettings, type GoLiveReadinessData } from '../../src/g8/adminApi';

const TYPES = ['road_traffic', 'fire', 'explosion', 'building_collapse', 'violence', 'chemical'];

/** Lucide-style glyphs for the admin quick-access tiles. */
const NAV_ICON = {
  staff: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  bed: ICON.bed,
  rooms: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  cash: KI.cash,
  gate: 'M3 21h18M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M15 12h.01',
  visitors: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 .01M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  audit: 'M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10zM9 12l2 2 4-4',
  siren: 'M7 12a5 5 0 0 1 10 0v5H7v-5zM12 3v3M4.6 6.6l2.1 2.1M19.4 6.6l-2.1 2.1',
  setup: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  merge: 'M18 21a6 6 0 0 0 6-6v-1M18 3a6 6 0 0 0-6 6v1M12 12h1M6 21a6 6 0 0 1-6-6v-1M6 3a6 6 0 0 1 6 6v1',
};

export default function Admin() {
  const t = useT();
  const a = t.adm;
  const router = useRouter();
  const k = useKit(true);
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [ov, setOv] = useState<Overview | null>(null);
  const [depts, setDepts] = useState<Department[]>([]);
  const [dept, setDept] = useState<string | null>(null);
  const deptName = depts.find((d) => d.id === dept)?.name ?? null;
  const [rooms, setRooms] = useState<AdminRoom[]>([]);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<DiseaseStats | null>(null);
  const [facilitySettings, setFacilitySettings] = useState<FacilitySettings | null>(null);
  const [goLive, setGoLive] = useState<GoLiveReadinessData | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [form, setForm] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState(TYPES[0]);
  const [expected, setExpected] = useState('10');
  const [location, setLocation] = useState('');

  const load = useCallback(async () => {
    try {
      const [o, d, i, s, fs, gl] = await Promise.all([getOverview(), getDepartments().catch(() => [] as Department[]), getActiveIncident(), getDiseaseStats().catch(() => null), getSettings().catch(() => null), getGoLiveReadiness().catch(() => null)]);
      setOv(o);
      setDepts(d);
      setIncident(i);
      setStats(s);
      setFacilitySettings(fs);
      setGoLive(gl);
      setDept((cur) => cur ?? d[0]?.id ?? null);
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [t.loadError]);
  usePoll(load, 30_000);
  useEffect(() => {
    if (dept) getRooms(dept).then(setRooms).catch(() => setRooms([]));
  }, [dept, ov]);

  async function declare() {
    setBusy(true);
    try {
      const i = await declareIncident(name.trim(), kind, Number(expected) || 0, location.trim());
      setIncident(i);
      setForm(false);
      setConfirm(false);
      announce(`${t.declared}: ${i.name}`);
      router.push('/(staff)/admin-incident' as never);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.loadError);
    } finally {
      setBusy(false);
    }
  }

  async function toggleHealthIdLink(v: boolean) {
    if (!facilitySettings) return;
    setSettingsBusy(true);
    try {
      const r = await updateSettings({ allow_unverified_health_id_link: v }, facilitySettings.version);
      setFacilitySettings(r);
      announce(v ? t.adm.healthIdLinkOn : t.adm.healthIdLinkOff);
    } catch (e) { setError(e instanceof ApiError ? e.message : t.loadError); } finally { setSettingsBusy(false); }
  }

  const s = ov?.totals.by_status ?? {};
  const pr = ov?.totals.by_priority ?? {};
  const waitingNow = (s.awaiting_consultation ?? 0) + (s.waiting ?? 0) + (s.awaiting_vitals ?? 0);
  const up = k.hc ? '#000000' : k.p.iceCyan;
  // KPI cards: 2×2 on a phone, one row on a tablet.
  const statStyle = { flexBasis: tablet ? '22%' : '47%', flexGrow: 1 } as const;
  const kpis = ov ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2.5) }}>
      <KStat k={k} style={statStyle} label={a.waitingNow} value={String(waitingNow)} note={`${pr.very_urgent ?? 0} ${a.orange} · ${pr.emergency ?? 0} ${a.red}`} noteColor={k.soft} />
      <KStat k={k} style={statStyle} label={a.awaitingVitals} value={String(s.awaiting_vitals ?? 0)} note={`${ov.totals.open} ${a.open}`} noteColor={k.muted} />
      <KStat k={k} style={statStyle} label={a.inConsult} value={String(s.in_consultation ?? 0)} />
      <KStat k={k} style={statStyle} label={a.completedToday} value={String(ov.completed_today)} note={`${a.updated} ${hhmm(ov.generated_at)}`} noteColor={up} />
    </View>
  ) : null;

  // Quick access: the admin's other consoles, one tile each (lucide glyph + label).
  const quickTiles = [
    { label: a.navStaff, icon: NAV_ICON.staff, href: '/(staff)/admin-staff' },
    { label: a.navSetup, icon: NAV_ICON.setup, href: '/(staff)/admin-setup' },
    { label: a.navPatients, icon: NAV_ICON.merge, href: '/(staff)/admin-patients' },
    { label: a.navTimetable, icon: NAV_ICON.calendar, href: '/(staff)/timetable' },
    { label: a.navWards, icon: NAV_ICON.bed, href: '/(staff)/wards' },
    { label: a.navRooms, icon: NAV_ICON.rooms, href: '/(staff)/nurse-rooms' },
    { label: a.navCashier, icon: NAV_ICON.cash, href: '/(staff)/cashier' },
    { label: a.navGate, icon: NAV_ICON.gate, href: '/(staff)/gate' },
    { label: a.navVisitors, icon: NAV_ICON.visitors, href: '/(staff)/visitors' },
    { label: a.navAudit, icon: NAV_ICON.audit, href: '/(staff)/admin-audit' },
    { label: a.navHistory, icon: NAV_ICON.siren, href: '/(staff)/admin-incidents' },
  ] as const;
  const quick = (
    <KPanel k={k} style={{ gap: space(2.5), borderRadius: radius.hero - 2 }}>
      <AppText weight="bold" accessibilityRole="header" color={k.text}>{a.quickAccess}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {quickTiles.map((q) => (
          <Pressable
            key={q.href}
            accessibilityRole="button"
            accessibilityLabel={`${a.openSection} ${q.label}`}
            onPress={() => router.push(q.href as never)}
            style={{
              minHeight: 84, flexBasis: tablet ? '15%' : '30%', flexGrow: 1,
              borderRadius: radius.md, padding: space(2.5), gap: space(1.5),
              alignItems: 'flex-start', justifyContent: 'center',
              backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial,
              borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.p.slate,
            }}
          >
            <KIcon d={q.icon} size={22} color={k.hc ? '#000000' : k.p.signalBlue} />
            <AppText variant="secondary" weight="semibold" color={k.text} style={{ textAlign: 'left' }}>{q.label}</AppText>
          </Pressable>
        ))}
      </View>
    </KPanel>
  );

  const maxWaiting = Math.max(1, ...(ov?.departments.map((d) => d.waiting) ?? [1]));
  const grow = tablet ? { flex: 1, minHeight: 0 } : {};
  const byDept = (
    <KPanel k={k} style={{ ...grow, gap: space(3.5), borderRadius: radius.hero - 2 }}>
      <AppText weight="bold" accessibilityRole="header" color={k.text}>{a.byDept}</AppText>
      {ov && ov.departments.length === 0 && <AppText color={k.muted}>{a.noData}</AppText>}
      {ov?.departments.map((d, i) => {
        const pct = (100 * d.waiting) / maxWaiting;
        const di = deptIconPath(d.department);
        return (
          <View key={i} style={{ gap: space(1.5) }} accessible accessibilityLabel={`${d.department ?? '—'}: ${d.waiting} ${a.waiting}, ${a.oldest} ${d.oldest_wait_minutes} ${a.min}`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2), alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), flexShrink: 1 }}>
                <KIcon d={di} size={18} color={k.hc ? '#000000' : k.p.signalBlue} />
                <AppText variant="secondary" color={k.soft} style={{ flexShrink: 1 }}>{d.department ?? '—'}</AppText>
              </View>
              <AppText variant="secondary" weight="bold" color={k.text}>{d.waiting} <AppText variant="secondary" weight="medium" color={k.muted}>· {a.oldest} {d.oldest_wait_minutes} {a.min}</AppText></AppText>
            </View>
            <KBar k={k} pct={pct} color={k.p.signalBlue} />
          </View>
        );
      })}
    </KPanel>
  );

  const unstaffed = rooms.filter((r) => !r.doctor && r.waiting > 0);
  const roomsCard = (
    <KPanel k={k} style={{ ...grow, gap: space(3), borderRadius: radius.hero - 2 }}>
      <AppText weight="bold" accessibilityRole="header" color={k.text}>{a.consultRooms}</AppText>
      {depts.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {depts.map((d) => {
            const sel = dept === d.id;
            return (
              <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`${t.department} ${d.name}`} accessibilityState={{ selected: sel }} onPress={() => setDept(d.id)}
                style={{ minHeight: minTarget, paddingHorizontal: space(4), borderRadius: radius.pill, justifyContent: 'center', backgroundColor: sel ? (k.hc ? '#000000' : k.p.imperial) : 'transparent', borderWidth: 1, borderColor: k.hc ? '#000000' : sel ? k.p.signalBlue : k.p.imperial }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
                  <KIcon d={deptIconPath(d.name)} size={15} color={sel ? (k.hc ? '#FFFFFF' : k.p.glacier) : k.hc ? '#000000' : k.p.signalBlue} />
                  <AppText variant="secondary" weight={sel ? 'bold' : 'semibold'} color={sel ? (k.hc ? '#FFFFFF' : k.p.glacier) : k.muted}>{sel ? `✓ ${d.name}` : d.name}</AppText>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2.5) }}>
        {rooms.map((r) => {
          const state = r.presence?.state ?? 'offline';
          const on = state === 'on_seat';
          const label = r.presence?.label ?? t.offline;
          return (
            <View key={String(r.id)} accessible accessibilityLabel={`${r.name}${r.door ? ` ${r.door}` : ''}: ${r.doctor?.name ?? a.noDoctor}, ${label}, ${r.waiting} ${a.waiting}`}
              style={{ flexGrow: 1, flexBasis: '45%', backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial, borderWidth: k.hc ? 2 : 0, borderColor: '#000000', borderRadius: radius.md, padding: space(3), gap: space(1) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2) }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5), flexShrink: 1 }}>
                  <KIcon d={deptIconPath(deptName)} size={15} color={k.hc ? '#000000' : k.p.signalBlue} />
                  <AppText variant="secondary" weight="semibold" color={k.text} style={{ flexShrink: 1 }}>{r.name}{r.door ? ` · ${r.door}` : ''}</AppText>
                </View>
              </View>
              <AppText variant="caption" weight="regular" color={k.muted}>{r.doctor?.name ?? a.noDoctor}</AppText>
              <AppText variant="caption" color={on ? up : k.soft}>{label} · {r.waiting} {a.waiting}</AppText>
            </View>
          );
        })}
      </View>
      {unstaffed.length > 0 && (
        <View accessibilityRole="alert" style={{ marginTop: 'auto', backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.p.signalBlue, borderRadius: radius.md, paddingHorizontal: space(3.5), paddingVertical: space(3) }}>
          <AppText variant="secondary" color={k.soft}>
            <AppText variant="secondary" weight="bold" color={k.text}>{a.attention} </AppText>
            {unstaffed.map((r) => r.name).join(', ')} {a.noDoctorAlert}
          </AppText>
        </View>
      )}
    </KPanel>
  );

  const declareForm = form && !incident ? (
    <KPanel k={k} style={{ borderColor: k.hc ? '#000000' : k.p.danger, borderWidth: 1.5 }}>
      <AppText variant="headline" accessibilityRole="header" color={k.text}>{t.massCasualty}</AppText>
      <KField k={k} label={t.incidentName} value={name} onChangeText={setName} />
      <AppText variant="secondary" weight="semibold" color={k.soft}>{t.incidentType}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {TYPES.map((x) => {
          const sel = kind === x;
          return (
            <Pressable key={x} accessibilityRole="button" accessibilityLabel={x.replace(/_/g, ' ')} accessibilityState={{ selected: sel }} onPress={() => setKind(x)}
              style={{ minHeight: minTarget, paddingHorizontal: space(4), borderRadius: radius.pill, justifyContent: 'center', borderWidth: sel ? 2 : 1, borderColor: k.hc ? '#000000' : sel ? k.p.iceCyan : k.p.slate, backgroundColor: sel && !k.hc ? k.p.imperial : 'transparent' }}>
              <AppText variant="secondary" weight={sel ? 'bold' : 'regular'} color={k.text}>{sel ? `✓ ${x.replace(/_/g, ' ')}` : x.replace(/_/g, ' ')}</AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
        <KField k={k} label={t.expected} keyboardType="numeric" value={expected} onChangeText={setExpected} />
        <KField k={k} label={t.location} value={location} onChangeText={setLocation} />
      </View>
      {confirm ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" accessibilityRole="alert" color={k.text}>{t.declareConfirm}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <KButton k={k} kind="ghost" label={t.cancel} disabled={busy} onPress={() => setConfirm(false)} />
            <KButton k={k} kind="alarm" icon={KI.warn} label={t.yesDeclare} loading={busy} disabled={busy} onPress={declare} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <KButton k={k} kind="ghost" label={t.cancel} onPress={() => setForm(false)} />
          <KButton k={k} kind="alarm" icon={KI.warn} label={t.declare} disabled={name.trim().length < 3} onPress={() => setConfirm(true)} />
        </View>
      )}
    </KPanel>
  ) : null;

  // Bottom home buttons: Overview / Reports / Staff & rota / Alerts / Me.
  const tabs: Tab[] = [
    { label: a.navOverview, icon: NAV_ICON.rooms, on: true, go: () => undefined },
    { label: a.navReports, icon: ICON.note, on: false, go: () => router.push('/(staff)/admin-reports' as never) },
    { label: a.navStaff, icon: NAV_ICON.staff, on: false, go: () => router.push('/(staff)/admin-staff' as never) },
    { label: a.navAlerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
    { label: a.navMe, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
  ];

  return (
    <KScreen dark label={a.operations} footer={<StaffTabBar items={tabs} label={a.mainSections} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3.5), flexWrap: 'wrap' }}>
        <Seal size={48} />
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <AppText variant="caption" color={k.accent}>{ov ? `${a.live} · ${a.updated} ${hhmm(ov.generated_at)}` : a.live}</AppText>
          <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{a.operations}</AppText>
        </View>
        {incident ? (
          <KButton k={k} kind="alarm" icon={KI.warn} label={`${a.activeIncident}: ${incident.name}`} height={48} hint={a.openIncident} onPress={() => router.push('/(staff)/admin-incident' as never)} />
        ) : !form ? (
          <KButton k={k} kind="alarm" icon={KI.warn} label={a.declareMci} height={48} onPress={() => setForm(true)} />
        ) : null}
      </View>
      {error ? <KMessage k={k} text={error} error /> : null}
      {!ov && !error ? <AppText color={k.muted}>{t.loading}</AppText> : null}
      {declareForm}
      {kpis}
      {quick}
      {facilitySettings && (
        <KPanel k={k} style={{ gap: space(2), borderRadius: radius.hero - 2 }}>
          <AppText weight="bold" accessibilityRole="header" color={k.text}>{t.adm.settingsTitle}</AppText>
          <AppText variant="secondary" color={k.muted}>{t.adm.healthIdLinkHint}</AppText>
          <Toggle
            label={t.adm.healthIdLink}
            value={facilitySettings.allow_unverified_health_id_link}
            onChange={toggleHealthIdLink}
            disabled={settingsBusy}
            dark={!k.hc}
            onWord={t.adm.healthIdLinkOn}
            offWord={t.adm.healthIdLinkOff}
          />
        </KPanel>
      )}
      {goLive && !goLive.ready && (
        <KPanel k={k} style={{ gap: space(2), borderRadius: radius.hero - 2, borderColor: k.hc ? '#000000' : k.p.danger, borderWidth: 1.5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <KIcon d={KI.warn} size={20} color={k.hc ? '#000000' : k.p.iceCyan} />
            <AppText weight="bold" accessibilityRole="header" color={k.text}>{t.adm.goLiveTitle}</AppText>
            <AppText variant="secondary" weight="semibold" color={k.hc ? '#000000' : k.p.glacier}>{t.adm.goLiveItems(goLive.pending.length)}</AppText>
          </View>
          <AppText variant="secondary" color={k.muted}>{t.adm.goLiveHint}</AppText>
          {goLive.pending.map((i) => (
            <View key={i.key} accessible accessibilityLabel={`${i.label ?? i.key}. ${i.where ?? ''}`} style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: k.hc ? '#000000' : k.p.danger }} />
              <View style={{ flex: 1 }}>
                <AppText variant="secondary" weight="semibold" color={k.text}>{i.label}</AppText>
                {i.where ? <AppText variant="caption" color={k.muted}>{i.where}</AppText> : null}
              </View>
            </View>
          ))}
        </KPanel>
      )}
      {stats ? (
        <KPanel k={k} style={{ gap: space(2.5), borderRadius: radius.hero - 2 }}>
          <AppText weight="bold" accessibilityRole="header" color={k.text}>{a.diseaseStats}</AppText>
          <AppText variant="secondary" color={k.muted}>{a.returnRate}: {stats.returning_rate}% ({stats.returning_patients}/{stats.total_patients})</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3.5) }}>
            <View style={{ flex: 1, minWidth: 200, gap: space(1.5) }}>
              <AppText variant="caption" weight="bold" color={k.soft}>{a.topDiagnoses}</AppText>
              {stats.top_diagnoses.slice(0, 5).map((d) => (
                <View key={d.code} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2) }}>
                  <AppText variant="secondary" color={k.text} style={{ flexShrink: 1 }}>{d.code} · {d.title}</AppText>
                  <AppText variant="secondary" weight="bold" color={k.text}>{d.count}</AppText>
                </View>
              ))}
              {!stats.top_diagnoses.length ? <AppText variant="secondary" color={k.muted}>—</AppText> : null}
            </View>
            <View style={{ flex: 1, minWidth: 200, gap: space(1.5) }}>
              <AppText variant="caption" weight="bold" color={k.soft}>{a.topDrugs}</AppText>
              {stats.top_drugs.slice(0, 5).map((d) => (
                <View key={d.name} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2) }}>
                  <AppText variant="secondary" color={k.text} style={{ flexShrink: 1 }}>{d.name}</AppText>
                  <AppText variant="secondary" weight="bold" color={k.text}>{d.quantity}</AppText>
                </View>
              ))}
              {!stats.top_drugs.length ? <AppText variant="secondary" color={k.muted}>—</AppText> : null}
            </View>
          </View>
        </KPanel>
      ) : null}
      <View style={{ flexDirection: tablet ? 'row' : 'column', gap: space(3.5), alignItems: 'stretch' }}>
        {byDept}
        {roomsCard}
      </View>
    </KScreen>
  );
}
