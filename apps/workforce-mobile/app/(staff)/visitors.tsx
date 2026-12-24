/** GateVisitors design: night console, "Inside now" / "Blocked" tabs, visitor rows, "Scan a pass" bar. */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../../src/components';
import { radius, space, colors, type as typeScale } from '../../src/theme';
import { blockVisitor, checkOut, issuePass, listBlocked, onSite, OnSite, unblockVisitor, Visitor } from '../../src/console/api';
import { passRefusal } from '../../src/drawn/wire/reception/gate';
import { showDate } from '../../src/drawn/wire/util';
import { errorWords } from '../../src/drawn/useLoad';
import { useA11y } from '../../src/a11y/A11yProvider';
import { useAnnounce } from '../../src/console/ui';
import { elapsed, KAvatar, KButton, KField, KIcon, KMessage, KPill, KScreen, KTabs, toneColors, useKit , usePoll } from '../../src/console/kit';
import { useT } from '../../src/i18n/cashier';
import { P, useCan } from '../../src/medicuria/permissions';

type Tab = 'inside' | 'blocked';

export default function Visitors() {
  const t = useT();
  const c = t.k7;
  const k = useKit(true);
  const announce = useAnnounce();
  const fr = useA11y().language === 'fr';

  const [tab, setTab] = useState<Tab>('inside');
  const [site, setSite] = useState<OnSite | null>(null);
  const [blocked, setBlocked] = useState<Visitor[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [idNo, setIdNo] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // Server checks (VisitorService): issue = visitor_issue, check-out = gate_record, block/unblock = visitor_block.
  const canIssue = useCan(P.visitorIssue);
  const canGate = useCan(P.gateRecord);
  const canBlock = useCan(P.visitorBlock);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [vName, setVName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vPatient, setVPatient] = useState('');
  const [vWard, setVWard] = useState('');
  const [hours, setHours] = useState<4 | 8 | 24>(8);

  const load = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([onSite(), listBlocked()]);
      setSite(s);
      setBlocked(b);
    } catch (e) { setMsg({ text: errorWords(e, fr), error: true }); }
  }, [fr]);
  usePoll(load);

  const say = (text: string, error = false) => { setMsg({ text, error }); announce(text); };
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try { say(await fn()); await load(); } catch (e) { say(passRefusal(e)?.split('|')[fr ? 1 : 0] ?? errorWords(e, fr), true); } finally { setBusy(false); }
  };

  const add = () => (!phone.trim() ? say(t.needPhone, true) : !reason.trim() ? say(t.needReason, true) : run(async () => {
    await blockVisitor({ phone: phone.trim(), full_name: name.trim() || undefined, id_number: idNo.trim() || undefined, reason: reason.trim() });
    setName(''); setPhone(''); setIdNo(''); setReason(''); setAdding(false);
    return t.blockedDone;
  }));

  const issue = () => (!vName.trim() ? say(t.needVisitorName, true) : run(async () => {
    const pass = await issuePass({ visitorName: vName.trim(), phone: vPhone.trim() || undefined, patientRef: vPatient.trim() || undefined, wardLabel: vWard.trim() || undefined, hours });
    setVName(''); setVPhone(''); setVPatient(''); setVWard(''); setIssuing(false);
    return `${t.issuedCode} ${pass.pass_code}`;
  }));

  const row = { backgroundColor: k.panel, borderRadius: radius.lg, paddingHorizontal: space(3.5), paddingVertical: space(3), flexDirection: 'row' as const, gap: space(3), alignItems: 'center' as const, borderWidth: k.hc ? 2 : 0, borderColor: colors.ink };
  const danger = toneColors(k, 'danger');

  const insideList = (
    <View style={{ gap: space(2) }}>
      {!canIssue ? null : issuing ? (
        <View style={{ backgroundColor: k.panel, borderRadius: radius.lg, padding: space(4), gap: space(3), borderWidth: k.hc ? 2 : 0, borderColor: colors.ink }}>
          <AppText weight="semibold" accessibilityRole="header" color={k.text}>{t.issuePassTitle}</AppText>
          <AppText variant="caption" weight="regular" color={k.muted}>{t.issuePassHint}</AppText>
          <KField k={k} label={t.visitorName} value={vName} onChangeText={setVName} />
          <KField k={k} label={t.phoneNumber} value={vPhone} onChangeText={setVPhone} keyboardType="phone-pad" />
          <KField k={k} label={t.patientRef} value={vPatient} onChangeText={setVPatient} />
          <KField k={k} label={t.wardLabel} value={vWard} onChangeText={setVWard} />
          <AppText weight="semibold" color={k.text}>{t.validFor}</AppText>
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            {([4, 8, 24] as const).map((h) => (
              <KButton key={h} k={k} kind={hours === h ? 'primary' : 'ghost'} label={`${h} h`} height={48}
                a11yLabel={`${t.validFor} ${h} h`} onPress={() => setHours(h)} disabled={busy} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            <KButton k={k} kind="ghost" label={c.cancel} onPress={() => setIssuing(false)} disabled={busy} style={{ flex: 1 }} />
            <KButton k={k} label={t.issue} onPress={issue} loading={busy} disabled={busy} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <KButton k={k} kind="dashed" label={t.issuePass} height={50} onPress={() => setIssuing(true)} />
      )}
      {site && site.overstaying > 0 && <KPill k={k} tone="warning" label={`${site.overstaying} ${t.overstaying}`} />}
      {site?.passes.length === 0 && <AppText color={k.muted}>{t.noneInside}</AppText>}
      {site?.passes.map((p) => {
        const who = p.visitor?.full_name ?? p.pass_code;
        const time = elapsed(p.checked_in_at);
        return (
          <View key={p.id} style={[row, { flexWrap: 'wrap' }]}>
            <KAvatar k={k} name={who} />
            <View style={{ flex: 1, minWidth: 150, gap: 2 }} accessible accessibilityLabel={`${who}, ${t.visiting} ${p.patient?.full_name ?? p.host_name ?? '-'}, ${p.ward ?? ''}, ${c.timeInside} ${time}${p.overstayed ? `, ${t.overstay}` : ''}`}>
              <AppText weight="semibold" color={k.text}>{who}</AppText>
              <AppText variant="caption" weight="regular" color={k.muted}>{[`${t.visiting} ${p.patient?.full_name ?? p.host_name ?? '-'}`, p.ward].filter(Boolean).join(' · ')}</AppText>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <AppText variant="caption" weight="semibold" color={k.muted}>{time}</AppText>
              {p.overstayed && <KPill k={k} tone="warning" label={t.overstay} />}
            </View>
            {canGate && <KButton k={k} kind="ghost" label={t.recordExit} height={48} a11yLabel={`${t.recordExit}: ${who}`} disabled={busy}
              onPress={() => run(async () => { await checkOut(p); return t.exited; })} />}
          </View>
        );
      })}
    </View>
  );

  const blockedList = (
    <View style={{ gap: space(2) }}>
      {blocked?.length === 0 && <AppText color={k.muted}>{t.noneBlocked}</AppText>}
      {blocked?.map((v) => {
        const who = v.full_name ?? v.phone ?? '?';
        const since = v.blocked_at ? showDate(v.blocked_at, fr ? 'fr' : 'en') : null;
        return (
          <View key={v.id} style={[row, { borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? colors.ink : danger.fg, flexWrap: 'wrap' }]}>
            <KIcon ban color={k.hc ? colors.ink : k.p.glacier} />
            <View style={{ flex: 1, minWidth: 150, gap: 2 }} accessible accessibilityLabel={`${t.blockedList}: ${who}, ${[v.phone, v.blocked_reason].filter(Boolean).join(', ')}`}>
              <AppText weight="semibold" color={k.text}>{who}</AppText>
              <AppText variant="caption" weight="regular" color={k.muted}>{[v.phone, v.id_number, v.blocked_reason, since && `${c.sinceDay} ${since}`].filter(Boolean).join(' · ')}</AppText>
            </View>
            {canBlock && <KButton k={k} kind="ghost" label={t.unblock} height={48} a11yLabel={`${t.unblock}: ${who}`} disabled={busy}
              onPress={() => run(async () => { await unblockVisitor(v.id); return t.unblocked; })} />}
          </View>
        );
      })}
      {!canBlock ? null : adding ? (
        <View style={{ backgroundColor: k.panel, borderRadius: radius.lg, padding: space(4), gap: space(3), borderWidth: k.hc ? 2 : 0, borderColor: colors.ink }}>
          <AppText weight="semibold" accessibilityRole="header" color={k.text}>{t.addBlockedTitle}</AppText>
          <KField k={k} label={t.fullName} value={name} onChangeText={setName} />
          <KField k={k} label={t.phoneNumber} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <KField k={k} label={t.idNumber} value={idNo} onChangeText={setIdNo} />
          <KField k={k} label={t.reason} value={reason} onChangeText={setReason} />
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            <KButton k={k} kind="ghost" label={c.cancel} onPress={() => setAdding(false)} disabled={busy} style={{ flex: 1 }} />
            <KButton k={k} kind="alarm" label={t.addBlocked} onPress={add} loading={busy} disabled={busy} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <KButton k={k} kind="dashed" label={t.addBlocked} height={50} onPress={() => setAdding(true)} />
      )}
    </View>
  );

  return (
    <KScreen dark label={t.visitorsTitle} maxWidth={720}>
      <View>
        <AppText variant="secondary" weight="semibold" color={k.accent}>{c.mainGate}{site ? ` · ${site.headcount} ${c.insideNow}` : ''}</AppText>
        <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title, marginTop: space(1) }}>{t.visitorsTitle}</AppText>
      </View>
      <KTabs k={k} value={tab} onChange={setTab} tabs={[
        { key: 'inside', label: `${c.tabInside}${site ? ` (${site.headcount})` : ''}` },
        { key: 'blocked', label: `${c.tabBlocked}${blocked ? ` (${blocked.length})` : ''}` },
      ]} />
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {tab === 'inside' ? insideList : blockedList}
    </KScreen>
  );
}
