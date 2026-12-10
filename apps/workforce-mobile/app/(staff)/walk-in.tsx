import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, type } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import { useSession } from '../../src/shell';
import { useT } from '../../src/i18n/g5';
import {
  errorMessage, getDepartments, getVisitTypes, issueWalkIn, newIdempotencyKey, RED_FLAGS, searchPatients,
  type Department, type PatientHit, type VisitType, type WalkInInput, type WorkItem,
} from '../../src/g5/api';
import { Choices, Field, num } from '../../src/g5/ui';
import { Icon, ICON } from '../../src/g5/icons';

export default function WalkIn() {
  const t = useT();
  const { palette, speak, readAloud, haptic, highContrast, textScale } = useA11y();
  const session = useSession();
  const wide = useWindowDimensions().width >= 768;
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PatientHit[] | null>(null);
  const [patient, setPatient] = useState<PatientHit | null>(null);
  const [name, setName] = useState('');
  const [sex, setSex] = useState<('male' | 'female')[]>([]);
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [types, setTypes] = useState<VisitType[]>([]);
  const [depts, setDepts] = useState<Department[]>([]);
  const [visit, setVisit] = useState<string[]>(['general']);
  const [dept, setDept] = useState<string[]>([]);
  const [complaint, setComplaint] = useState('');
  const [flags, setFlags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<WorkItem | null>(null);
  const keyRef = useRef(newIdempotencyKey());

  useEffect(() => {
    getVisitTypes().then(setTypes).catch(() => undefined);
    getDepartments().then(setDepts).catch(() => undefined);
  }, []);

  async function find() {
    if (q.trim().length < 2) return;
    try {
      const r = await searchPatients(q.trim());
      setHits(r);
      AccessibilityInfo.announceForAccessibility(r.length ? `${r.length}` : t.noMatch);
    } catch {
      setError(t.loadError);
    }
  }

  const vt = types.find((v) => v.code === visit[0]);

  async function issue() {
    setError(null);
    const body: WalkInInput = { visit_type: visit[0] ?? 'general', chief_complaint: complaint.trim() || undefined, red_flags: flags.length ? flags : undefined };
    if (patient) body.patient_id = patient.id;
    else {
      const a = num(age);
      if (!name.trim() || !sex[0] || a === undefined) { setError(t.needPatient); AccessibilityInfo.announceForAccessibility(t.needPatient); return; }
      Object.assign(body, { full_name: name.trim(), gender: sex[0], age: Math.round(a), phone: phone.trim() || undefined });
    }
    if (vt?.requires_department && !dept[0]) { setError(t.needDepartment); AccessibilityInfo.announceForAccessibility(t.needDepartment); return; }
    if (dept[0]) body.department_id = dept[0];
    setBusy(true);
    try {
      const r = await issueWalkIn(body, keyRef.current);
      setTicket(r);
      const msg = `${t.ticketIssued}: ${r.ticket} ${t.ticketFor} ${r.patient_name}`;
      AccessibilityInfo.announceForAccessibility(msg);
      haptic('called');
      if (readAloud) speak(msg);
    } catch (e) {
      if (e instanceof ApiError) keyRef.current = newIdempotencyKey(); // server answered: a changed form gets a new key
      const msg = e instanceof ApiError && e.status === 409 ? t.conflict
        : e instanceof ApiError && e.status === 422 ? errorMessage(e.data) ?? t.issueError : t.issueError;
      setError(msg);
      AccessibilityInfo.announceForAccessibility(msg);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    keyRef.current = newIdempotencyKey();
    setTicket(null); setPatient(null); setHits(null); setQ(''); setName(''); setSex([]); setAge(''); setPhone('');
    setComplaint(''); setFlags([]); setDept([]); setVisit(['general']); setError(null);
  }

  const bg = highContrast ? palette.white : palette.glacier;
  const line = highContrast ? '#000000' : palette.silverMist;

  const header = (
    <View style={[styles.band, { backgroundColor: palette.clinicalNavy }]}>
      <AppText variant="secondary" weight="semibold" color={highContrast ? '#FFFFFF' : palette.softSteel}>{session.name ? `${t.station} · ${session.name}` : t.station}</AppText>
      <AppText accessibilityRole="header" weight="bold" color={palette.glacier} style={{ fontSize: 26 * textScale, lineHeight: 34 * textScale }}>
        {ticket ? t.ticketIssued : t.newWalkIn}
      </AppText>
    </View>
  );

  if (ticket) {
    return (
      <View style={{ flex: 1, backgroundColor: bg }}>
        <Watermark size={280} />
        <ScrollView contentContainerStyle={{ paddingBottom: space(8) }}>
          {header}
          <View style={{ padding: 20, gap: space(4) }}>
            <Card>
              <AppText accessibilityLabel={`${t.ticketIssued} ${ticket.ticket}`} style={{ fontSize: type.display * 1.5 * textScale, lineHeight: type.display * 1.8 * textScale, color: palette.techBlue, marginVertical: space(3) }} weight="bold">
                {ticket.ticket}
              </AppText>
              <AppText variant="headline">{ticket.patient_name}</AppText>
              {ticket.priority && ticket.priority !== 'normal' ? <AppText weight="bold" color={ticket.priority === 'urgent' ? palette.warning : palette.danger}>{t.priority[ticket.priority as keyof typeof t.priority] ?? ticket.priority}</AppText> : null}
            </Card>
            <View style={styles.row}>
              {ticket.status === 'awaiting_vitals'
                ? <Button label={t.takeVitals} onPress={() => router.replace({ pathname: '/(staff)/vitals/[id]', params: { id: String(ticket.id) } })} />
                : null}
              <Button label={t.another} variant="secondary" onPress={reset} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const flagRow = (f: string) => {
    const on = flags.includes(f);
    const label = t.flags[f] ?? f;
    return (
      <Pressable key={f} onPress={() => { haptic('tap'); setFlags(on ? flags.filter((x) => x !== f) : [...flags, f]); }}
        accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
        style={[styles.flag, { borderTopColor: line }]}>
        <AppText weight={on ? 'semibold' : 'regular'} color={on ? palette.danger : palette.nightNavy} style={{ flex: 1 }}>{label}</AppText>
        <View style={[styles.box, { borderColor: on ? palette.danger : highContrast ? '#000000' : palette.steelGrey, backgroundColor: on ? palette.danger : palette.white }]}>
          {on ? <Icon d={ICON.check} size={16} color={palette.white} strokeWidth={3} /> : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <Watermark size={wide ? 560 : 280} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space(8) }}>
        {header}
        <View style={[{ padding: 20, paddingTop: 16 }, wide ? styles.split : null]}>
          <View style={[wide ? styles.col : null, { gap: space(3) }]}>
            <View style={styles.findRow}>
              <View style={{ flex: 1 }}><Field label={t.find} value={q} onChange={setQ} onSubmit={find} /></View>
              <Pressable onPress={() => router.push('/(staff)/access-card' as never)} accessibilityRole="button" accessibilityLabel={t.scanId}
                style={[styles.scan, { borderColor: line, backgroundColor: palette.white }]}>
                <Icon d={ICON.scan} size={30} color={palette.nightNavy} />
              </Pressable>
            </View>
            <Button label={t.search} variant="secondary" onPress={find} disabled={q.trim().length < 2} />
            {hits && !hits.length ? <AppText>{t.noMatch}</AppText> : null}
            {hits?.length ? (
              <View accessibilityRole="radiogroup" style={{ gap: space(2) }}>
                {hits.map((p) => {
                  const on = patient?.id === p.id;
                  const meta = [p.gender, p.age != null ? `${p.age} ${t.years}` : null, p.phone ?? t.noPhone, p.medical_id].filter(Boolean).join(' · ');
                  return (
                    <Pressable key={p.id} onPress={() => setPatient(on ? null : p)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                      accessibilityLabel={`${p.full_name}, ${meta}${on ? `, ${t.selected}` : ''}`}
                      style={[styles.hit, { borderColor: on ? palette.techBlue : line, borderWidth: on ? 2 : 1, backgroundColor: palette.white }]}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText weight="semibold">{p.full_name}</AppText>
                        <AppText variant="caption" weight="regular" color={palette.slate}>{on ? `${t.selected} · ` : ''}{meta}</AppText>
                      </View>
                      {on ? <Icon d={ICON.check} size={22} color={palette.nightNavy} strokeWidth={2.2} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {!patient ? (
              <Card>
                <AppText variant="headline" accessibilityRole="header" style={{ marginBottom: space(2) }}>{t.newPatient}</AppText>
                <Field label={t.fullName} value={name} onChange={setName} />
                <Choices label={t.sex} value={sex} onChange={setSex} options={[{ value: 'female', label: t.female }, { value: 'male', label: t.male }]} />
                <Field label={t.age} value={age} onChange={setAge} numeric />
                <Field label={t.phone} value={phone} onChange={setPhone} />
              </Card>
            ) : null}
          </View>
          <View style={[wide ? styles.col : null, { gap: space(3) }]}>
            <Choices label={t.visitType} value={visit} onChange={(v) => setVisit(v.length ? v : visit)} options={types.map((v) => ({ value: v.code, label: `${v.prefix} · ${v.name}` }))} />
            {depts.length ? <Choices label={t.department} value={dept} onChange={setDept} options={depts.map((d) => ({ value: d.id, label: d.name }))} /> : null}
            <Field label={t.complaint} value={complaint} onChange={setComplaint} />
            <View style={[styles.signs, { borderColor: line, backgroundColor: palette.white }]}>
              <AppText variant="caption" weight="bold" color={palette.danger} accessibilityRole="header"
                style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, letterSpacing: 0.8, textTransform: 'uppercase' }}>{t.signs}</AppText>
              {RED_FLAGS.map(flagRow)}
            </View>
            {flags.length ? <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.signsWarn}</AppText> : null}
            {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
            <Button label={t.issue} onPress={issue} loading={busy} disabled={busy} variant={flags.length ? 'danger' : 'primary'} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  split: { flexDirection: 'row', gap: space(5) },
  col: { flex: 1 },
  band: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 18, gap: 4 },
  findRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space(2) },
  scan: { width: 50, height: 50, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: space(3) },
  hit: { minHeight: minTarget, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  signs: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  flag: { minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
