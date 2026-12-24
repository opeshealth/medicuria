/**
 * Reception: book an existing patient into a free slot (M01 exact lookup -> M01 identity proof for BOOK -> M02 redeem -> M02 book).
 * The services decide the identity match, assurance, second-person rule, slot availability and grants; nothing is assumed here.
 * Today's list, check-in and moving appointments stay on the clinic day screen. Registration is not offered.
 */
import React, { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, Icon, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Chip, Field, SectionTitle, useAnnounce } from '../../src/doctor/ui';
import { ApiError } from '../../src/api/client';
import { dayTime } from '../../src/clinic/text';
import { words } from '../../src/drawn/wire/reception/common';
import { afterSend, keyAfter, stepKey } from '../../src/drawn/wire/util';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { freeSlots, type FreeSlot } from '../../src/clinic/api';
import { activeResources, bookSlot, findPatient, issueBookingProof, redeemProof, type PatientMatch, type ResourceRow } from '../../src/reception/api';
import { usePatientNumbers } from '../../src/reception/numbers';
import { receptionError, useReceptionText } from '../../src/reception/text';

const DOB_RE = /^\d{4}-\d{2}-\d{2}$/;
const clockNow = () => Date.now();
const clinicName = (r: ResourceRow, lang: string) => (lang === 'fr' ? r.name_fr || r.name_en : r.name_en) || words(r.resource_code);
/** Only a clear refusal ends an identity check; after a lost answer the same key is sent again. */
const refused = (e: unknown) => e instanceof ApiError && afterSend(e.status) === 'refused';

export default function ReceptionBook() {
  const t = useReceptionText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const canBook = useCan(P.apptBook);
  const canSearch = useCan(P.patientSearch);
  const canProve = useCan(P.identityProofIssue);
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [matches, setMatches] = useState<PatientMatch[] | null>(null);
  const short = usePatientNumbers((matches ?? []).map((m) => m.patientId));
  const [patient, setPatient] = useState<PatientMatch | null>(null);
  const [proof, setProof] = useState<{ proofId: string; patientRef: string; assurance: string } | null>(null);
  const [resources, setResources] = useState<ResourceRow[] | null>(null);
  const [resource, setResource] = useState<ResourceRow | null>(null);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [booked, setBooked] = useState(false);
  const proofCmd = useRef<{ sig: string; key: string } | null>(null);
  const bookCmd = useRef<{ sig: string; key: string; unknown: boolean } | null>(null);

  const fail = (e: unknown) => { const m = receptionError(e, t.lang); setErr(m); announce(m); };
  const reset = () => { setMatches(null); setPatient(null); setProof(null); setResource(null); setSlots(null); setErr(null); setBooked(false); proofCmd.current = null; bookCmd.current = null; };

  const search = async () => {
    if (!name.trim() || !DOB_RE.test(dob)) { setErr(t.badInput); return; }
    reset(); setBusy(true);
    try { setMatches(await findPatient(name, dob)); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  // A failed read is said where the clinics would be, with a way to try again.
  const [clinicsErr, setClinicsErr] = useState<string | null>(null);
  const loadClinics = async () => {
    setResources(null); setClinicsErr(null);
    try { setResources(await activeResources()); } catch (e) { const m = receptionError(e, t.lang); setClinicsErr(m); announce(m); }
  };

  const prove = async (p: PatientMatch) => {
    const sig = JSON.stringify([p.patientId, name.trim(), dob]);
    if (proofCmd.current?.sig !== sig) proofCmd.current = { sig, key: idempotencyKey() };
    setBusy(true); setErr(null); announce(t.proving);
    try {
      const issued = await issueBookingProof(p.patientId, name, dob, proofCmd.current.key);
      const r = await redeemProof(issued.token, stepKey(proofCmd.current.key, 1));
      proofCmd.current = null;
      if (r.patientRef !== p.patientId) { setErr(receptionError(new ApiError(409, '', { error: 'patient_mismatch' }), t.lang)); return; }
      setProof({ proofId: r.proofId, patientRef: r.patientRef, assurance: issued.assurance });
      announce(t.proved + ((t as Record<string, string>)[issued.assurance] ?? issued.assurance));
      await loadClinics();
    } catch (e) { fail(e); if (refused(e)) proofCmd.current = null; } finally { setBusy(false); }
  };

  const chooseResource = async (r: ResourceRow) => {
    setResource(r); setSlots(null); setErr(null);
    try { setSlots(await freeSlots(r.id, clockNow())); } catch (e) { fail(e); setResource(null); }
  };

  const book = (s: FreeSlot) => {
    if (!proof || !resource) return;
    const sig = JSON.stringify([proof.proofId, s.slotId]);
    if (bookCmd.current?.sig !== sig) bookCmd.current = { sig, key: idempotencyKey(), unknown: false };
    const key = bookCmd.current.key;
    Alert.alert(t.book, `${t.patient} ${short(proof.patientRef)} · ${clinicName(resource, t.lang)} · ${dayTime(s.startsAt, t.lang)}`, [
      { text: t.back, style: 'cancel' },
      {
        text: t.confirm, onPress: () => {
          setBusy(true); setErr(null);
          bookSlot(proof.patientRef, proof.proofId, s.slotId, key)
            .then(() => { bookCmd.current = null; setBooked(true); announce(t.booked); })
            .catch((e) => {
              fail(e);
              // A booking that may have been made keeps its key and its time on the screen, so it can be sent again without a second one.
              const { keep, unknown } = keyAfter(e instanceof ApiError ? e.status : null, !!bookCmd.current?.unknown);
              if (keep && bookCmd.current) bookCmd.current = { ...bookCmd.current, unknown };
              else { bookCmd.current = null; setSlots((l) => l?.filter((x) => x.slotId !== s.slotId) ?? null); }
            })
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  if (!canBook || !canSearch || !canProve) {
    return <Screen><Stack.Screen options={{ title: t.title }} /><StateView kind="error" message={t.noGrant} /></Screen>;
  }

  return (
    <Screen avoidKeyboard>
      <Stack.Screen options={{ title: t.title }} />
      <View style={{ gap: space(4), paddingBottom: space(8) }}>
        {booked ? (
          <Card>
            <AppText accessibilityRole="alert" weight="semibold" color={palette.success}>{t.booked}</AppText>
            <Button label={t.again} variant="secondary" icon={<Icon name="plus" />} onPress={() => { setName(''); setDob(''); reset(); }} />
            <Button label={t.clinicDay} icon={<Icon name="calendar" />} onPress={() => router.push('/(staff)/clinic-day' as never)} />
          </Card>
        ) : null}

        {!booked ? (
          <Card>
            <SectionTitle>{t.find}</SectionTitle>
            <Field label={t.name} value={name} autoCorrect={false} autoComplete="off" maxLength={200} editable={!proof} onChangeText={(v) => { setName(v); setMatches(null); }} />
            <Field label={t.dob} value={dob} autoCorrect={false} keyboardType="numbers-and-punctuation" maxLength={10} editable={!proof} onChangeText={(v) => { setDob(v.trim()); setMatches(null); }} />
            {proof ? <RowAction label={t.change} icon="edit" onPress={reset} />
              : <Button label={busy && !matches ? t.searching : t.search} icon={<Icon name="search" />} disabled={busy} loading={busy && !matches} onPress={() => void search()} />}
          </Card>
        ) : null}

        {err ? <StateView kind="error" message={err} /> : null}

        {!booked && matches && !proof ? (
          <Card>
            {matches.length === 0 ? <StateView kind="empty" message={t.noMatch} /> : matches.map((m) => (
              <ListRow key={m.patientId} title={`${t.patient} ${short(m.patientId)}`}
                values={[{ label: t.identity, value: (t as Record<string, string>)[`status_${m.identityStatus}`] ?? m.identityStatus }]}
                actions={patient?.patientId === m.patientId ? undefined : <RowAction label={t.pick} icon="profile" onPress={() => { setPatient(m); setErr(null); }} />}>
                {patient?.patientId === m.patientId ? (
                  <View style={{ gap: space(2) }}>
                    <AppText>{t.checkNote}</AppText>
                    <Button label={busy ? t.proving : t.confirmId} icon={<Icon name="shieldCheck" />} disabled={busy} loading={busy} onPress={() => void prove(m)} />
                  </View>
                ) : null}
              </ListRow>
            ))}
          </Card>
        ) : null}

        {!booked && proof ? (
          <Card>
            <AppText weight="semibold">{`${t.patient} ${short(proof.patientRef)} · ${t.proved}${(t as Record<string, string>)[proof.assurance] ?? proof.assurance}`}</AppText>
            <SectionTitle>{t.clinic}</SectionTitle>
            {clinicsErr ? <StateView kind="error" message={clinicsErr} onRetry={() => void loadClinics()} retryLabel={t.retry} /> : !resources ? <StateView kind="loading" message={t.loadingClinics} />
              : resources.length === 0 ? <StateView kind="empty" message={t.noClinics} />
              : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {resources.map((r) => <Chip key={r.id} label={clinicName(r, t.lang)} selected={resource?.id === r.id} onPress={() => void chooseResource(r)} />)}
              </View>}
            {resource ? (
              <>
                <SectionTitle>{t.slots}</SectionTitle>
                {!slots ? <StateView kind="loading" message={t.loadingSlots} />
                  : slots.length === 0 ? <StateView kind="empty" message={t.noSlots} />
                  : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                    {slots.map((s) => <Chip key={s.slotId} label={dayTime(s.startsAt, t.lang)} selected={false} onPress={() => (busy ? undefined : book(s))} />)}
                  </View>}
              </>
            ) : null}
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
