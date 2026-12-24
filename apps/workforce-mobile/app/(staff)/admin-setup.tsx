/** AdminSetup design: everything the facility is made of, managed from one dark console.
 *  Tabs: Departments · Rooms · Visit types · Prices · Insurance · Ops (kiosk devices + backups). */
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit, usePoll } from '../../src/console/kit';
import { codeWord, oneSend } from '../../src/admin/api';
import { failText, when } from '../../src/admin/ui';
import { addScheme, createDepartment, createPayer, createRoom, createVisitType, deletePrice, getBackups, getDepartmentsAdmin, getLabTests, getOutbox, getPayers, getPriceList, getRoomsAdmin, getVisitTypesAdmin, signOffPrices, updatePayer, updateRoom, updateVisitType, deleteLabTest, type ConsultPoint, type Dept, type LabTestRow, type OutboxMessageRow, type PayerRow, type PriceRow, type VisitTypeRow } from '../../src/doctor/adminApi';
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
            labNoPrice: 'No price', imaging: 'imaging', lab: 'lab',
    signOffHint: 'Seeded prices still show default amounts. Check each amount against your official price list, then sign off.',
    signOffAll: 'Approve all', signOffOne: 'Sign off this price', signOffDone: 'Prices signed off.', signOffNone: 'Nothing was signed off: another person must sign off the prices you proposed.',
    devices: 'Kiosk devices', printed: 'Test page queued.',     lastBackups: 'Recent backups', noBackups: 'No backups yet.',
    outboxTitle: 'Integration outbox', outboxEmpty: 'No outbound events yet.',
        deactivate: 'Deactivate', reactivate: 'Reactivate', cancel: 'Cancel', stopFor: 'It will no longer be offered at the hospital.',
    webOnly: 'New entries need a second approver and are added on the Medicuria web configuration page.',
  },
  fr: {
    eyebrow: 'Configuration', title: 'Configuration de l’établissement', tabs: { depts: 'Services', rooms: 'Salles', types: 'Types de visite', prices: 'Tarifs', ins: 'Assurance', lab: 'Examens', ops: 'Ops' },
    empty: 'Aucun pour l’instant.', add: 'Ajouter', name: 'Nom', code: 'Code', door: 'Porte', active: 'Actif', inactive: 'Inactif',
    kind: 'Genre', charge: 'Facturation', charges: { per_visit: 'Par visite', per_day: 'Par jour', once: 'Une fois' } as Record<string, string>,
    payer: 'Assureur', type: 'Type', scheme: 'Nom de la formule', saved: 'Enregistré.', saving: 'Enregistrement…', error: 'Cela n’a pas abouti. Réessayez.',
    prefix: 'Lettre du ticket (ex. G, PA) — visible sur les tickets patients',
    labEmpty: 'Aucun examen. Collez un catalogue ci-dessous ou ajoutez-en un.',
            labNoPrice: 'Sans prix', imaging: 'imagerie', lab: 'labo',
    signOffHint: 'Les tarifs semés affichent encore les montants par défaut. Vérifiez chaque montant puis validez.',
    signOffAll: 'Tout valider', signOffOne: 'Valider ce tarif', signOffDone: 'Tarifs validés.', signOffNone: 'Rien n’a été validé : une autre personne doit valider les tarifs que vous avez proposés.',
    devices: 'Bornes', printed: 'Page de test en file.',     lastBackups: 'Sauvegardes récentes', noBackups: 'Aucune sauvegarde.',
    outboxTitle: 'Messages sortants', outboxEmpty: 'Aucun événement sortant.',
        deactivate: 'Désactiver', reactivate: 'Réactiver', cancel: 'Annuler', stopFor: 'Il ne sera plus proposé à l’hôpital.',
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
  const [tab, setTab] = useState<TabKey>('rooms');

  const [depts, setDepts] = useState<Dept[] | null>(null);
  const [rooms, setRooms] = useState<ConsultPoint[] | null>(null);
  const [types, setTypes] = useState<VisitTypeRow[] | null>(null);
  const [prices, setPrices] = useState<PriceRow[] | null>(null);
  const [payers, setPayers] = useState<PayerRow[] | null>(null);
  const [labTests, setLabTests] = useState<LabTestRow[] | null>(null);
  const [outbox, setOutbox] = useState<{ counts: Record<string, number>; recent: OutboxMessageRow[] } | null>(null);
  const [backups, setBackups] = useState<import('../../src/doctor/adminApi').BackupFile[] | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [send] = useState(oneSend);
  const [draft, setDraft] = useState('');
  const [draft2, setDraft2] = useState('');

  const load = useCallback(async () => {
    try {
      // Each part loads on its own: parts Medicuria has no server function for yet stay hidden instead of blocking the rest.
      const res = await Promise.allSettled([
        getDepartmentsAdmin(), getRoomsAdmin(), getVisitTypesAdmin(), getPriceList(), getPayers(), getBackups(), getLabTests(), getOutbox(),
      ] as const);
      const v = <T,>(x: PromiseSettledResult<T>): T | undefined => (x.status === 'fulfilled' ? x.value : undefined);
      const [d, r, ty, pr, pa, bk, lt, ob] = res;
      setDepts(v(d) ?? null); setRooms(v(r) ?? null); setTypes(v(ty) ?? null); setPrices(v(pr) ?? null); setPayers(v(pa) ?? null);
      setBackups(v(bk) ?? null); setLabTests(v(lt) ?? null); setOutbox(v(ob) ?? null);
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
      await load(); setDraft(''); setDraft2(''); setFlash(typeof said === 'string' && said ? said : s.saved);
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
  const canManageRooms = useCan(P.consultManage);
  const canReadDepts = useCan(P.staffRead);
  const canAddDept = useCan(P.staffManage);
  const canReadPrices = useCan(P.billingRead);
  const canApprovePrices = useCan(P.billingConfigApprove);
  const canReadLab = useCan(P.labRead);
  const canRetireLab = useCan(P.labConfigReview);
  const canReadBackups = useCan(P.backupRead);
  const canReadOutbox = useCan(P.outboxRead);
  // Live: only parts with a Medicuria server function, and only for people who may read them. Visit types have no server function.
  const liveTab: Record<TabKey, boolean> = {
    rooms: true, depts: canReadDepts, types: false, prices: canReadPrices, ins: canReadPayers, lab: canReadLab, ops: canReadBackups || canReadOutbox,
  };
  const tabs = allTabs.filter((t) => liveTab[t.key]);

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
            undefined,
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
            canApprovePrices && p.status === 'ACTIVE' ? () => confirm(p.name, true, () => void run(`price-off:${p.id}`, async (key) => { await deletePrice(p.id, key); return s.saved; })) : undefined,
          ))}
          {(prices ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {<AppText variant="caption" color={k.soft} style={{ padding: 14 }}>{s.webOnly}</AppText>}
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
            (canSetPayerStatus && p.version !== undefined)
              ? () => confirm(p.name, p.is_active !== false, () => void run(`payer:${p.id}:${p.is_active === false}`, async (key) => { await updatePayer(p.id, { is_active: p.is_active === false, version: p.version, name: p.name }, key); return ''; }))
              : undefined,
          ))}
          {(payers ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {canAddPayer ? <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: k.hc ? colors.ink : k.border, gap: space(2) }}>
            <KField k={k} label={s.payer} value={draft} onChangeText={setDraft} />
            <KButton k={k} label={s.add} disabled={busy || !draft.trim()} loading={busy}
              onPress={() => run(`new-payer:${draft.trim()}`, async (key) => { const payer = await createPayer({ name: draft.trim() }, key); if (draft2.trim()) await addScheme(payer.id, { code: draft2.trim().toUpperCase(), name: draft2.trim() }); return s.saved; })} />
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
                canRetireLab && t.is_active ? () => confirm(t.name, true, () => void run(`lab-off:${t.id}`, async (key) => { await deleteLabTest(t.id, key); return s.saved; })) : undefined,
              ))}
              {(labTests ?? []).length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.labEmpty}</AppText> : null}
              {<AppText variant="caption" color={k.soft} style={{ padding: 14 }}>{s.webOnly}</AppText>}
            </>,
          )}
        </>
      ) : null}

      {/* OPS: kiosk devices + backup */}
      {tab === 'ops' ? (
        <>
          {canReadBackups ? listCard(
            <>
              <View style={{ padding: 14, gap: space(2) }}>
                <AppText variant="caption" weight="bold" color={k.muted} style={{ letterSpacing: 0.6, textTransform: 'uppercase', marginTop: space(1) }}>{s.lastBackups}</AppText>
                {(backups ?? []).slice(0, 3).map((b) => (
                  <AppText key={b.file} variant="caption" color={k.soft} style={{ fontVariant: ['tabular-nums'] }}>{b.modified_at ? when(b.modified_at) : b.file} · {(b.bytes / 1024).toFixed(0)} {lang === 'fr' ? 'Ko' : 'KB'}</AppText>
                ))}
                {(backups ?? []).length === 0 ? <AppText variant="caption" color={k.muted}>{s.noBackups}</AppText> : null}
              </View>
            </>,
          ) : null}
          {canReadOutbox ? listCard(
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
                </View>
              ))}
            </View>,
          ) : null}
        </>
      ) : null}
    </KScreen>
  );
}
