/**
 * Maintenance (M23, operations-core). Fault report = FACILITY_REQUEST (building faults: category from the hospital list, location);
 * equipment fault = WORK_ORDER naming the asset. Steps and grants are those of domain/ModuleCatalog.java; the server re-checks every grant,
 * refuses closing or verifying your own work (two-person rule) and requires independently issued inspection evidence where listed.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { createItem, fieldText, listItems, REF, settingCodes, transitionItem, type CodeEntry, type OpsItem } from '../../src/stores/ops';
import { Chips, errorText, Field, NoticeView, useSender, useWords } from '../../src/stores/kit';
import { ItemSteps, type StepDef } from '../../src/stores/steps';
import { hospitalInstant, showDateTime } from '../../src/drawn/wire/util';

const W = {
  title: { en: 'Maintenance', fr: 'Maintenance' },
  noAccess: { en: 'Your job does not include maintenance work.', fr: 'Votre poste ne comprend pas la maintenance.' },
  tabFaults: { en: 'Fault reports', fr: 'Signalements' },
  tabWork: { en: 'Equipment work orders', fr: 'Ordres de travail équipement' },
  reportFault: { en: 'Report a building fault', fr: 'Signaler une panne du bâtiment' },
  reportEquipment: { en: 'Report an equipment fault', fr: 'Signaler une panne d’équipement' },
  what: { en: 'What is wrong (short title)', fr: 'Problème (titre court)' },
  category: { en: 'Category', fr: 'Catégorie' },
  location: { en: 'Location code (ward, room)', fr: 'Code du lieu (service, salle)' },
  severity: { en: 'Severity', fr: 'Gravité' },
  details: { en: 'Details (optional)', fr: 'Détails (facultatif)' },
  equipment: { en: 'Equipment', fr: 'Équipement' },
  noAssets: { en: 'No equipment registered. Ask biomedical engineering to register it.', fr: 'Aucun équipement enregistré. Demandez au génie biomédical de l’enregistrer.' },
  send: { en: 'Send report', fr: 'Envoyer le signalement' },
  sent: { en: 'Report sent.', fr: 'Signalement envoyé.' },
  noFaults: { en: 'No fault reports.', fr: 'Aucun signalement.' },
  noWork: { en: 'No equipment work orders.', fr: 'Aucun ordre de travail.' },
  noCategories: { en: 'The hospital category list could not be loaded.', fr: 'La liste des catégories n’a pas pu être chargée.' },
  LOW: { en: 'Low', fr: 'Faible' }, MEDIUM: { en: 'Medium', fr: 'Moyenne' }, HIGH: { en: 'High', fr: 'Élevée' }, CRITICAL: { en: 'Critical', fr: 'Critique' },
  triage: { en: 'Triage', fr: 'Trier' }, assign: { en: 'Assign technician', fr: 'Affecter un technicien' }, resolve: { en: 'Mark resolved', fr: 'Marquer résolu' },
  closeReq: { en: 'Close (check done)', fr: 'Clôturer (contrôle fait)' }, reopen: { en: 'Reopen', fr: 'Rouvrir' }, cancelReq: { en: 'Cancel report', fr: 'Annuler le signalement' },
  openWork: { en: 'Open work order', fr: 'Ouvrir l’ordre de travail' }, complete: { en: 'Mark work done', fr: 'Marquer le travail fait' },
  verify: { en: 'Verify and return to service', fr: 'Vérifier et remettre en service' },
  technician: { en: 'Technician staff code', fr: 'Code du technicien' }, resolution: { en: 'What was done', fr: 'Travail effectué' },
  dueAt: { en: 'Due date (dd/mm/yyyy)', fr: 'Échéance (jj/mm/aaaa)' }, due: { en: 'Due', fr: 'Échéance' },
  badDate: { en: 'Write the due date as dd/mm/yyyy, for example 31/01/2027.', fr: 'Écrivez l’échéance en jj/mm/aaaa, par exemple 31/01/2027.' },
  inspection: { en: 'Inspection record reference', fr: 'Référence du contrôle' }, inspectionHint: { en: 'Issued by the inspector; the server checks it.', fr: 'Délivrée par l’inspecteur ; le serveur la vérifie.' },
  workRef: { en: 'Work order reference', fr: 'Référence de l’ordre de travail' },
  stepDone: { en: 'Step recorded.', fr: 'Étape enregistrée.' },
  status: { en: 'Status', fr: 'Statut' }, asset: { en: 'Asset', fr: 'Équipement' }, assigned: { en: 'Technician', fr: 'Technicien' },
  FACILITY_REQUESTED: { en: 'Reported', fr: 'Signalé' }, FACILITY_TRIAGED: { en: 'Triaged', fr: 'Trié' }, FACILITY_ASSIGNED: { en: 'Assigned', fr: 'Affecté' },
  FACILITY_RESOLVED: { en: 'Resolved', fr: 'Résolu' }, FACILITY_CLOSED: { en: 'Closed', fr: 'Clôturé' }, FACILITY_CANCELLED: { en: 'Cancelled', fr: 'Annulé' },
  WORK_DRAFT: { en: 'Reported', fr: 'Signalé' }, WORK_OPEN: { en: 'Open', fr: 'Ouvert' }, WORK_ASSIGNED: { en: 'Assigned', fr: 'Affecté' },
  WORK_COMPLETE_PENDING_VERIFICATION: { en: 'Done, to verify', fr: 'Fait, à vérifier' }, WORK_HELD: { en: 'Waiting for parts', fr: 'En attente de pièces' }, WORK_ESCALATED: { en: 'Needs help', fr: 'Aide demandée' }, WORK_VERIFIED: { en: 'Verified', fr: 'Vérifié' },
};
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
type Tab = 'faults' | 'work';

export default function Maintenance() {
  const t = useWords(W);
  const word = (k: string) => (W as Record<string, { en: string; fr: string }>)[k]?.[t.lang] ?? k;
  const canRead = useCan(P.maintRead);
  const canCreate = useCan(P.maintCreate);
  const canWork = useCan(P.maintWork);
  const canVerify = useCan(P.maintVerify);
  const [tab, setTab] = useState<Tab>('faults');
  const [items, setItems] = useState<OpsItem[] | null>(null);
  const [cats, setCats] = useState<CodeEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const set = (k: string, v: string) => setForm((f) => ({ ...(f ?? {}), [k]: v }));

  const load = useCallback(async () => {
    try { setItems(await listItems('M23', 100)); setError(null); } catch (e) { setError(errorText(t.lang, e)); }
    settingCodes('M23', 'facility_categories').then(setCats, () => setCats([]));
  }, [t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canRead) load();
  }, [load, canRead]);
  const { send, busy, notice, setNotice } = useSender(t.lang, load);

  if (!canRead) return <Screen><StateView kind="empty" message={t.title} detail={t.noAccess} /></Screen>;
  const faults = (items ?? []).filter((x) => x.recordType === 'FACILITY_REQUEST');
  const work = (items ?? []).filter((x) => x.recordType === 'WORK_ORDER');
  const assets = (items ?? []).filter((x) => x.recordType === 'ASSET' && x.status !== 'RETIRED');
  const assetName = (id: string) => { const a = (items ?? []).find((x) => x.id === id); return a ? `${fieldText(a, 'title')} ${fieldText(a, 'serial')}`.trim() : t.none; };

  const facilitySteps: StepDef[] = [
    { action: 'TRIAGE_REQUEST', from: ['FACILITY_REQUESTED'], label: t.triage, icon: 'filter', allowed: canWork, keep: ['requestCategory', 'locationRef'], ok: t.stepDone },
    { action: 'ASSIGN_REQUEST', from: ['FACILITY_TRIAGED'], label: t.assign, icon: 'users', allowed: canWork, inputs: [{ key: 'technicianRef', label: t.technician }], ok: t.stepDone },
    { action: 'RESOLVE_REQUEST', from: ['FACILITY_ASSIGNED'], label: t.resolve, icon: 'tick', allowed: canWork, inputs: [{ key: 'description', label: t.resolution, free: true }], ok: t.stepDone },
    { action: 'CLOSE_REQUEST', from: ['FACILITY_RESOLVED'], label: t.closeReq, icon: 'shieldCheck', allowed: canWork, ok: t.stepDone },
    { action: 'REOPEN_REQUEST', from: ['FACILITY_RESOLVED'], label: t.reopen, icon: 'refresh', allowed: canWork, ok: t.stepDone },
    { action: 'CANCEL_REQUEST', from: ['FACILITY_REQUESTED', 'FACILITY_TRIAGED'], label: t.cancelReq, icon: 'close', tone: 'danger', allowed: canWork, ok: t.stepDone },
  ];
  const workSteps: StepDef[] = [
    { action: 'OPEN_WORK', from: ['WORK_DRAFT'], label: t.openWork, icon: 'clipboard', allowed: canWork, keep: ['assetRef'], inputs: [{ key: 'dueAt', label: t.dueAt }], ok: t.stepDone },
    { action: 'ASSIGN_WORK', from: ['WORK_OPEN'], label: t.assign, icon: 'users', allowed: canWork, inputs: [{ key: 'technicianRef', label: t.technician }], ok: t.stepDone },
    { action: 'COMPLETE_WORK', from: ['WORK_ASSIGNED'], label: t.complete, icon: 'tick', allowed: canWork, inputs: [{ key: 'inspectionRef', label: t.inspection, hint: t.inspectionHint }], ok: t.stepDone },
    { action: 'VERIFY_WORK', from: ['WORK_COMPLETE_PENDING_VERIFICATION'], label: t.verify, icon: 'shieldCheck', allowed: canVerify, inputs: [{ key: 'workOrderRef', label: t.workRef }], ok: t.stepDone },
  ];
  const catName = (code: string) => { const c = cats?.find((x) => x.code === code); return c ? (t.lang === 'fr' ? c.fr : c.en) : code; };
  const run = (item: OpsItem, s: StepDef, typed: Record<string, unknown>) => {
    let fields = typed;
    if (s.action === 'OPEN_WORK') {
      // The service keeps a moment, not a day (OperationsDomainEffects.time): end of the working day, as on the drawn page.
      const dueAt = hospitalInstant(String(typed.dueAt ?? ''), '17:00');
      if (!dueAt) { setNotice({ kind: 'problem', text: t.badDate }); return; }
      fields = { ...typed, dueAt };
    }
    send(`${item.id}|${item.version}|${s.action}|${JSON.stringify(fields)}`, (k) => transitionItem('M23', item, s.action, fields, k), s.ok);
  };

  const submit = () => {
    const f = form ?? {};
    const title = f.title?.trim() ?? '';
    if (!title || !f.severity) { setNotice({ kind: 'problem', text: t.required }); return; }
    const fields: Record<string, unknown> = { title, severity: f.severity };
    if (f.details?.trim()) fields.description = f.details.trim();
    if (tab === 'faults') {
      const loc = f.location?.trim() ?? '';
      if (!f.category || !loc) { setNotice({ kind: 'problem', text: t.required }); return; }
      if (!REF.test(loc)) { setNotice({ kind: 'problem', text: t.badRef }); return; }
      Object.assign(fields, { requestCategory: f.category, locationRef: loc });
    } else {
      if (!f.asset) { setNotice({ kind: 'problem', text: t.required }); return; }
      fields.assetRef = f.asset;
    }
    const type = tab === 'faults' ? 'FACILITY_REQUEST' : 'WORK_ORDER';
    send(`new|${type}|${JSON.stringify(fields)}`, (k) => createItem('M23', type, fields, k), t.sent, () => setForm(null));
  };

  const list = tab === 'faults' ? faults : work;
  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <RowAction label={t.tabFaults} icon="alert" tone={tab === 'faults' ? 'primary' : 'secondary'} onPress={() => { setTab('faults'); setForm(null); setNotice(null); }} />
          <RowAction label={t.tabWork} icon="settings" tone={tab === 'work' ? 'primary' : 'secondary'} onPress={() => { setTab('work'); setForm(null); setNotice(null); }} />
        </View>
        {canCreate ? <RowAction label={tab === 'faults' ? t.reportFault : t.reportEquipment} icon="plus" tone={form ? 'primary' : 'secondary'} onPress={() => { setForm(form ? null : {}); setNotice(null); }} /> : null}
        {form ? (
          <View style={{ gap: space(2) }}>
            <Field label={t.what} value={form.title ?? ''} onChangeText={(v) => set('title', v)} />
            {tab === 'faults' ? (
              <>
                <AppText variant="secondary" weight="medium">{t.category}</AppText>
                {cats && cats.length ? <Chips words={Object.fromEntries(cats.map((c) => [c.code, t.lang === 'fr' ? c.fr : c.en]))} value={form.category ?? ''} onChange={(v) => set('category', v)} />
                  : cats ? <StateView kind="error" message={t.noCategories} /> : <StateView kind="loading" message={t.loading} />}
                <Field label={t.location} value={form.location ?? ''} onChangeText={(v) => set('location', v)} autoCapitalize="characters" />
              </>
            ) : (
              <>
                <AppText variant="secondary" weight="medium">{t.equipment}</AppText>
                {assets.length ? <Chips words={Object.fromEntries(assets.map((a) => [a.id, assetName(a.id)]))} value={form.asset ?? ''} onChange={(v) => set('asset', v)} />
                  : <StateView kind="empty" message={t.noAssets} />}
              </>
            )}
            <AppText variant="secondary" weight="medium">{t.severity}</AppText>
            <Chips words={Object.fromEntries(SEVERITIES.map((s) => [s, word(s)]))} value={form.severity ?? ''} onChange={(v) => set('severity', v)} />
            <Field label={t.details} value={form.details ?? ''} onChangeText={(v) => set('details', v)} multiline />
            <NoticeView notice={notice} />
            <Button label={t.send} onPress={submit} loading={busy} disabled={busy} />
          </View>
        ) : <NoticeView notice={notice} />}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !items ? <StateView kind="loading" message={t.loading} /> : null}
        {items && list.length === 0 ? <StateView kind="empty" message={tab === 'faults' ? t.noFaults : t.noWork} /> : null}
        {list.map((x) => {
          const sev = fieldText(x, 'severity');
          return (
            <ListRow key={x.id} title={fieldText(x, 'title')}
              subtitle={tab === 'faults' ? `${catName(fieldText(x, 'requestCategory'))} · ${fieldText(x, 'locationRef')}` : `${t.asset}: ${assetName(fieldText(x, 'assetRef'))}`}
              leading={<Badge tone={x.status.endsWith('CLOSED') || x.status.endsWith('VERIFIED') ? 'success' : x.status.endsWith('CANCELLED') ? 'neutral' : 'primary'} label={word(x.status)} />}
              values={[
                ...(sev ? [{ label: t.severity, value: word(sev), tone: (sev === 'CRITICAL' || sev === 'HIGH' ? 'danger' : 'normal') as 'danger' | 'normal' }] : []),
                ...(fieldText(x, 'technicianRef') ? [{ label: t.assigned, value: fieldText(x, 'technicianRef') }] : []),
                ...(fieldText(x, 'dueAt') ? [{ label: t.due, value: showDateTime(fieldText(x, 'dueAt'), t.lang) }] : []),
              ]}>
              <ItemSteps item={x} steps={tab === 'faults' ? facilitySteps : workSteps} busy={busy} notice={notice} run={run} words={t} />
            </ListRow>
          );
        })}
      </View>
    </Screen>
  );
}
