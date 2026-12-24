/** AdminSetup design: everything the facility is made of, managed from one dark console.
 *  Tabs: Departments · Rooms · Visit types · Prices · Insurance · Ops (kiosk devices + backups). */
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit, usePoll } from '../../src/g7/kit';
import { codeWord, oneSend } from '../../src/admin/api';
import { failText, when } from '../../src/admin/ui';
import { useSession } from '../../src/shell';
import {
  LAB_DEPARTMENTS, PRICE_KINDS, PAYER_TYPES,
  addScheme, createDepartment, createLabTest, createPayer, createPrice, createRoom, createVisitType,
  deletePrice, getBackups, getDepartmentsAdmin, getKioskDevices, getLabTests, getOutbox, getPayers, getPriceList, getRoomsAdmin,
  getVisitTypesAdmin, importLabTests, kioskTestPrint, retryOutbox, runBackupNow, signOffPrices, updateDepartment, updateLabTest,
  updatePayer, updatePrice, updateRoom, updateVisitType, deleteLabTest,
  type ConsultPoint, type Dept, type KioskDeviceRow, type LabTestRow, type OutboxMessageRow, type PayerRow, type PriceRow, type VisitTypeRow,
} from '../../src/g8/adminApi';
import { USE_MOCKS } from '../../src/g8/api';
import { NotInMedicuria } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';

const S = {
  en: {
    eyebrow: 'Configuration', title: 'Facility setup', tabs: { depts: 'Departments', rooms: 'Rooms', types: 'Visit types', prices: 'Prices', ins: 'Insurance', lab: 'Lab tests', ops: 'Ops' },
    empty: 'None yet.', add: 'Add', name: 'Name', code: 'Code', door: 'Door', active: 'Active', inactive: 'Inactive',
    kind: 'Kind', charge: 'Charge', charges: { per_visit: 'Per visit', per_day: 'Per day', once: 'Once' } as Record<string, string>,
    payer: 'Payer', type: 'Type', scheme: 'Scheme name', saved: 'Saved.', saving: 'Saving…', error: 'That did not work. Try again.',
    prefix: 'Ticket letters (e.g. G, PA) — shown on patient tickets',
    labEmpty: 'No tests yet. Paste a catalogue below or add one manually.',
    labCode: 'Test code (e.g. HB, PALUD)', labDept: 'Department', labImport: 'Paste rows: CODE;Name;department;price',
    labImportRun: 'Import', labImported: (c: number, u: number, sk: number) => `Imported ${c} new, updated ${u}${sk ? `, ${sk} skipped` : ''}.`,
    labNoPrice: 'No price', imaging: 'imaging', lab: 'lab',
    signOffHint: 'Seeded prices still show default amounts. Check each amount against your official price list, then sign off.',
    signOffAll: 'Sign off all reviewed prices', signOffOne: 'Sign off this price', signOffDone: 'Prices signed off.', signOffNone: 'Nothing was signed off: another person must sign off the prices you proposed.',
    labAdded: 'Test added.',
    devices: 'Kiosk devices', testPrint: 'Test print', printed: 'Test page queued.', backupNow: 'Run backup now', backing: 'Backing up…',
    backupDone: (f: string | null) => (f ? `Backup saved: ${f}` : 'Backup finished.'),
    lastBackups: 'Recent backups', noBackups: 'No backups yet.',
    outboxTitle: 'Integration outbox', outboxEmpty: 'No outbound events yet.',
    outboxRetry: 'Retry', outboxRetried: 'Message is queued again.',
    deactivate: 'Deactivate', reactivate: 'Reactivate', cancel: 'Cancel', stopFor: 'It will no longer be offered at the hospital.', priceHint: 'Amount in XAF, no separators.',
    webOnly: 'New entries need a second approver and are added on the Medicuria web configuration page.',
  },
  fr: {
    eyebrow: 'Configuration', title: 'Configuration de l’établissement', tabs: { depts: 'Services', rooms: 'Salles', types: 'Types de visite', prices: 'Tarifs', ins: 'Assurance', lab: 'Examens', ops: 'Ops' },
    empty: 'Aucun pour l’instant.', add: 'Ajouter', name: 'Nom', code: 'Code', door: 'Porte', active: 'Actif', inactive: 'Inactif',
    kind: 'Genre', charge: 'Facturation', charges: { per_visit: 'Par visite', per_day: 'Par jour', once: 'Une fois' } as Record<string, string>,
    payer: 'Assureur', type: 'Type', scheme: 'Nom de la formule', saved: 'Enregistré.', saving: 'Enregistrement…', error: 'Cela n’a pas abouti. Réessayez.',
    prefix: 'Lettre du ticket (ex. G, PA) — visible sur les tickets patients',
    labEmpty: 'Aucun examen. Collez un catalogue ci-dessous ou ajoutez-en un.',
    labCode: 'Code de l’examen (ex. HB, PALUD)', labDept: 'Service', labImport: 'Collez : CODE;Nom;service;prix',
    labImportRun: 'Importer', labImported: (c: number, u: number, sk: number) => `${c} nouveaux, ${u} mis à jour${sk ? `, ${sk} ignorés` : ''}.`,
    labNoPrice: 'Sans prix', imaging: 'imagerie', lab: 'labo',
    signOffHint: 'Les tarifs semés affichent encore les montants par défaut. Vérifiez chaque montant puis validez.',
    signOffAll: 'Valider tous les tarifs', signOffOne: 'Valider ce tarif', signOffDone: 'Tarifs validés.', signOffNone: 'Rien n’a été validé : une autre personne doit valider les tarifs que vous avez proposés.',
    labAdded: 'Examen ajouté.',
    devices: 'Bornes', testPrint: 'Page de test', printed: 'Page de test en file.', backupNow: 'Sauvegarder maintenant', backing: 'Sauvegarde…',
    backupDone: (f: string | null) => (f ? `Sauvegarde : ${f}` : 'Sauvegarde terminée.'),
    lastBackups: 'Sauvegardes récentes', noBackups: 'Aucune sauvegarde.',
    outboxTitle: 'Messages sortants', outboxEmpty: 'Aucun événement sortant.',
    outboxRetry: 'Réessayer', outboxRetried: 'Message remis en file.',
    deactivate: 'Désactiver', reactivate: 'Réactiver', cancel: 'Annuler', stopFor: 'Il ne sera plus proposé à l’hôpital.', priceHint: 'Montant en XAF, sans séparateur.',
    webOnly: 'Les nouvelles entrées demandent un second approbateur et s’ajoutent sur la page de configuration web de Medicuria.',
  },
};

/** Where an outbound message stands (programmes-core outbox_messages.state), in words. */
const OUTBOX_STATE: Record<string, [string, string]> = {
  committed_local: ['ready to send', 'à envoyer'], queued: ['waiting', 'en attente'], transmitting: ['being sent', 'en cours d’envoi'], retry_scheduled: ['will be sent again', 'à renvoyer'], unknown: ['no answer yet', 'sans réponse'],
  received: ['received', 'reçu'], applied: ['accepted', 'accepté'], rejected: ['refused', 'refusé'], quarantined: ['set aside to check', 'mis de côté à vérifier'], reconciled: ['settled', 'régularisé'],
};
const outboxWord = (state: string, lang: 'en' | 'fr') => OUTBOX_STATE[state]?.[lang === 'fr' ? 1 : 0] ?? codeWord(state, lang);

type TabKey = 'depts' | 'rooms' | 'types' | 'prices' | 'ins' | 'lab' | 'ops';

export default function AdminSetup() {
  const { language } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en';
  const s = S[lang];
  const k = useKit(true);
  const session = useSession();
  const [tab, setTab] = useState<TabKey>('rooms');

  const [depts, setDepts] = useState<Dept[] | null>(null);
  const [rooms, setRooms] = useState<ConsultPoint[] | null>(null);
  const [types, setTypes] = useState<VisitTypeRow[] | null>(null);
  const [prices, setPrices] = useState<PriceRow[] | null>(null);
  const [payers, setPayers] = useState<PayerRow[] | null>(null);
  const [devices, setDevices] = useState<KioskDeviceRow[]>([]);
  const [labTests, setLabTests] = useState<LabTestRow[] | null>(null);
  const [outbox, setOutbox] = useState<{ counts: Record<string, number>; recent: OutboxMessageRow[] } | null>(null);
  const [backups, setBackups] = useState<import('../../src/g8/adminApi').BackupFile[] | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [send] = useState(oneSend);
  const [draft, setDraft] = useState('');
  const [draft2, setDraft2] = useState('');
  const [draft3, setDraft3] = useState('');
  const [draftKind, setDraftKind] = useState<string>(PRICE_KINDS[0]);
  const [draftImport, setDraftImport] = useState('');
  const [importResult, setImportResult] = useState<{ created: number; updated: number; skipped: Record<string, string> } | null>(null);

  const load = useCallback(async () => {
    try {
      // Each part loads on its own: parts Medicuria has no server function for yet stay hidden instead of blocking the rest.
      const res = await Promise.allSettled([
        getDepartmentsAdmin(), getRoomsAdmin(), getVisitTypesAdmin(), getPriceList(), getPayers(), getKioskDevices(), getBackups(), getLabTests(), getOutbox(),
      ] as const);
      const v = <T,>(x: PromiseSettledResult<T>): T | undefined => (x.status === 'fulfilled' ? x.value : undefined);
      const [d, r, ty, pr, pa, dev, bk, lt, ob] = res;
      setDepts(v(d) ?? null); setRooms(v(r) ?? null); setTypes(v(ty) ?? null); setPrices(v(pr) ?? null); setPayers(v(pa) ?? null);
      setDevices(v(dev) ?? []); setBackups(v(bk) ?? null); setLabTests(v(lt) ?? null); setOutbox(v(ob) ?? null);
      const failed = res.find((x): x is PromiseRejectedResult => x.status === 'rejected' && !(x.reason instanceof NotInMedicuria));
      if (failed) throw failed.reason;
      setError(null);
    } catch (e) { setError(failText(e, lang)); }
  }, [lang]);
  usePoll(load, 120_000);

  /** `entry` names the change: the same change sent again after a lost answer keeps its key and is recorded once. */
  async function run(entry: string, fn: (key: string) => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError(null); setFlash(null);
    let said: unknown;
    try {
      if (!(await send(entry, async (key) => { said = await fn(key); }))) return;
      await load(); setDraft(''); setDraft2(''); setDraft3(''); setFlash(typeof said === 'string' && said ? said : s.saved);
    } catch (e) { await load(); setError(failText(e, lang)); } finally { setBusy(false); }
  }
  /** A tap on a line changes what the hospital offers: it is asked first. */
  const confirm = (name: string, off: boolean, go: () => void) => Alert.alert(`${off ? s.deactivate : s.reactivate}: ${name}`, off ? s.stopFor : undefined, [
    { text: s.cancel, style: 'cancel' }, { text: off ? s.deactivate : s.reactivate, style: off ? 'destructive' : 'default', onPress: go },
  ]);

  const canReadPayers = useCan(P.claimsRead);
  const canAddPayer = useCan(P.payerConfigure);
  const canSetPayerStatus = useCan(P.payerActivate);
  const allTabs: { key: TabKey; label: string }[] = [
    { key: 'rooms', label: s.tabs.rooms }, { key: 'depts', label: s.tabs.depts }, { key: 'types', label: s.tabs.types },
    { key: 'prices', label: s.tabs.prices }, { key: 'ins', label: s.tabs.ins }, { key: 'lab', label: s.tabs.lab }, { key: 'ops', label: s.tabs.ops },
  ];
  // Live: only the parts with a Medicuria server function (rooms are read-only; insurers via insurance-core).
  const canManageRooms = useCan(P.consultManage) || USE_MOCKS;
  const canReadDepts = useCan(P.staffRead);
  const canAddDept = useCan(P.staffManage) || USE_MOCKS;
  const canReadPrices = useCan(P.billingRead);
  const canApprovePrices = useCan(P.billingConfigApprove) || USE_MOCKS;
  const canReadLab = useCan(P.labRead);
  const canRetireLab = useCan(P.labConfigReview) || USE_MOCKS;
  const canReadBackups = useCan(P.backupRead);
  const canReadOutbox = useCan(P.outboxRead);
  // Live: only parts with a Medicuria server function, and only for people who may read them. Visit types have no server function.
  const liveTab: Record<TabKey, boolean> = {
    rooms: true, depts: canReadDepts, types: false, prices: canReadPrices, ins: canReadPayers, lab: canReadLab, ops: canReadBackups || canReadOutbox,
  };
  const tabs = USE_MOCKS ? allTabs : allTabs.filter((t) => liveTab[t.key]);

  const listCard = (children: React.ReactNode) => (
    <View style={{ backgroundColor: k.hc ? colors.white : k.panel, borderRadius: 20, overflow: 'hidden', borderWidth: k.hc ? 2 : 1, borderColor: k.border }}>{children}</View>
  );
  const row = (node: React.ReactNode, key: string | number, first: boolean, onPress?: () => void) => (
    <Pressable key={String(key)} accessibilityRole={onPress ? 'button' : 'text'} onPress={onPress} disabled={busy || !onPress}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space(2), paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: first ? 0 : 1, borderTopColor: k.hc ? colors.ink : k.border, opacity: pressed ? 0.75 : 1 }]}>
      {node}
    </Pressable>
  );
  const stateText = (on: boolean) => <AppText variant="caption" weight="semibold" color={on ? k.text : k.muted}>{on ? s.active : s.inactive}</AppText>;

  return (
    <KScreen dark label={s.title}>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: typeScale.caption }}>{s.eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title }}>{s.title}</AppText>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 4, borderRadius: 14, backgroundColor: k.hc ? colors.white : k.panel, borderWidth: k.hc ? 2 : 0, borderColor: colors.ink, gap: 2 }}>
        {tabs.map((t) => (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: tab === t.key }} accessibilityLabel={t.label}
            onPress={() => setTab(t.key)}
            style={{ minHeight: minTarget, paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center', backgroundColor: tab === t.key ? (k.hc ? colors.ink : k.primary) : 'transparent' }}>
            <AppText variant="secondary" weight="semibold" color={tab === t.key ? (k.hc ? colors.white : k.onPrimary) : k.muted} style={{ fontSize: typeScale.caption }}>{t.label}</AppText>
          </Pressable>
        ))}
      </View>

      {error ? <KMessage k={k} text={error} error /> : null}
      {flash ? <KMessage k={k} text={flash} /> : null}

      {/* ROOMS: consult points */}
      {tab === 'rooms' ? listCard(
        <>
          {(rooms ?? []).map((r, i) => row(
            <>
              <AppText weight="semibold" color={k.text} style={{ flex: 1, flexShrink: 1 }}>{r.name}</AppText>
              {r.door ? <AppText variant="caption" color={k.soft}>{s.door} {r.door}</AppText> : null}
              {stateText(r.is_active !== false)}
            </>, r.id, i === 0,
            canManageRooms ? () => confirm(r.name, r.is_active !== false, () => void run(`room:${r.id}:${r.is_active === false}`, async (key) => { await updateRoom(r.id, { is_active: r.is_active === false, current: r }, key); return ''; })) : undefined,
          ))}
          {(rooms ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {canManageRooms ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border }}>
            <KField k={k} label={s.name} value={draft} onChangeText={setDraft} />
            <KButton k={k} label={`${s.add} · ${s.name}`} disabled={busy || !draft.trim()} loading={busy}
              onPress={() => run(`new-room:${draft.trim()}`, async (key) => { await createRoom({ name: draft.trim() }, key); return s.saved; })} />
          </View> : null}
        </>,
      ) : null}

      {/* DEPARTMENTS */}
      {tab === 'depts' ? listCard(
        <>
          {(depts ?? []).map((d, i) => row(
            <>
              <AppText weight="semibold" color={k.text} style={{ flex: 1 }}>{d.name}</AppText>
              {stateText(d.is_active !== false)}
            </>, d.id, i === 0,
            USE_MOCKS ? () => run(`department:${d.id}`, async () => { await updateDepartment(d.id, { is_active: d.is_active === false }); return ''; }) : undefined,
          ))}
          {(depts ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {canAddDept ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border }}>
            <KField k={k} label={s.name} value={draft} onChangeText={setDraft} />
            <KButton k={k} label={`${s.add} · ${s.name}`} disabled={busy || !draft.trim()} loading={busy}
              onPress={() => run(`new-department:${draft.trim()}`, async (key) => { await createDepartment(draft.trim(), key); return s.saved; })} />
          </View> : null}
        </>,
      ) : null}

      {/* VISIT TYPES */}
      {tab === 'types' ? listCard(
        <>
          {(types ?? []).map((v, i) => row(
            <>
              <AppText variant="caption" weight="bold" color={k.accent} style={{ fontVariant: ['tabular-nums'] }}>{v.prefix ?? v.code}</AppText>
              <AppText weight="semibold" color={k.text} style={{ flex: 1 }}>{v.name}</AppText>
              {stateText(v.is_active !== false)}
            </>, v.id, i === 0,
            () => run(`type:${v.id}`, async () => { await updateVisitType(v.id, { is_active: v.is_active === false }); return ''; }),
          ))}
          {(types ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border, gap: space(2) }}>
            <KField k={k} label={s.prefix} value={draft} onChangeText={(v) => setDraft(v.toUpperCase().replace(/[^A-HJ-NP-Z]/g, '').slice(0, 2))} />
            <KField k={k} label={s.name} value={draft2} onChangeText={setDraft2} />
            <KButton k={k} label={s.add} disabled={busy || !draft.trim() || !draft2.trim()} loading={busy}
              onPress={() => run(`new-type:${draft}`, async () => { await createVisitType(draft.trim(), draft2.trim()); return s.saved; })} />
          </View>
        </>,
      ) : null}

      {/* PRICES — sign-off: seed rows show "review?" until an admin approves the amount */}
      {tab === 'prices' ? listCard(
        <>
          {canApprovePrices && (prices ?? []).some((p) => p.is_active && p.reviewed === false) && !k.hc ? (
            <View style={{ padding: 12, gap: space(1.5) }}>
              <KMessage k={k} text={s.signOffHint} />
              <KButton k={k} label={`${s.signOffAll} (${(prices ?? []).filter((p) => p.is_active && p.reviewed === false).length})`} disabled={busy}
                onPress={() => run('sign-off-all', async (key) => { const r = await signOffPrices(true, undefined, key); return (r.signed_off ?? 0) > 0 ? s.signOffDone : s.signOffNone; })} />
            </View>
          ) : null}
          {(prices ?? []).map((p, i) => row(
            <>
              <View style={{ flex: 1, flexShrink: 1 }}>
                <AppText weight="semibold" color={k.text} numberOfLines={1}>{p.name}</AppText>
                <AppText variant="caption" color={k.soft}>{p.kind}</AppText>
              </View>
              <AppText weight="bold" color={k.text}>{p.amount > 0 ? `${(p.amount / 100).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-GB')} XAF` : '—'}</AppText>
              {canApprovePrices && p.is_active && !p.reviewed && !p.proposed_by_me ? (
                <Pressable accessibilityRole="button" accessibilityLabel={s.signOffOne} onPress={() => run(`sign-off:${p.id}`, async (key) => { await signOffPrices(false, p.id, key); return s.saved; })}
                  disabled={busy} style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, borderWidth: 1.5, borderColor: k.accent }}>
                  <AppText variant="caption" weight="bold" color={k.text}>✓</AppText>
                </Pressable>
              ) : null}
              {stateText(p.is_active)}
            </>, p.id, i === 0,
            USE_MOCKS
              ? (p.is_active
                ? () => run(`price-off:${p.id}`, async (key) => { const r = await deletePrice(p.id, key); return r.note || s.saved; })
                : () => run(`price-on:${p.id}`, async () => { await updatePrice(p.id, { is_active: true }); return s.saved; }))
              : canApprovePrices && p.status === 'ACTIVE' ? () => confirm(p.name, true, () => void run(`price-off:${p.id}`, async (key) => { await deletePrice(p.id, key); return s.saved; })) : undefined,
          ))}
          {(prices ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {USE_MOCKS ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border, gap: space(2) }}>
            <KField k={k} label={s.name} value={draft} onChangeText={setDraft} />
            <KField k={k} label={s.priceHint} value={draft2} onChangeText={(v) => setDraft2(v.replace(/[^\d]/g, ''))} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
              {PRICE_KINDS.map((kind) => {
                const on = draftKind === kind;
                return (
                  <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={kind}
                    onPress={() => setDraftKind(kind)}
                    style={{ minHeight: minTarget, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? (k.hc ? colors.ink : k.accent) : k.p.slate, backgroundColor: on && !k.hc ? k.panel2 : 'transparent' }}>
                    <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={on ? (k.hc ? colors.ink : k.text) : k.soft}>{kind.replace(/_/g, ' ')}</AppText>
                  </Pressable>
                );
              })}
            </View>
            <KButton k={k} label={`${s.add} · ${s.saved}`} disabled={busy || !draft.trim() || !draft2.trim()} loading={busy}
              onPress={() => run(`new-price:${draft}`, async () => { const item = await createPrice({ name: draft.trim(), kind: draftKind, amount: draft2.trim(), charge: 'per_visit' }); setDraftKind(item.kind); return s.saved; })} />
          </View> : <AppText variant="caption" color={k.soft} style={{ padding: 14 }}>{s.webOnly}</AppText>}
        </>,
      ) : null}

      {/* INSURANCE */}
      {tab === 'ins' ? listCard(
        <>
          {(payers ?? []).map((p, i) => row(
            <>
              <View style={{ flex: 1, flexShrink: 1 }}>
                <AppText weight="semibold" color={k.text}>{p.name}</AppText>
                {p.schemes?.length ? <AppText variant="caption" color={k.soft}>{p.schemes.map((x) => x.name).join(' · ')}</AppText> : null}
              </View>
              {stateText(p.is_active !== false)}
            </>, p.id, i === 0,
            USE_MOCKS || (canSetPayerStatus && p.version !== undefined)
              ? () => confirm(p.name, p.is_active !== false, () => void run(`payer:${p.id}:${p.is_active === false}`, async (key) => { await updatePayer(p.id, { is_active: p.is_active === false, version: p.version, name: p.name }, key); return ''; }))
              : undefined,
          ))}
          {(payers ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {USE_MOCKS || canAddPayer ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border, gap: space(2) }}>
            <KField k={k} label={s.payer} value={draft} onChangeText={setDraft} />
            {USE_MOCKS ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
              {PAYER_TYPES.map((ty) => {
                const on = draftKind === ty;
                return (
                  <Pressable key={ty} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={ty}
                    onPress={() => setDraftKind(ty)}
                    style={{ minHeight: minTarget, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? (k.hc ? colors.ink : k.accent) : k.p.slate, backgroundColor: on && !k.hc ? k.panel2 : 'transparent' }}>
                    <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={on ? (k.hc ? colors.ink : k.text) : k.soft}>{ty}</AppText>
                  </Pressable>
                );
              })}
            </View> : null}
            <KButton k={k} label={s.add} disabled={busy || !draft.trim()} loading={busy}
              onPress={() => run(`new-payer:${draft.trim()}`, async (key) => { const payer = await createPayer({ name: draft.trim(), type: draftKind }, key); if (draft2.trim()) await addScheme(payer.id, { code: draft2.trim().toUpperCase(), name: draft2.trim() }); return s.saved; })} />
          </View> : null}
        </>,
      ) : null}

      {/* LAB CATALOGUE: tests + paste import */}
      {tab === 'lab' ? (
        <>
          {listCard(
            <>
              {(labTests ?? []).map((t, i) => row(
                <>
                  <View style={{ flex: 1, flexShrink: 1 }}>
                    <AppText weight="semibold" color={k.text} numberOfLines={1}>{t.name}</AppText>
                    <AppText variant="caption" color={k.soft}>{t.department} · {t.kind === 'imaging' ? s.imaging : s.lab} · {t.code}</AppText>
                  </View>
                  <AppText weight="bold" color={k.text}>{t.price && t.price.amount > 0 ? `${(t.price.amount / 100).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-GB')}` : s.labNoPrice}</AppText>
                  {stateText(t.is_active)}
                </>, t.id, i === 0,
                USE_MOCKS
                  ? (t.is_active
                    ? () => run(`lab-off:${t.id}`, async (key) => { const r = await deleteLabTest(t.id, key); return r.note || s.saved; })
                    : () => run(`lab-on:${t.id}`, async () => { await updateLabTest(t.id, { is_active: true }); return s.saved; }))
                  : canRetireLab && t.is_active ? () => confirm(t.name, true, () => void run(`lab-off:${t.id}`, async (key) => { await deleteLabTest(t.id, key); return s.saved; })) : undefined,
              ))}
              {(labTests ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.labEmpty}</AppText> : null}
              {USE_MOCKS ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border, gap: space(2) }}>
                <KField k={k} label={s.labCode} value={draft} onChangeText={(v) => setDraft(v.toUpperCase().replace(/[^A-Z0-9_\-]/g, ''))} />
                <KField k={k} label={s.name} value={draft2} onChangeText={setDraft2} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
                  {LAB_DEPARTMENTS.map((dep) => {
                    const on = draftKind === dep;
                    return (
                      <Pressable key={dep} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={dep}
                        onPress={() => setDraftKind(dep)}
                        style={{ minHeight: minTarget, paddingHorizontal: 10, borderRadius: 12, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? (k.hc ? colors.ink : k.accent) : k.p.slate, backgroundColor: on && !k.hc ? k.panel2 : 'transparent' }}>
                        <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={on ? (k.hc ? colors.ink : k.text) : k.soft}>{dep}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <KField k={k} label={s.priceHint} value={draft3} onChangeText={(v) => setDraft3(v.replace(/[^\d]/g, ''))} />
                <KButton k={k} label={s.add} disabled={busy || !draft.trim() || !draft2.trim() || !draft3.trim()}
                  onPress={() => run(`new-lab:${draft}`, async () => { await createLabTest({ code: draft.trim(), name: draft2.trim(), department: draftKind, price_amount: draft3.trim() }); return s.labAdded; })} />
              </View> : <AppText variant="caption" color={k.soft} style={{ padding: 14 }}>{s.webOnly}</AppText>}
            </>,
          )}
          {USE_MOCKS ? listCard(
            <View style={{ padding: 14, gap: space(2) }}>
              <AppText variant="headline" accessibilityRole="header" color={k.text}>{s.labImportRun}</AppText>
              <AppText variant="caption" color={k.soft}>{s.labImport}</AppText>
              <TextInput
                value={draftImport}
                onChangeText={setDraftImport}
                multiline
                accessibilityLabel={s.labImport}
                placeholder={'HB;Haemoglobin;haematology;1000\nPALUD;RDT / TDR paludisme;parasitology;500'}
                placeholderTextColor={k.muted}
                style={{ minHeight: 90, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: k.hc ? colors.ink : k.p.slate, color: k.text, fontVariant: ['tabular-nums'], textAlignVertical: 'top', backgroundColor: k.hc ? colors.white : k.p.nightNavy }} />
              <KButton k={k} label={s.labImportRun} disabled={busy || !draftImport.trim()} loading={busy}
                onPress={() => run('lab-import', async () => {
                  const lines = draftImport.split('\n').map((l) => l.trim()).filter(Boolean);
                  const r = await importLabTests(lines);
                  setImportResult(r);
                  setDraftImport('');
                  return s.labImported(r.created, r.updated, Object.keys(r.skipped || {}).length);
                })} />
              {importResult ? (
                <AppText variant="caption" color={k.soft} style={{ fontVariant: ['tabular-nums'] }}>
                  {Object.entries(importResult.skipped || {}).map(([l, why]) => `${l}: ${why}`).join('\n') || ''}
                </AppText>
              ) : null}
            </View>,
          ) : null}
        </>
      ) : null}

      {/* OPS: kiosk devices + backup */}
      {tab === 'ops' ? (
        <>
          {USE_MOCKS || canReadBackups ? listCard(
            <>
              <View style={{ padding: 14, gap: space(2) }}>
                {USE_MOCKS ? <KButton k={k} label={busy ? s.backing : s.backupNow} loading={busy} disabled={busy}
                  onPress={() => run('backup', async () => { const r = await runBackupNow(); return s.backupDone(r.file); })} /> : null}
                <AppText variant="caption" weight="bold" color={k.muted} style={{ letterSpacing: 0.6, textTransform: 'uppercase', marginTop: space(1) }}>{s.lastBackups}</AppText>
                {(backups ?? []).slice(0, 3).map((b) => (
                  <AppText key={b.file} variant="caption" color={k.soft} style={{ fontVariant: ['tabular-nums'] }}>{b.modified_at ? when(b.modified_at) : b.file} · {(b.bytes / 1024).toFixed(0)} {lang === 'fr' ? 'Ko' : 'KB'}</AppText>
                ))}
                {(backups ?? []).length === 0 ? <AppText variant="caption" color={k.muted}>{s.noBackups}</AppText> : null}
              </View>
            </>,
          ) : null}
          {USE_MOCKS || canReadOutbox ? listCard(
            <View style={{ padding: 14, gap: space(1.5) }}>
              <AppText variant="headline" accessibilityRole="header" color={k.text}>{s.outboxTitle}</AppText>
              <AppText variant="caption" color={k.soft}>
                {Object.entries(outbox?.counts ?? {}).length === 0
                  ? s.outboxEmpty
                  : Object.entries(outbox!.counts).filter(([, n]) => n > 0).map(([st, n]) => `${n} ${outboxWord(st, lang)}`).join(' · ')}
              </AppText>
              {(outbox?.recent ?? []).slice(0, 8).map((m) => (
                <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
                  <AppText variant="caption" color={k.soft} style={{ fontVariant: ['tabular-nums'], flex: 1, flexShrink: 1 }} numberOfLines={1}>{codeWord(m.event_type, lang)}</AppText>
                  <AppText variant="caption" weight="bold" color={m.status === 'dead' ? k.p.danger : k.soft}>{outboxWord(m.status, lang)}</AppText>
                  {USE_MOCKS && m.status === 'dead' ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`${s.outboxRetry} ${m.event_type}`} disabled={busy}
                      onPress={() => run(`outbox:${m.id}`, async () => { await retryOutbox(m.id); return s.outboxRetried; })}
                      style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? colors.ink : k.accent }}>
                      <AppText variant="caption" weight="bold" color={k.hc ? colors.ink : k.text}>{s.outboxRetry}</AppText>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>,
          ) : null}
          {USE_MOCKS ? listCard(
            <>
              <View style={{ padding: 14 }}><AppText variant="headline" accessibilityRole="header" color={k.text}>{s.devices}</AppText></View>
              {devices.length === 0 ? <AppText color={k.muted} style={{ paddingHorizontal: 18, paddingBottom: 14 }}>{s.empty}</AppText> : null}
              {devices.map((d, i) => row(
                <>
                  <AppText weight="semibold" color={k.text} style={{ flex: 1 }}>{d.name}</AppText>
                  <AppText variant="caption" color={k.soft}>{d.status ?? '—'}</AppText>
                  <Pressable accessibilityRole="button" accessibilityLabel={s.testPrint} disabled={busy}
                    onPress={() => run(`print:${d.id}`, async () => { const ok = await kioskTestPrint(d.id); return ok ? s.printed : s.error; })}
                    style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? colors.ink : k.p.slate }}>
                    <AppText weight="semibold" color={k.text}>{s.testPrint}</AppText>
                  </Pressable>
                </>, d.id, i === 0,
              ))}
            </>,
          ) : null}
        </>
      ) : null}
    </KScreen>
  );
}
