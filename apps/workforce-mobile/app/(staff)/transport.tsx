/**
 * Ambulance and transport trips (M25 TRIP items, operations-core). Request -> ASSIGN (available vehicle and driver; the server checks the
 * vehicle/driver qualification evidence) -> DISPATCH -> ARRIVE -> HANDOVER (handover proof) -> COMPLETE; CANCEL while not yet arrived.
 * The assigned driver accepts or declines a dispatched trip (dispatch-response). Every grant and proof is re-checked by the server.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { createItem, fieldText, listItems, REF, transitionItem, type OpsItem } from '../../src/stores/ops';
import { Chips, errorText, Field, NoticeView, useSender, useWords } from '../../src/stores/kit';
import { ItemSteps, type StepDef } from '../../src/stores/steps';
import { availableVehicles, board, driverDirectory, driverMatches, respond, type BoardRow, type Driver, type Vehicle } from '../../src/transport/api';

const W = {
  title: { en: 'Transport', fr: 'Transport' },
  noAccess: { en: 'Your job does not include transport.', fr: 'Votre poste ne comprend pas le transport.' },
  request: { en: 'Request a trip', fr: 'Demander un trajet' },
  what: { en: 'Purpose (short title)', fr: 'Motif (titre court)' },
  origin: { en: 'From (place code)', fr: 'Départ (code du lieu)' },
  destination: { en: 'To (place code)', fr: 'Arrivée (code du lieu)' },
  priority: { en: 'Priority', fr: 'Priorité' },
  ROUTINE: { en: 'Routine', fr: 'Normale' }, URGENT: { en: 'Urgent', fr: 'Urgente' }, EMERGENCY: { en: 'Emergency', fr: 'Urgence vitale' },
  neededAt: { en: 'Needed at (YYYY-MM-DD HH:MM, optional)', fr: 'Pour le (AAAA-MM-JJ HH:MM, facultatif)' },
  details: { en: 'Details (optional, no patient names)', fr: 'Détails (facultatif, sans nom de patient)' },
  send: { en: 'Send request', fr: 'Envoyer la demande' },
  sent: { en: 'Trip requested.', fr: 'Trajet demandé.' },
  noTrips: { en: 'No trips.', fr: 'Aucun trajet.' },
  assign: { en: 'Assign trip', fr: 'Affecter le trajet' },
  vehicle: { en: 'Vehicle', fr: 'Véhicule' },
  noVehicles: { en: 'No vehicle is available.', fr: 'Aucun véhicule disponible.' },
  driver: { en: 'Driver (type a name)', fr: 'Chauffeur (tapez un nom)' },
  noDriver: { en: 'Nobody with this name can sign in. Check the spelling, or ask human resources to link their account.', fr: 'Personne de ce nom ne peut se connecter. Vérifiez l’orthographe ou demandez aux ressources humaines de relier son compte.' },
  assigned: { en: 'Vehicle and driver assigned.', fr: 'Véhicule et chauffeur affectés.' },
  dispatch: { en: 'Dispatch', fr: 'Lancer' }, arrive: { en: 'Arrived', fr: 'Arrivé' }, handover: { en: 'Record handover', fr: 'Enregistrer la remise' },
  complete: { en: 'Complete trip', fr: 'Terminer le trajet' }, cancelTrip: { en: 'Cancel trip', fr: 'Annuler le trajet' },
  handoverRef: { en: 'Handover proof reference', fr: 'Référence de la preuve de remise' }, handoverHint: { en: 'Issued by the receiving team; the server checks it.', fr: 'Délivrée par l’équipe qui reçoit ; le serveur la vérifie.' },
  unfitWhy: { en: 'Emergency: why it leaves anyway (your name is kept with it)', fr: 'Urgence : pourquoi il part quand même (votre nom est gardé avec)' },
  stepDone: { en: 'Step recorded.', fr: 'Étape enregistrée.' },
  accept: { en: 'Accept trip', fr: 'Accepter le trajet' }, decline: { en: 'Decline trip', fr: 'Refuser le trajet' },
  reason: { en: 'Reason for declining (5 to 200 characters)', fr: 'Motif du refus (5 à 200 caractères)' },
  answered: { en: 'Answer recorded.', fr: 'Réponse enregistrée.' },
  driverAnswer: { en: 'Driver', fr: 'Chauffeur' }, ACCEPTED: { en: 'Accepted', fr: 'Accepté' }, REJECTED: { en: 'Declined', fr: 'Refusé' },
  route: { en: 'Route', fr: 'Trajet' },
  REQUESTED: { en: 'Requested', fr: 'Demandé' }, ASSIGNED: { en: 'Assigned', fr: 'Affecté' }, DISPATCHED: { en: 'On the way', fr: 'En route' },
  ARRIVED: { en: 'Arrived', fr: 'Arrivé' }, HANDED_OVER: { en: 'Handed over', fr: 'Remis' }, COMPLETED: { en: 'Completed', fr: 'Terminé' },
  CANCELLED: { en: 'Cancelled', fr: 'Annulé' }, ESCALATED: { en: 'Escalated', fr: 'Escaladé' },
};
const PRIORITIES = ['ROUTINE', 'URGENT', 'EMERGENCY'] as const;
const WHEN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

export default function Transport() {
  const t = useWords(W);
  const word = (k: string) => (W as Record<string, { en: string; fr: string }>)[k]?.[t.lang] ?? k;
  const can = {
    read: useCan(P.transportRead), create: useCan(P.transportCreate), assign: useCan(P.transportAssign), dispatch: useCan(P.transportDispatch),
    arrive: useCan(P.transportArrive), handover: useCan(P.transportHandover), complete: useCan(P.transportComplete), cancel: useCan(P.transportCancel),
    respond: useCan(P.transportRespond),
  };
  const [trips, setTrips] = useState<OpsItem[] | null>(null);
  const [boardRows, setBoardRows] = useState<Map<string, BoardRow>>(new Map());
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [vehiclesProblem, setVehiclesProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [declineFor, setDeclineFor] = useState<string | null>(null);
  const [a, setA] = useState<{ vehicle: string; driver: string; reason: string }>({ vehicle: '', driver: '', reason: '' });
  const [people, setPeople] = useState<Driver[] | null>(null);
  const [peopleProblem, setPeopleProblem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const set = (k: string, v: string) => setForm((f) => ({ ...(f ?? {}), [k]: v }));

  const load = useCallback(async () => {
    try {
      const items = await listItems('M25', 100);
      setTrips(items.filter((x) => x.recordType === 'TRIP')); setError(null);
    } catch (e) { setError(errorText(t.lang, e)); }
    board().then((b) => setBoardRows(new Map(b.trips.map((r) => [r.trip_id, r]))), () => setBoardRows(new Map()));
    availableVehicles().then((v) => { setVehicles(v); setVehiclesProblem(null); }, (e) => setVehiclesProblem(errorText(t.lang, e)));
  }, [t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (can.read) load();
  }, [load, can.read]);
  const { send, busy, notice, setNotice } = useSender(t.lang, load);
  /** The directory is read only when a trip is being assigned. */
  const loadPeople = () => driverDirectory().then((p) => { setPeople(p); setPeopleProblem(null); }, (e) => setPeopleProblem(errorText(t.lang, e)));
  const found = driverMatches(people ?? [], name);

  if (!can.read) return <Screen><StateView kind="empty" message={t.title} detail={t.noAccess} /></Screen>;

  const steps: StepDef[] = [
    { action: 'DISPATCH', from: ['ASSIGNED'], label: t.dispatch, icon: 'send', allowed: can.dispatch, keep: ['vehicleRef', 'driverRef', 'originRef', 'destinationRef'], ok: t.stepDone,
      after: { codes: ['vehicle_out_of_service_reason', 'vehicle_fault_open_reason', 'vehicle_check_required_reason'], key: 'vehicleOverrideReason', label: t.unfitWhy } },
    { action: 'ARRIVE', from: ['DISPATCHED'], label: t.arrive, icon: 'mapPin', allowed: can.arrive, ok: t.stepDone },
    { action: 'HANDOVER', from: ['ARRIVED'], label: t.handover, icon: 'users', allowed: can.handover, inputs: [{ key: 'handoverRef', label: t.handoverRef, hint: t.handoverHint }], ok: t.stepDone },
    { action: 'COMPLETE', from: ['HANDED_OVER'], label: t.complete, icon: 'tick', allowed: can.complete, ok: t.stepDone },
    { action: 'CANCEL', from: ['REQUESTED', 'ASSIGNED', 'DISPATCHED'], label: t.cancelTrip, icon: 'close', tone: 'danger', allowed: can.cancel, ok: t.stepDone },
  ];
  const run = (item: OpsItem, s: StepDef, fields: Record<string, unknown>) =>
    send(`${item.id}|${item.version}|${s.action}|${JSON.stringify(fields)}`, (k) => transitionItem('M25', item, s.action, fields, k), s.ok);

  const submit = () => {
    const f = form ?? {};
    const title = f.title?.trim() ?? '', from = f.origin?.trim() ?? '', to = f.destination?.trim() ?? '';
    if (!title || !from || !to || !f.priority) { setNotice({ kind: 'problem', text: t.required }); return; }
    if (!REF.test(from) || !REF.test(to)) { setNotice({ kind: 'problem', text: t.badRef }); return; }
    const when = f.neededAt?.trim() ?? '';
    if (when && !WHEN.test(when)) { setNotice({ kind: 'problem', text: t.neededAt }); return; }
    const fields: Record<string, unknown> = { title, originRef: from, destinationRef: to, requestPriority: f.priority };
    if (when) fields.neededAt = when.replace(' ', 'T');
    if (f.details?.trim()) fields.description = f.details.trim();
    send(`new|${JSON.stringify(fields)}`, (k) => createItem('M25', 'TRIP', fields, k), t.sent, () => setForm(null));
  };
  const doAssign = (item: OpsItem) => {
    if (!a.vehicle || !a.driver) { setNotice({ kind: 'problem', text: t.required }); return; }
    const fields = { vehicleRef: a.vehicle, driverRef: a.driver, originRef: fieldText(item, 'originRef'), destinationRef: fieldText(item, 'destinationRef') };
    send(`${item.id}|${item.version}|ASSIGN|${JSON.stringify(fields)}`, (k) => transitionItem('M25', item, 'ASSIGN', fields, k), t.assigned, () => setAssignFor(null));
  };
  const answer = (item: OpsItem, accept: boolean) => {
    const reason = a.reason.trim();
    if (!accept && (reason.length < 5 || reason.length > 200)) { setNotice({ kind: 'problem', text: t.reason }); return; }
    send(`resp|${item.id}|${accept}|${reason}`, (k) => respond(item.id, accept, accept ? null : reason, k), t.answered, () => setDeclineFor(null));
  };

  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {can.create ? <RowAction label={t.request} icon="plus" tone={form ? 'primary' : 'secondary'} onPress={() => { setForm(form ? null : {}); setNotice(null); }} /> : null}
        {form ? (
          <View style={{ gap: space(2) }}>
            <Field label={t.what} value={form.title ?? ''} onChangeText={(v) => set('title', v)} />
            <Field label={t.origin} value={form.origin ?? ''} onChangeText={(v) => set('origin', v)} autoCapitalize="characters" />
            <Field label={t.destination} value={form.destination ?? ''} onChangeText={(v) => set('destination', v)} autoCapitalize="characters" />
            <AppText variant="secondary" weight="medium">{t.priority}</AppText>
            <Chips words={Object.fromEntries(PRIORITIES.map((p) => [p, word(p)]))} value={form.priority ?? ''} onChange={(v) => set('priority', v)} />
            <Field label={t.neededAt} value={form.neededAt ?? ''} onChangeText={(v) => set('neededAt', v)} />
            <Field label={t.details} value={form.details ?? ''} onChangeText={(v) => set('details', v)} multiline />
            <NoticeView notice={notice} />
            <Button label={t.send} onPress={submit} loading={busy} disabled={busy} />
          </View>
        ) : null}
        {!form && !assignFor && !declineFor ? <NoticeView notice={notice} /> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !trips ? <StateView kind="loading" message={t.loading} /> : null}
        {trips && trips.length === 0 ? <StateView kind="empty" message={t.noTrips} /> : null}
        {(trips ?? []).map((x) => {
          const b = boardRows.get(x.id);
          const pr = fieldText(x, 'requestPriority');
          return (
            <ListRow key={x.id} title={fieldText(x, 'title')} subtitle={`${t.route}: ${fieldText(x, 'originRef') || t.none} → ${fieldText(x, 'destinationRef') || t.none}`}
              leading={<Badge tone={x.status === 'COMPLETED' ? 'success' : x.status === 'CANCELLED' ? 'neutral' : 'primary'} label={word(x.status)} />}
              values={[
                ...(pr ? [{ label: t.priority, value: word(pr), tone: (pr === 'EMERGENCY' ? 'danger' : pr === 'URGENT' ? 'warning' : 'normal') as 'danger' | 'warning' | 'normal' }] : []),
                ...(fieldText(x, 'vehicleRef') ? [{ label: t.vehicle, value: vehicles?.find((v) => v.vehicle_id === fieldText(x, 'vehicleRef'))?.plate ?? fieldText(x, 'vehicleRef') }] : []),
                ...(b?.driver_response ? [{ label: t.driverAnswer, value: word(b.driver_response), tone: (b.driver_response === 'REJECTED' ? 'danger' : 'success') as 'danger' | 'success' }] : []),
              ]}>
              <View style={{ gap: space(2) }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {x.status === 'REQUESTED' && can.assign ? <RowAction label={t.assign} icon="users" tone={assignFor === x.id ? 'primary' : 'secondary'} onPress={() => { setAssignFor(assignFor === x.id ? null : x.id); setA({ vehicle: '', driver: '', reason: '' }); setName(''); setNotice(null); if (!people) loadPeople(); }} /> : null}
                  {x.status === 'DISPATCHED' && can.respond && !b?.driver_response ? (
                    <>
                      <RowAction label={t.accept} icon="tick" disabled={busy} onPress={() => answer(x, true)} />
                      <RowAction label={t.decline} icon="close" tone={declineFor === x.id ? 'primary' : 'danger'} onPress={() => { setDeclineFor(declineFor === x.id ? null : x.id); setA((s) => ({ ...s, reason: '' })); }} />
                    </>
                  ) : null}
                </View>
                {assignFor === x.id ? (
                  <View style={{ gap: space(2) }}>
                    <AppText variant="secondary" weight="medium">{t.vehicle}</AppText>
                    {vehiclesProblem ? <StateView kind="error" message={vehiclesProblem} onRetry={load} retryLabel={t.retry} /> : !vehicles ? <StateView kind="loading" message={t.loading} /> : vehicles.length ? <Chips words={Object.fromEntries(vehicles.map((v) => [v.vehicle_id, `${v.plate ?? v.vehicle_id} ${v.vehicle_type ?? ''}`.trim()]))} value={a.vehicle} onChange={(v) => setA((s) => ({ ...s, vehicle: v }))} />
                      : <StateView kind="empty" message={t.noVehicles} />}
                    <Field label={t.driver} value={name} onChangeText={(v) => { setName(v); setA((s) => ({ ...s, driver: '' })); }} autoCapitalize="words" />
                    {peopleProblem ? <StateView kind="error" message={peopleProblem} onRetry={loadPeople} retryLabel={t.retry} /> : null}
                    {found.length ? <Chips words={Object.fromEntries(found.map((p) => [String(p.userRef), [p.displayName, p.role].filter(Boolean).join(' · ')]))} value={a.driver} onChange={(v) => setA((s) => ({ ...s, driver: v }))} />
                      : people && name.trim().length > 1 ? <AppText variant="caption">{t.noDriver}</AppText> : null}
                    <NoticeView notice={notice} />
                    <Button label={t.assign} onPress={() => doAssign(x)} loading={busy} disabled={busy} />
                  </View>
                ) : null}
                {declineFor === x.id ? (
                  <View style={{ gap: space(2) }}>
                    <Field label={t.reason} value={a.reason} onChangeText={(v) => setA((s) => ({ ...s, reason: v }))} multiline />
                    <NoticeView notice={notice} />
                    <Button variant="danger" label={t.decline} onPress={() => answer(x, false)} loading={busy} disabled={busy} />
                  </View>
                ) : null}
                <ItemSteps item={x} steps={steps} busy={busy} notice={notice} run={run} words={t} />
              </View>
            </ListRow>
          );
        })}
      </View>
    </Screen>
  );
}
