/**
 * Mass-casualty board (operations-core CasualtyBoard, V504). While the hospital is on alert or mass casualty, doctors and nurses
 * (m29:casualty_record) register each casualty under the next tag number (MC-001 ...), change the triage tag, identify the patient with the
 * exact-name patient search, and record where the casualty went. The declarers and readers see the same board read-only. The server decides
 * canRecord; every change carries the version it was made against and one command id.
 */
import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, ListRow, RowAction, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KPanel, KPill, KScreen, useKit, type Tone } from '../../src/g7/kit';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { unanswered, withIntent } from '../../src/api/intents';
import { useKept } from '../../src/emergency/useKept';
import { Heading, LoadView, useLang, useLoad, when } from '../../src/admin/ui';
import { refusal, searchPatient } from '../../src/g5/triageFlow';
import { usePatientNumbers } from '../../src/reception/numbers';
import {
  casualtyBoard, casualtyCommand, casualtyRegister, emergencyRefusal, DISPOSITION_TEXT, DISPOSITIONS, SEX_TEXT, SEXES, sexText, TAG_TEXT, TAGS,
  type Casualty, type CasualtyBoardView, type CasualtyCommand, type Disposition, type Sex, type TriageTag,
} from '../../src/emergency/api';

const TONE: Record<TriageTag, Tone> = { IMMEDIATE: 'danger', DELAYED: 'warning', MINIMAL: 'success', EXPECTANT: 'primary', DEAD: 'neutral' };

const S = {
  en: {
    eyebrow: 'Mass casualty', title: 'Casualty board', loading: 'Loading…', none: 'No mass-casualty event is declared. The board opens when one is.',
    empty: 'No casualty registered yet.', register: 'Register a casualty', tag: 'Triage tag', sex: 'Sex', age: 'Estimated age (years)',
    describe: 'Description (clothing, injuries)', add: 'Register and give a tag number', added: (t: string) => `Registered as ${t}. Write the number on the casualty's tag.`,
    retriage: 'Change triage', moved: 'Where the casualty went', detail: 'Detail (theatre, ward, hospital)', save: 'Save', identify: 'Identify the patient',
    legalName: 'Legal name (exact)', dob: 'Date of birth (YYYY-MM-DD)', search: 'Search', noMatch: 'No patient with this exact name and date of birth.',
    link: 'Link this record', record: 'Patient record', linked: 'Patient linked', unknown: 'Unidentified', readOnly: 'You can view the board. Doctors and nurses on the incident record casualties.',
    open: 'Open', close: 'Close', age2: (n: number) => `about ${n} y`, done: 'Saved.',
  },
  fr: {
    eyebrow: 'Afflux massif', title: 'Tableau des victimes', loading: 'Chargement…', none: 'Aucun afflux massif n’est déclaré. Le tableau s’ouvre dès qu’il l’est.',
    empty: 'Aucune victime enregistrée.', register: 'Enregistrer une victime', tag: 'Catégorie de tri', sex: 'Sexe', age: 'Âge estimé (ans)',
    describe: 'Description (vêtements, blessures)', add: 'Enregistrer et attribuer un numéro', added: (t: string) => `Enregistré sous ${t}. Inscrivez le numéro sur l’étiquette.`,
    retriage: 'Changer la catégorie', moved: 'Orientation', detail: 'Précision (bloc, service, hôpital)', save: 'Enregistrer', identify: 'Identifier le patient',
    legalName: 'Nom légal (exact)', dob: 'Date de naissance (AAAA-MM-JJ)', search: 'Rechercher', noMatch: 'Aucun patient avec ce nom exact et cette date.',
    link: 'Lier ce dossier', record: 'Dossier patient', linked: 'Patient lié', unknown: 'Non identifié', readOnly: 'Vous voyez le tableau. Les médecins et infirmiers de l’incident enregistrent les victimes.',
    open: 'Ouvrir', close: 'Fermer', age2: (n: number) => `env. ${n} ans`, done: 'Enregistré.',
  },
};

export default function Casualties() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const load = useCallback(() => casualtyBoard(), []);
  const [state, reload] = useLoad(load, lang, 15_000);
  const [shown, stale] = useKept(state);
  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      {stale ? <KMessage k={k} text={stale} error /> : null}
      <LoadView k={k} state={shown} onRetry={reload} loading={s.loading}>
        {(b) => (b.activeIncident === 0 ? <StateView kind="empty" message={s.none} /> : <Board b={b} reload={reload} />)}
      </LoadView>
    </KScreen>
  );
}

function Choice<T extends string>({ values, value, text, onPick }: { values: T[]; value: T | null; text: Record<T, string>; onPick: (v: T) => void }) {
  const k = useKit(true);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {values.map((v) => <KButton key={v} k={k} height={44} kind={value === v ? 'primary' : 'ghost'} label={text[v]} onPress={() => onPick(v)} />)}
    </View>
  );
}

function Board({ b, reload }: { b: CasualtyBoardView; reload: () => void }) {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [tag, setTag] = useState<TriageTag | null>(null);
  // No sex is preselected: quick entry may leave it empty until it is known (tap the chosen value again to clear it).
  const [sex, setSex] = useState<Sex | null>(null);
  const [age, setAge] = useState('');
  const [desc, setDesc] = useState('');
  const [cmd, setCmd] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const n = age.trim() === '' ? null : Number(age);
  const ageOk = n === null || (Number.isInteger(n) && n >= 0 && n <= 120);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setCmd(null); };

  async function add() {
    if (!tag || sending.current) return;
    sending.current = true;
    const commandId = cmd ?? idempotencyKey();
    setCmd(commandId); setBusy(true); setMsg(null);
    try {
      const c = await casualtyRegister({ triageTag: tag, sex, estimatedAge: n, description: desc.trim() }, commandId);
      setCmd(null); setTag(null); setSex(null); setAge(''); setDesc(''); setMsg({ ok: true, text: s.added(c.tag) }); reload();
    } catch (e) { if (!unanswered(e)) setCmd(null); setMsg({ ok: false, text: emergencyRefusal(e, lang) }); } finally { sending.current = false; setBusy(false); }
  }

  return (
    <View style={{ gap: space(3) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {TAGS.map((t) => <KPill key={t} k={k} tone={TONE[t]} label={`${TAG_TEXT[lang][t]}: ${b.byTriageTag[t] ?? 0}`} />)}
      </View>

      {b.canRecord ? (
        <KPanel k={k} label={s.register}>
          <AppText weight="bold" color={k.text}>{s.register}</AppText>
          <AppText variant="secondary" color={k.soft}>{s.tag}</AppText>
          <Choice values={TAGS} value={tag} text={TAG_TEXT[lang]} onPick={edit(setTag)} />
          <AppText variant="secondary" color={k.soft}>{s.sex}</AppText>
          <Choice values={SEXES} value={sex} text={SEX_TEXT[lang]} onPick={edit((v: Sex) => setSex((cur) => (cur === v ? null : v)))} />
          <KField k={k} label={s.age} value={age} onChangeText={edit(setAge)} keyboardType="number-pad" maxLength={3} />
          <KField k={k} label={s.describe} value={desc} onChangeText={edit(setDesc)} maxLength={200} />
          <KButton k={k} label={s.add} onPress={() => void add()} loading={busy} disabled={!tag || !ageOk} height={48} />
          {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
        </KPanel>
      ) : <AppText variant="secondary" color={k.soft}>{s.readOnly}</AppText>}

      {b.casualties.length === 0 ? <StateView kind="empty" message={s.empty} /> : (
        <View style={{ gap: space(2) }}>
          {b.casualties.map((c) => (
            <View key={c.casualtyId} style={{ gap: space(2) }}>
              <ListRow
                title={`${c.tag} · ${TAG_TEXT[lang][c.triageTag]}`}
                subtitle={[sexText(c.sex, lang), c.estimatedAge != null ? s.age2(c.estimatedAge) : null, c.patientId ? s.linked : s.unknown, c.description].filter(Boolean).join(' · ')}
                values={[{ label: s.moved, value: `${DISPOSITION_TEXT[lang][c.disposition]}${c.dispositionDetail ? ` (${c.dispositionDetail})` : ''}` }, { label: '', value: when(c.updatedAt) }]}
                actions={b.canRecord ? <RowAction icon={open === c.casualtyId ? "close" : "edit"} label={open === c.casualtyId ? s.close : s.open} onPress={() => setOpen(open === c.casualtyId ? null : c.casualtyId)} /> : undefined}
              />
              {b.canRecord && open === c.casualtyId ? <CasualtyActions c={c} reload={reload} /> : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function CasualtyActions({ c, reload }: { c: Casualty; reload: () => void }) {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  // The disposition draft keeps the casualty as it was when the draft started: saving it sends that version, so a change someone else
  // made meanwhile is refused (stale_version) instead of being overwritten.
  const [base, setBase] = useState<Casualty>(c);
  const [disp, setDisp] = useState<Disposition>(c.disposition);
  const [detail, setDetail] = useState(c.dispositionDetail ?? '');
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [matches, setMatches] = useState<string[] | null>(null);
  const no = usePatientNumbers(matches ?? []);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(cmd: CasualtyCommand, against: Casualty = c) {
    if (sending.current) return;
    sending.current = true; setBusy(true); setMsg(null);
    try {
      const out = await withIntent(`casualty|${against.casualtyId}|${against.version}|${JSON.stringify(cmd)}`,
        () => ({ id: idempotencyKey(), body: cmd }), (id, body) => casualtyCommand(against, body, id));
      setBase(out); setDisp(out.disposition); setDetail(out.dispositionDetail ?? ''); setMsg({ ok: true, text: s.done }); reload();
    }
    catch (e) { setMsg({ ok: false, text: emergencyRefusal(e, lang) }); } finally { sending.current = false; setBusy(false); }
  }
  async function find() {
    setBusy(true); setMsg(null);
    try { const r = await searchPatient(name, dob); setMatches(r.map((m) => m.patientId)); if (r.length === 0) setMsg({ ok: false, text: s.noMatch }); }
    catch (e) { setMsg({ ok: false, text: refusal(e, lang) }); } finally { setBusy(false); }
  }

  return (
    <KPanel k={k} label={c.tag}>
      <AppText weight="bold" color={k.text}>{s.retriage}</AppText>
      <Choice values={TAGS} value={c.triageTag} text={TAG_TEXT[lang]} onPick={(t) => { if (t !== c.triageTag) void run({ action: 'TRIAGE', triageTag: t }); }} />
      <AppText weight="bold" color={k.text}>{s.moved}</AppText>
      <Choice values={DISPOSITIONS} value={disp} text={DISPOSITION_TEXT[lang]} onPick={setDisp} />
      <KField k={k} label={s.detail} value={detail} onChangeText={setDetail} maxLength={120} />
      <KButton k={k} label={s.save} onPress={() => void run({ action: 'DISPOSITION', disposition: disp, dispositionDetail: detail.trim() }, base)} loading={busy} height={44} />
      {!c.patientId ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" color={k.text}>{s.identify}</AppText>
          <KField k={k} label={s.legalName} value={name} onChangeText={setName} maxLength={120} />
          <KField k={k} label={s.dob} value={dob} onChangeText={setDob} maxLength={10} />
          <KButton k={k} kind="ghost" label={s.search} onPress={() => void find()} disabled={busy || name.trim().length < 2} height={44} />
          {(matches ?? []).map((id) => (
            <ListRow key={id} title={`${s.record}: ${no(id)}`} actions={<RowAction icon="tick" label={s.link} onPress={() => void run({ action: 'IDENTIFY', patientId: id })} />} />
          ))}
        </View>
      ) : null}
      {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
    </KPanel>
  );
}
