import React, { useCallback, useEffect, useState } from 'react';
import { VerifyGate } from '../patient-code/booking/VerifyGate';
import { useT as useGateT , useT } from '../patient-code/words/booking';
import { Image, Pressable, Share, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, Card, Screen, Watermark } from '../../src/components';
import { VersionLabel } from '../../src/release';
import type { BadgeTone } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { signOut as shellSignOut } from '../../src/shell';
import { minTarget, space } from '../../src/theme';
import { Icon, IconName } from '../patient-code/booking/icons';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  addFamilyMember, ConsentItem, exportMyData, FamilyMember, FamilyRelationship, getConsents, getFamily, getHealthCard, getReceipts, HealthCard, Receipt,
  removeFamilyMember, setConsent,
} from '../patient-code/booking/api';
import { Chip, ErrorCard, errMsg, Field, isoDate, Toggle, useAnnounce } from '../patient-code/booking/ui';

const RELATIONSHIPS: FamilyRelationship[] = ['child', 'parent', 'spouse', 'sibling', 'grandparent', 'other'];
const SEXES = ['male', 'female'] as const;

const TONE: Record<string, BadgeTone> = { paid: 'success', unpaid: 'warning', waived: 'neutral', deferred: 'neutral' };

function ProfileScreenInner() {
  const tr = useT();
  const router = useRouter();
  const { language, set, palette, highContrast, textScale } = useA11y();
  const announce = useAnnounce();
  const wide = useWindowDimensions().width >= 768;
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [family, setFamily] = useState<FamilyMember[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [fName, setFName] = useState('');
  const [fRel, setFRel] = useState<FamilyRelationship | null>(null);
  const [fDob, setFDob] = useState('');
  const [fSex, setFSex] = useState<(typeof SEXES)[number] | null>(null);
  const [fLinked, setFLinked] = useState('');
  const [fError, setFError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [me, setMe] = useState<HealthCard | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [r, c, f] = await Promise.all([getReceipts(), getConsents(), getFamily()]);
      setReceipts(r); setConsents(c); setFamily(f);
      getHealthCard().then(setMe).catch(() => setMe(null));
    } catch (e) { setError(errMsg(e, tr.error)); }
  }, [tr.error]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function toggle(purpose: string, v: boolean) {
    setBusy(purpose);
    try {
      setConsents(await setConsent(purpose, v));
      announce(`${tr.purposes[purpose] ?? purpose}: ${v ? tr.on : tr.off}`);
    } catch (e) { const m = errMsg(e, tr.error); setError(m); announce(m); } finally { setBusy(null); }
  }

  async function download() {
    setBusy('data');
    try {
      const json = JSON.stringify(await exportMyData(), null, 2);
      const name = `opes-triage-my-data-${isoDate(new Date())}.json`;
      let shared = false;
      try {
        if (await Sharing.isAvailableAsync()) {
          const file = new File(Paths.document, name);
          file.create({ overwrite: true });
          await file.write(json);
          announce(tr.dataSaved(name));
          await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: tr.downloadData, UTI: 'public.json' });
          shared = true;
        }
      } catch { /* fall back to a text share below */ }
      if (!shared) {
        announce(tr.dataReady);
        await Share.share({ title: tr.downloadData, message: json });
      }
    } catch (e) { setError(errMsg(e, tr.error)); } finally { setBusy(null); }
  }

  function resetFamilyForm() {
    setFName(''); setFRel(null); setFDob(''); setFSex(null); setFLinked(''); setFError(null);
  }

  async function saveFamily() {
    if (!fName.trim() || !fRel) { setFError(tr.familyMissing); announce(tr.familyMissing); return; }
    setBusy('family');
    setFError(null);
    try {
      const m = await addFamilyMember({
        full_name: fName.trim(), relationship: fRel, dob: fDob.trim() || null, sex: fSex, linked_medical_id: fLinked.trim() || null,
      });
      setFamily((prev) => [...(prev ?? []), m].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      resetFamilyForm(); setAdding(false);
      announce(tr.familyAdded(m.full_name));
    } catch (e) { const msg = errMsg(e, tr.error); setFError(msg); announce(msg); } finally { setBusy(null); }
  }

  async function removeFamily(m: FamilyMember) {
    setBusy(`rm-${m.id}`);
    try {
      await removeFamilyMember(m.id);
      setFamily((prev) => (prev ?? []).filter((f) => f.id !== m.id));
      setRemoving(null);
      announce(tr.familyRemoved(m.full_name));
    } catch (e) { const msg = errMsg(e, tr.error); setError(msg); announce(msg); } finally { setBusy(null); }
  }

  async function signOut() {
    setBusy('out');
    try { await shellSignOut(); } finally { setBusy(null); }
    router.replace('/(patient)/check-in' as never);
  }

  function lang(l: 'en' | 'fr') {
    set({ language: l });
    announce(l === 'fr' ? 'Français' : 'English');
  }

  const money = (n: number, c: string) => `${n.toLocaleString(language === 'fr' ? 'fr-FR' : 'en-GB')} ${c}`;
  const sms = consents.find((c) => c.purpose === 'sms_notifications');

  const border = highContrast ? '#000' : palette.silverMist;
  const ink = highContrast ? '#000' : palette.techBlue;
  const activeConsents = consents.filter((c) => c.granted).length;
  const initials = (me?.full_name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  const idLine = [me?.medical_id, me?.health_id].filter(Boolean).join(' · ');

  const familyPanel = (
    <View style={{ gap: space(3) }}>
      {family === null && !error && <AppText>{tr.loading}</AppText>}
      {family?.length === 0 && <AppText variant="secondary">{tr.familyNone}</AppText>}
      {family?.map((m) => {
        const rel = tr.rel[m.relationship] ?? m.relationship;
        const details = [rel, m.dob, m.linked_medical_id ? `${tr.linkedRecord} ${m.linked_medical_id}` : null].filter(Boolean).join(' · ');
        return (
          <View key={m.id} style={{ gap: space(2) }}>
            <View accessible accessibilityLabel={`${m.full_name}, ${details}`} style={{ minHeight: 48, justifyContent: 'center' }}>
              <AppText weight="semibold">{m.full_name}</AppText>
              <AppText variant="caption">{details}</AppText>
            </View>
            {removing === m.id ? (
              <View style={{ gap: space(2) }}>
                <AppText accessibilityLiveRegion="polite">{tr.confirmRemove(m.full_name)}</AppText>
                <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
                  <Button variant="danger" label={tr.yesRemove} accessibilityLabel={tr.removeFamily(m.full_name)} loading={busy === `rm-${m.id}`} onPress={() => removeFamily(m)} />
                  <Button variant="secondary" label={tr.keep} onPress={() => setRemoving(null)} />
                </View>
              </View>
            ) : (
              <Button variant="secondary" label={tr.removeFamily(m.full_name)} onPress={() => setRemoving(m.id)} />
            )}
          </View>
        );
      })}
      {adding ? (
        <View style={{ gap: space(3) }}>
          <AppText variant="headline" accessibilityRole="header">{tr.addFamily}</AppText>
          <Field label={tr.fullName} value={fName} onChangeText={setFName} autoComplete="off" />
          <AppText weight="semibold">{tr.relationship}</AppText>
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            {RELATIONSHIPS.map((r) => <Chip key={r} label={tr.rel[r]} selected={fRel === r} onPress={() => setFRel(r)} />)}
          </View>
          <Field label={tr.dob} value={fDob} onChangeText={setFDob} keyboardType="numbers-and-punctuation" placeholder="2015-06-30" />
          <AppText weight="semibold">{tr.sex}</AppText>
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            {SEXES.map((x) => <Chip key={x} label={tr[x]} selected={fSex === x} onPress={() => setFSex(fSex === x ? null : x)} />)}
          </View>
          <Field label={tr.linkedId} value={fLinked} onChangeText={setFLinked} autoCapitalize="characters" />
          <AppText variant="caption">{tr.linkedHint}</AppText>
          {!!fError && <ErrorCard text={fError} retry={tr.retry} />}
          <Button label={tr.saveFamily} loading={busy === 'family'} onPress={saveFamily} />
          <Button variant="secondary" label={tr.keep} onPress={() => { resetFamilyForm(); setAdding(false); }} />
        </View>
      ) : (
        <Button variant="secondary" label={tr.addFamily} onPress={() => setAdding(true)} />
      )}
    </View>
  );

  const receiptsPanel = (
    <View style={{ gap: space(1) }}>
      {receipts === null && !error && <AppText>{tr.loading}</AppText>}
      {receipts?.length === 0 && <AppText variant="secondary">{tr.noReceipts}</AppText>}
      {receipts?.map((r) => {
        const when = r.paid_at ?? r.created_at;
        const status = tr.status[r.status] ?? r.status;
        return (
          <View key={r.number} accessible accessibilityLabel={`${r.number}, ${money(r.total, r.currency)}, ${status}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 48 }}>
            <View style={{ flex: 1 }}>
              <AppText weight="semibold">{money(r.total, r.currency)}</AppText>
              <AppText variant="caption">{`${r.number}${when ? ' · ' + new Date(when).toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB') : ''}`}</AppText>
            </View>
            <Badge tone={TONE[r.status] ?? 'neutral'} label={status} />
          </View>
        );
      })}
    </View>
  );

  const languagePanel = (
    <View style={{ flexDirection: 'row', gap: space(2) }}>
      <Chip label={tr.english} selected={language === 'en'} onPress={() => lang('en')} />
      <Chip label={tr.french} selected={language === 'fr'} onPress={() => lang('fr')} />
    </View>
  );

  const alertsPanel = (
    <Toggle label={tr.smsNotif} value={!!sms?.granted} disabled={busy === 'sms_notifications'} onChange={(v) => toggle('sms_notifications', v)} onWord={tr.granted} offWord={tr.withdrawn} />
  );

  const consentsPanel = (
    <View>
      {consents.filter((c) => c.purpose !== 'sms_notifications').map((c) => (
        <View key={c.purpose}>
          <Toggle label={tr.purposes[c.purpose] ?? c.description ?? c.purpose} value={c.granted} disabled={busy === c.purpose} onChange={(v) => toggle(c.purpose, v)} onWord={tr.granted} offWord={tr.withdrawn} />
          {c.purpose === 'care' && <AppText variant="caption">{tr.required}</AppText>}
        </View>
      ))}
    </View>
  );

  type Row = { key: string; icon: IconName; label: string; value?: string; panel?: React.ReactNode; onPress?: () => void; loading?: boolean };
  const groups: { title: string; rows: Row[] }[] = [
    { title: tr.grpAccount, rows: [
      { key: 'family', icon: 'users', label: tr.family, value: family ? tr.familyCount(family.length) : '', panel: familyPanel },
      { key: 'receipts', icon: 'card', label: tr.receipts, panel: receiptsPanel },
      { key: 'language', icon: 'language', label: tr.language, value: language === 'fr' ? tr.french : tr.english, panel: languagePanel },
      { key: 'hid', icon: 'id', label: tr.healthIdLink, onPress: () => router.push('/(patient)/health-id' as never) },
    ] },
    { title: tr.grpNotifications, rows: [
      { key: 'alerts', icon: 'bell', label: tr.alerts, value: sms?.granted ? tr.smsApp : tr.appOnly, panel: alertsPanel },
    ] },
    { title: tr.grpPrivacy, rows: [
      { key: 'consents', icon: 'shield', label: tr.consents, value: tr.activeCount(activeConsents), panel: consentsPanel },
      { key: 'data', icon: 'download', label: tr.downloadData, onPress: download, loading: busy === 'data' },
      { key: 'a11y', icon: 'eye', label: tr.accessibility, onPress: () => router.push('/(patient)/accessibility' as never) },
    ] },
  ];

  const section = (g: { title: string; rows: Row[] }) => (
    <View key={g.title} style={{ gap: 6 }}>
      <AppText variant="caption" weight="bold" accessibilityRole="header" style={{ marginHorizontal: 4, letterSpacing: 1, textTransform: 'uppercase' }}>{g.title}</AppText>
      <View style={{ backgroundColor: palette.white, borderWidth: highContrast ? 2 : 1, borderColor: border, borderRadius: 18, overflow: 'hidden' }}>
        {g.rows.map((r, i) => {
          const expanded = open === r.key;
          return (
            <View key={r.key} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: border }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.value ? `${r.label}, ${r.value}` : r.label}
                accessibilityHint={r.panel ? (expanded ? tr.closeRow : tr.openRow) : undefined}
                accessibilityState={r.panel ? { expanded, busy: !!r.loading } : { busy: !!r.loading }}
                disabled={r.loading}
                onPress={r.onPress ?? (() => setOpen(expanded ? null : r.key))}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14, minHeight: minTarget, backgroundColor: pressed ? palette.glacier : 'transparent', opacity: r.loading ? 0.6 : 1 })}
              >
                <Icon name={r.icon} size={20} color={ink} />
                <AppText style={{ flex: 1 }}>{r.label}</AppText>
                {!!r.value && <AppText variant="secondary" style={{ fontSize: 15 * textScale, lineHeight: 20 * textScale }}>{r.value}</AppText>}
                <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
                  <Icon name="chevron" size={16} color={highContrast ? '#000' : palette.steelGrey} width={2} />
                </View>
              </Pressable>
              {expanded && r.panel ? <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{r.panel}</View> : null}
            </View>
          );
        })}
      </View>
    </View>
  );

  return (
    <Screen accessibilityLabel={tr.profileTitle}>
      <Watermark opacity={0.05} size={280} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space(1) }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: highContrast ? '#000' : palette.clinicalNavy, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {me?.photo ? <Image source={{ uri: me.photo }} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors /> : <AppText weight="bold" color={palette.glacier} style={{ fontSize: 22 * textScale, lineHeight: 28 * textScale }}>{initials || '·'}</AppText>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 22 * textScale, lineHeight: 28 * textScale }}>{me?.full_name ?? tr.profileTitle}</AppText>
          {!!idLine && <AppText variant="secondary" style={{ fontSize: 15 * textScale, lineHeight: 20 * textScale }}>{idLine}</AppText>}
        </View>
      </View>
      <Button variant="secondary" label={tr.editProfile} onPress={() => router.push('/(patient)/edit-profile' as never)} />
      {!!error && <Card><ErrorCard text={error} retry={tr.retry} onRetry={load} /></Card>}
      {wide ? (
        <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 14 }}>{section(groups[0])}</View>
          <View style={{ flex: 1, gap: 14 }}>{section(groups[1])}{section(groups[2])}</View>
        </View>
      ) : (
        <View style={{ gap: 14 }}>{groups.map(section)}</View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr.signOut}
        accessibilityState={{ busy: busy === 'out' }}
        disabled={busy === 'out'}
        onPress={signOut}
        style={{ minHeight: 50, borderRadius: 16, borderWidth: highContrast ? 2 : 1, borderColor: border, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center' }}
      >
        <AppText weight="semibold" color={highContrast ? '#000' : palette.danger}>{tr.signOut}</AppText>
      </Pressable>
      <VersionLabel />
    </Screen>
  );
}

/** Private: asks for the SMS phone check in place (never the first screen of the app). */
export default function ProfileScreen() {
  const g = useGateT();
  return (
    <VerifyGate title={g.gateTitle} body={g.gateProfile} verify={g.gateVerify} checkIn={g.gateCheckIn}>
      <ProfileScreenInner />
    </VerifyGate>
  );
}
