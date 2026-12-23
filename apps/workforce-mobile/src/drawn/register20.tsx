/**
 * The staff phone pages of drawing 20 (D:\Medicuria-drawings\20-patient-portal-staff-phone.html, its REG registers for
 * the "Staff member", "Entrance kiosk" and "Administrator" people): My tasks, Alerts, Rounds and notes, My staff card,
 * Clock in and out, My leave, Results I ordered, My certificates, Staff directory, My profile and settings, Offline
 * entries on this phone, Waiting room display and the Family access approval. Labels are the drawing's own text in
 * English and French. No sample rows are shipped: each list is read from its service (register20-api.ts, the same calls the
 * native screens make) and each action sends a real, idempotent command; without network the write waits on this phone with
 * the same key and is sent once. An action whose server route does not exist says so and sends nothing. Changing the lock
 * code of this phone is local and real.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Icon } from '../components';
import type { IconName } from '../components/Icon';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { checkLockPin, isValidPin, setLockPin } from '../security/pin';
import { ButtonGrid, Card, PageHead, R, Vb } from './ui';
import { setLocked } from '../shell/locked';
import { useAllowedRoutes } from './links';
import { errorWords } from './useLoad';
import { colleagues, loadRows, runAction, runCreate, type Outcome, type Row } from './register20-api';
import { idempotencyKey } from '../medicuria/gateway';
import { ApiError } from '../api/client';

type Lang = 'en' | 'fr';
const t = (s: string, l: Lang) => { const [en, fr] = s.split('|'); return l === 'fr' && fr ? fr : en; };

/** Field: label "en|fr", type, options, optional. */
type F = [string, 'text' | 'date' | 'time' | 'tel' | 'area' | 'select' | 'number', string[]?, boolean?];
/** Action: label "en|fr", flags: c = tick "I have checked this", r = reason, 2 = a second person approves (never the requester). */
type A = [string, string];
type Reg = { icon: IconName; title: string; sub: string; cols: string[]; acts: A[]; create?: string; createFields?: F[]; note?: string; route?: string; service: string; svcFr: string };

const P = 'Patient record|Dossier';
export const REG20: Record<string, Reg> = {
  'r20-tasks': { icon: 'list', title: 'My tasks|Mes tâches', sub: 'What is mine today.|Mes tâches du jour.', cols: ['Task|Tâche', 'Patient|Patient', 'Due|Pour'], acts: [['Done|Fait', 'c'], ['Start|Commencer', ''], ['Hand to colleague|Transmettre', 'r']], create: 'Add a task|Ajouter', createFields: [['Task|Tâche', 'text'], ['Patient|Patient', 'text', undefined, true], ['Due|Pour', 'time'], ['Note|Note', 'area', undefined, true]], route: '/(staff)/my-tasks', service: 'tasks come from the task service', svcFr: 'les tâches viennent du service des tâches' },
  'r20-alerts': { icon: 'bell', title: 'Alerts|Alertes', sub: 'Read and acknowledge; unanswered alerts go up.|Lire et accuser réception.', cols: ['Alert|Alerte', 'Patient|Patient', 'Sent|Envoyée'], acts: [['I have read it and will act|Lu, je prends en charge', 'c'], ['Not my patient: forward|Transférer', 'r']], route: '/(staff)/alerts', service: 'alerts such as a critical result come from the alert service', svcFr: 'les alertes, dont les résultats critiques, viennent du service des alertes' },
  'r20-rounds': { icon: 'visits', title: 'Rounds and notes|Visites et notes', sub: 'Quick note at the bedside; signed later or now.|Note au lit du patient.', cols: [P, 'Bed|Lit', 'Note|Note'], acts: [['Sign|Signer', 'c'], ['Discard draft|Supprimer le brouillon', 'r']], create: 'New note|Nouvelle note', createFields: [[P, 'text'], ['Bed|Lit', 'text'], ['Note|Note', 'area']], route: '/(staff)/ward-round', service: 'notes are saved by the clinical notes service', svcFr: 'les notes sont enregistrées par le service des notes cliniques' },
  'r20-card': { icon: 'card', title: 'My staff card|Ma carte', sub: 'Shown at doors and the gate.|Aux portes et à l’entrée.', cols: ['Name|Nom', 'Staff ID|Matricule', 'Job|Poste', 'Valid until|Valable jusqu’au'], acts: [['Report the card lost|Carte perdue', 'r']], route: '/(staff)/desk/w-gate-code', service: 'the card comes from the staff card service', svcFr: 'la carte vient du service des cartes du personnel' },
  'r20-gate': { icon: 'clock', title: 'Clock in and out|Pointage', sub: 'At the gate or on the ward.|À l’entrée ou au service.', cols: ['Day|Jour', 'In|Arrivée', 'Out|Départ', 'Where|Lieu'], acts: [['Clock out|Pointer le départ', 'c'], ['Ask a correction|Demander une correction', 'r']], create: 'Clock in|Pointer', createFields: [['Where|Lieu', 'text']], route: '/(staff)/gate-attendance', service: 'check-ins come from the attendance service', svcFr: 'les pointages viennent du service de présence' },
  'r20-leave': { icon: 'calendar', title: 'My leave|Mes congés', sub: 'Ask and follow. Someone else decides.|Demander et suivre.', cols: ['Kind|Type', 'From|Du', 'To|Au', 'Cover by|Remplaçant'], acts: [['Withdraw|Retirer', 'r']], create: 'Ask for leave|Demander', createFields: [['Kind|Type', 'select', ['Annual|Annuel', 'Sick|Maladie', 'Family|Familial']], ['From|Du', 'date'], ['To|Au', 'date'], ['Cover by|Remplaçant', 'text', undefined, true]], note: 'Someone else decides: nobody approves their own leave.|Une autre personne décide : personne n’approuve son propre congé.', route: '/(staff)/my-leave', service: 'leave requests go to the leave service', svcFr: 'les demandes de congé vont au service des congés' },
  'r20-myresults': { icon: 'flask', title: 'Results I ordered|Mes résultats', sub: 'Waiting for my review.|À revoir.', cols: [P, 'Test|Examen', 'Result|Résultat'], acts: [['Mark reviewed|Revu', 'c']], route: '/(staff)/my-results', service: 'results come from the laboratory and imaging services', svcFr: 'les résultats viennent des services de laboratoire et d’imagerie' },
  'r20-certs': { icon: 'award', title: 'My certificates|Mes attestations', sub: 'Licences and training, with expiry.|Licences et formations.', cols: ['Name|Intitulé', 'Number|Numéro', 'Expires|Expire'], acts: [['Send the renewal|Envoyer le renouvellement', 'c']], create: 'Add|Ajouter', createFields: [['Name|Intitulé', 'text'], ['Number|Numéro', 'text'], ['Expires|Expire', 'date'], ['Issued by|Délivré par', 'text'], ['Scan|Copie', 'text', undefined, true]], route: '/(staff)/certifications', service: 'licences such as the nursing licence come from the certificates service', svcFr: 'les licences, dont la licence infirmière, viennent du service des attestations' },
  'r20-directory': { icon: 'users', title: 'Staff directory|Annuaire', sub: 'Who to call.|Qui appeler.', cols: ['Name|Nom', 'Job|Poste', 'Service|Service', 'Extension|Poste téléphonique'], acts: [], route: '/(staff)/directory', service: 'names and extensions come from the staff directory service', svcFr: 'les noms et postes viennent du service de l’annuaire' },
  'r20-profile': { icon: 'profile', title: 'My profile and settings|Mon profil', sub: 'Contact, language, text size and PIN.|Contact, langue, texte, code.', cols: ['Telephone|Téléphone', 'Language|Langue', 'Text size|Taille du texte'], acts: [['Change|Modifier', 'r']], route: '/(staff)/profile', service: 'your telephone number comes from the staff profile service', svcFr: 'votre téléphone vient du service du profil' },
  'r20-devsync': { icon: 'refresh', title: 'Offline entries on this phone|Saisies hors ligne', sub: 'Kept on the phone and sent once.|Gardées puis envoyées une fois.', cols: ['Entry|Saisie', 'Entered at|À', 'State|État'], acts: [['Send now|Envoyer', ''], ['Discard|Abandonner', 'r']], route: '/(staff)/offline-sync', service: 'entries such as observations kept on this phone are listed on the offline screen', svcFr: 'les saisies gardées sur le téléphone, dont les constantes, sont sur l’écran hors ligne' },
  'r20-queuedisplay': { icon: 'grid', title: 'Waiting room display|Écran d’attente', sub: 'Numbers and rooms only, never names.|Numéros et salles, jamais de noms.', cols: ['Number|Numéro', 'Room|Salle', 'Status|Statut'], acts: [], route: '/kiosk', service: 'ticket numbers come from the reception queue service', svcFr: 'les numéros viennent du service de la file d’accueil' },
  'r20-proxies': { icon: 'users', title: 'Family access|Accès des proches', sub: 'Who may see the record, what, and until when.|Qui voit quoi, jusqu’à quand.', cols: ['Person|Proche', 'Relationship|Lien', 'Evidence|Justificatif', 'May see|Peut voir', 'Until|Jusqu’au'], acts: [['Approve after checking|Approuver', '2c'], ['Refuse|Refuser', 'r'], ['Remove access|Retirer', 'r']], service: 'family access requests come from the patient portal service', svcFr: 'les demandes d’accès viennent du service du portail patient' },
};
export const isRegister20 = (id: string) => id in REG20;
/** Menu of drawing 20 on the desk home: the staff member's pages for everyone; the admin pages for the admin desk. */
export const REG20_STAFF = ['r20-tasks', 'r20-alerts', 'r20-rounds', 'r20-card', 'r20-gate', 'r20-leave', 'r20-myresults', 'r20-certs', 'r20-directory', 'r20-profile', 'r20-devsync'];
export const REG20_ADMIN = ['r20-proxies', 'r20-queuedisplay'];
export const reg20Title = (id: string, l: Lang) => t(REG20[id].title, l);
export const reg20Icon = (id: string) => REG20[id].icon;

/** What the person reads after pressing a drawn action: sent, waiting on the phone, or why nothing was sent. */
function outcomeText(o: Outcome, fr: boolean): string {
  if (o.kind === 'sent') return fr ? 'Envoyé.' : 'Sent.';
  if (o.kind === 'queued') return fr ? 'Pas de réseau : gardé sur ce téléphone, envoyé une seule fois au retour du réseau.' : 'No network: kept on this phone and sent once when the network is back.';
  if (o.kind === 'unavailable') return `${fr ? 'Rien n’a été envoyé.' : 'Nothing was sent.'} ${o.why}`;
  return fr ? 'Ouverture de l’écran connecté…' : 'Opening the connected screen…';
}
const errText = errorWords;

function Warn({ text }: { text: string }) {
  const { palette } = useA11y();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: space(2), backgroundColor: palette.warningBg, borderColor: palette.warning, borderWidth: 1, borderRadius: R.field, padding: space(3) }}>
      <Icon name="info" size={18} color={palette.warning} />
      <AppText weight="semibold" color={palette.warning} style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

function Input({ label, value, onChange, multiline, secure, numeric }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; secure?: boolean; numeric?: boolean }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ gap: 4 }}>
      <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{label}</AppText>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} multiline={multiline} secureTextEntry={secure} autoComplete="off"
        keyboardType={numeric ? 'number-pad' : 'default'} maxLength={multiline ? 1000 : 120}
        style={{ minHeight: multiline ? 96 : 48, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: R.field, backgroundColor: palette.white, paddingHorizontal: 10, paddingTop: multiline ? 10 : undefined, textAlignVertical: multiline ? 'top' : 'center', color: palette.nightNavy, fontSize: 16 }} />
    </View>
  );
}

function Pick({ label, options, value, onChange, lang }: { label: string; options: string[]; value: number; onChange: (i: number) => void; lang: Lang }) {
  const { palette } = useA11y();
  return (
    <View style={{ gap: 4 }}>
      <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{label}</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {options.map((o, k) => {
          const on = value === k;
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t(o, lang)} onPress={() => onChange(k)}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: R.field, borderWidth: 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
              <AppText weight={on ? 'semibold' : 'regular'} color={on ? palette.techBlue : palette.nightNavy}>{t(o, lang)}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  const { palette } = useA11y();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => onChange(!on)}
      style={{ minHeight: 48, flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
      <View style={{ width: 24, height: 24, borderRadius: 4, borderWidth: 2, borderColor: palette.clinicalNavy, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? palette.clinicalNavy : palette.white }}>
        {on ? <Icon name="tick" size={16} color={palette.white} /> : null}
      </View>
      <AppText style={{ flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** One drawn action: its reason box and "I have checked this" tick when drawn; pressing it never fakes success. */
function ActionBlock({ a, lang, id, row, onDone }: { a: A; lang: Lang; id: string; row: Row | null; onDone: () => void }) {
  const fr = lang === 'fr';
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per intended action: a retry after a lost reply reuses it, so the server never applies it twice.
  const [key, setKey] = useState(idempotencyKey);
  const [mates, setMates] = useState<{ userRef: string; name: string }[] | null>(null);
  const [mate, setMate] = useState(-1);
  const router = useRouter();
  const handOff = (id === 'r20-tasks' && a[0].startsWith('Hand to')) || (id === 'r20-alerts' && a[0].startsWith('Not my patient'));
  const label = t(a[0], lang);
  const needR = a[1].includes('r'), needC = a[1].includes('c'), second = a[1].includes('2');
  const danger = /refus|withdraw|discard|lost|remove/i.test(a[0]);
  useEffect(() => {
    if (!open || !handOff || mates) return;
    colleagues().then((l) => setMates(l.map((e) => ({ userRef: String(e.userRef), name: String((e as { displayName?: string | null }).displayName ?? e.userRef) })))).catch((e) => setMsg(errText(e, fr)));
  }, [open, handOff, mates, fr]);
  const send = async () => {
    if (needR && !reason.trim()) { setMsg(fr ? 'Donnez une raison.' : 'Give a reason.'); return; }
    if (needC && !checked) { setMsg(fr ? 'Cochez « J’ai vérifié ».' : 'Tick “I have checked this”.'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const o = await runAction(id, a[0], row, { reason, key, lang, colleague: mate >= 0 && mates ? mates[mate].userRef : null });
      setMsg(outcomeText(o, fr));
      if (o.kind === 'open') router.push(o.route as never);
      if (o.kind === 'sent' || o.kind === 'queued') { setKey(idempotencyKey()); setReason(''); setChecked(false); onDone(); }
    } catch (e) {
      // 409/422: the row changed or the request is refused; a fresh key lets the person try again after reloading.
      if (e instanceof ApiError && (e.status === 409 || e.status === 422)) { setKey(idempotencyKey()); onDone(); }
      setMsg(errText(e, fr));
    } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(2) }}>
      <Vb icon={danger ? 'close' : needC ? 'tick' : 'arrowRight'} danger={danger} go={!danger && needC} label={label} onPress={() => { setOpen(true); setMsg(null); }} />
      {open ? (
        <Card>
          {second ? <Warn text={fr ? 'Règle : une deuxième personne approuve. Personne n’approuve sa propre demande ; la demande d’un proche faite par vous-même vous est refusée.' : 'Rule: a second person approves. Nobody approves their own request; a request you made yourself is refused to you.'} /> : null}
          {handOff ? (mates ? <Pick label={fr ? 'Collègue' : 'Colleague'} options={mates.map((m) => m.name)} value={mate} lang={lang} onChange={(k) => { setMate(k); setMsg(null); }} /> : <ActivityIndicator />) : null}
          {needR ? <Input label={fr ? 'Raison' : 'Reason'} multiline value={reason} onChange={(v) => { setReason(v); setMsg(null); }} /> : null}
          {needC ? <Tick label={fr ? 'J’ai vérifié' : 'I have checked this'} on={checked} onChange={(v) => { setChecked(v); setMsg(null); }} /> : null}
          {msg ? <Warn text={msg} /> : null}
          <Vb go icon="send" label={label} disabled={busy} onPress={() => { void send(); }} />
        </Card>
      ) : null}
    </View>
  );
}

function CreateForm({ r, id, lang, onDone }: { r: Reg; id: string; lang: Lang; onDone: () => void }) {
  const fr = lang === 'fr';
  const fields = r.createFields ?? [];
  const [v, setV] = useState<string[]>(() => fields.map(() => ''));
  const [pick, setPick] = useState<number[]>(() => fields.map(() => -1));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(idempotencyKey);
  const router = useRouter();
  const send = async () => {
    const missing = fields.some((f, i) => !f[3] && (f[1] === 'select' ? pick[i] < 0 : !v[i].trim()));
    if (missing) { setMsg(fr ? 'Renseignez les champs obligatoires.' : 'Fill in the required fields.'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const o = await runCreate(id, v, pick, key, lang);
      setMsg(outcomeText(o, fr));
      if (o.kind === 'open') router.push(o.route as never);
      // Sent or kept: the form is cleared and the next entry gets a new key. Otherwise what was typed is kept.
      if (o.kind === 'sent' || o.kind === 'queued') { setKey(idempotencyKey()); setV(fields.map(() => '')); setPick(fields.map(() => -1)); onDone(); }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.status === 422)) setKey(idempotencyKey());
      setMsg(errText(e, fr));
    } finally { setBusy(false); }
  };
  return (
    <Card>
      <AppText accessibilityRole="header" weight="bold">{t(r.create!, lang)}</AppText>
      {fields.map((f, i) => {
        const label = t(f[0], lang) + (f[3] ? '' : ' *') + (f[1] === 'date' ? (fr ? ' (AAAA-MM-JJ)' : ' (YYYY-MM-DD)') : f[1] === 'time' ? (fr ? ' (HH:MM)' : ' (HH:MM)') : '');
        return f[1] === 'select'
          ? <Pick key={i} label={label} options={f[2] ?? []} value={pick[i]} lang={lang} onChange={(k) => { setPick((o) => o.map((x, j) => (j === i ? k : x))); setMsg(null); }} />
          : <Input key={i} label={label} multiline={f[1] === 'area'} value={v[i]} onChange={(x) => { setV((o) => o.map((y, j) => (j === i ? x : y))); setMsg(null); }} />;
      })}
      {msg ? <Warn text={msg} /> : null}
      <Vb go icon="send" label={t(r.create!, lang)} disabled={busy} onPress={() => { void send(); }} />
    </Card>
  );
}

/** Change my PIN: the code that unlocks this phone app is kept on the phone, so this change is real and local. */
function ChangePin({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    if (!isValidPin(next)) { setMsg(fr ? 'Le nouveau code a 4 à 6 chiffres.' : 'The new code has 4 to 6 digits.'); return; }
    if (next !== again) { setMsg(fr ? 'Les deux nouveaux codes diffèrent.' : 'The two new codes differ.'); return; }
    const c = await checkLockPin(cur);
    if (!c.ok) { setMsg(fr ? `Code actuel faux. Essais restants : ${c.remaining}.` : `Current code is wrong. Tries left: ${c.remaining}.`); return; }
    await setLockPin(next);
    setCur(''); setNext(''); setAgain('');
    setMsg(fr ? 'Code de verrouillage de ce téléphone changé.' : 'The lock code of this phone is changed.');
  };
  return (
    <View style={{ gap: space(2) }}>
      <Vb go icon="lock" label={fr ? 'Changer mon code' : 'Change my PIN'} onPress={() => { setOpen(true); setMsg(null); }} />
      {open ? (
        <Card>
          <Input label={fr ? 'Code actuel' : 'Current code'} secure numeric value={cur} onChange={setCur} />
          <Input label={fr ? 'Nouveau code (4 à 6 chiffres)' : 'New code (4 to 6 digits)'} secure numeric value={next} onChange={setNext} />
          <Input label={fr ? 'Nouveau code, encore' : 'New code again'} secure numeric value={again} onChange={setAgain} />
          <AppText variant="caption">{fr ? 'Ceci change le code qui déverrouille l’application sur ce téléphone. Le code de connexion est changé par le service d’identité (non connecté ici).' : 'This changes the code that unlocks the app on this phone. The sign-in PIN is changed by the identity service (not connected here).'}</AppText>
          {msg ? <Warn text={msg} /> : null}
          <Vb go icon="tick" label={fr ? 'Changer mon code' : 'Change my PIN'} onPress={() => { void save(); }} />
        </Card>
      ) : null}
    </View>
  );
}

export function Register20Page({ id }: { id: string }) {
  const { language, palette } = useA11y();
  const router = useRouter();
  const allowed = useAllowedRoutes();
  const lang: Lang = language === 'fr' ? 'fr' : 'en';
  const fr = lang === 'fr';
  const r = REG20[id];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const reload = useCallback(() => {
    setErr(null);
    if (!REG20[id]) { setRows(null); return; }
    loadRows(id, lang).then((l) => { setRows(l); setSel((s) => (s && l.some((x) => x.key === s) ? s : l.length === 1 ? l[0].key : s)); })
      .catch((e) => { setRows(null); setErr(errText(e, fr)); });
  }, [id, lang, fr]);
  useEffect(() => { const h = setTimeout(reload, 0); return () => clearTimeout(h); }, [reload]);
  if (!r) return null;
  const svc = fr ? r.svcFr : r.service;
  const chosen = rows?.find((x) => x.key === sel) ?? null;
  return (
    <>
      <PageHead icon={r.icon} title={t(r.title, lang)} sub={t(r.sub, lang)} />
      {r.note ? <AppText variant="secondary" color={palette.slate}>{t(r.note, lang)}</AppText> : null}
      <Card>
        <AppText variant="caption" weight="bold" color={palette.slate}>{r.cols.map((c) => t(c, lang)).join(' · ')}</AppText>
        {err ? <Warn text={err} /> : null}
        {!err && rows === null ? <ActivityIndicator accessibilityLabel={fr ? 'Chargement' : 'Loading'} /> : null}
        {rows && rows.length === 0 ? <AppText variant="secondary" color={palette.slate}>{fr ? 'Rien pour le moment.' : 'Nothing for now.'}</AppText> : null}
        {rows?.map((row) => {
          const on = row.key === sel;
          return (
            <Pressable key={row.key} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={row.cells.join(', ')}
              onPress={() => setSel(on ? null : row.key)}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: R.field, borderWidth: 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
              <AppText weight={on ? 'semibold' : 'regular'} color={on ? palette.techBlue : palette.nightNavy}>{row.cells.join(' · ')}</AppText>
            </Pressable>
          );
        })}
      </Card>
      {r.create ? <CreateForm r={r} id={id} lang={lang} onDone={reload} /> : null}
      {r.acts.length ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" color={palette.slate} style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>{fr ? 'Sur une ligne choisie' : 'On a chosen row'}</AppText>
          {id === 'r20-profile' ? <ChangePin lang={lang} /> : null}
          {id === 'r20-profile' ? <Vb icon="lock" label={fr ? 'Verrouiller' : 'Lock the app now'} onPress={() => { setLocked(true); router.push('/lock' as never); }} /> : null}
          {r.acts.map((a) => <ActionBlock key={a[0]} a={a} lang={lang} id={id} row={chosen} onDone={reload} />)}
        </View>
      ) : null}
      {r.route && allowed(r.route) ? <ButtonGrid items={[{ label: fr ? 'Ouvrir l’écran connecté' : 'Open the connected screen', icon: 'chevronRight', onPress: () => router.push(r.route as never) }]} /> : null}
    </>
  );
}
