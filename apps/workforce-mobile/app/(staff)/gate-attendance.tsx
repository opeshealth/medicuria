/**
 * Gate attendance (port of apps/staff-mobile/GateAttendance.tsx), restyled with the staff console kit.
 * Two modes: the staff member's own scan of the gate poster (m24:self_gate_scan) and the attendant's scan of a staff badge
 * (m24:gate_record). The crossing logic is packages/mobile-runtime/src/attendance.ts unchanged; HR is reached through the
 * Medicuria mobile gateway (hr/gate/intent, hr/gate/punch, hr/me/workday) with the gateway token, the only token this app holds.
 * Witness: the own scan needs the hospital gate witness reachable on the hospital network; the badge scan needs the managed
 * handset identity of the MedicuriaGateWitness native module (modules/gate-witness), absent in Expo Go and on web.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { requireOptionalNativeModule } from 'expo';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { radius, space } from '../../src/theme';
import { KButton, KHeading, KI, KMessage, KPanel, KPill, KScreen, KTabs, useKit } from '../../src/console/kit';
import { getToken } from '../../src/api/client';
import { MEDICURIA } from '../../src/medicuria/config';
import { useSession } from '../../src/shell';
import { offline } from '../../src/offline/runtime';
import { apiCall } from '../../../../packages/mobile-runtime/src/enrollment.ts';
import type { Api } from '../../../../packages/mobile-runtime/src/enrollment.ts';
import { hospitalClaims } from '../../src/medicuria/claims';
import { HR_OFF, useModulesOff } from '../../src/medicuria/modulesOff';
import { isCrossing, recordCrossing, scanKind } from '../../../../packages/mobile-runtime/src/attendance.ts';
import type { Crossing, Direction, ScanKind, Witness } from '../../../../packages/mobile-runtime/src/attendance.ts';
import { formatHospitalDate } from '../../src/drawn/hospitalTime';
import { wireZone } from '../../src/drawn/wire/util';
import { forgetGateScan, gateScanGeneration, gateScanSlot, readGateScan, saveGateScan } from '../../src/attendance/gateScanStore';
import * as ExpoCrypto from 'expo-crypto';

const copy = {
  en: { eyebrow: 'Attendance', title: 'Gate attendance', gate: 'My attendance', badge: 'Scan staff badges', IN: 'Check in', OUT: 'Check out', scan: 'Scan', cancel: 'Close scanner',
    GATE: 'Point the camera at the QR code posted at the hospital gate.', BADGE: 'Check the staff ID and point the camera at its QR code.',
    permission: 'Camera access is required. Allow it in your phone settings.', invalid: 'This code does not match the selected scan mode.',
    busy: 'Recording the crossing…', retry: 'The crossing is unconfirmed. Retry this scan.', witness: 'The gate could not verify this phone on the hospital network.',
    conflict: 'This movement conflicts with the current attendance record.', denied: 'The gate service declined this scan. Your account may not be linked to a staff record in HR yet: ask HR to link your staff ID.', again: 'Retry',
    doneIn: 'Check-in recorded', doneOut: 'Check-out recorded', id: 'Staff ID', latest: 'Last recorded crossing', in: 'Entry', out: 'Exit',
    shifts: 'Today’s published shifts', noShifts: 'No published shift today.', unavailable: 'Your workday could not be loaded. If this keeps happening, your account may not be linked to a staff record in HR yet: ask HR to link your staff ID to your record.', saved: 'A previous scan needs confirmation.',
    storage: 'Secure storage is unavailable. The scan cannot be confirmed.', network: 'Hospital network', reachable: 'Verified', unknown: 'Unverified',
    signIn: 'Sign in again to record attendance.', noAccess: 'Your role does not include gate attendance.', phoneOnly: 'Gate scans are made with the Medicuria app on a phone.',
    managed: 'Badge scans need a hospital-managed gate handset. This phone has no gate identity.', myShifts: 'My shifts', badgeHint: 'Attendant mode' },
  fr: { eyebrow: 'Présence', title: 'Pointage au poste de garde', gate: 'Mon pointage', badge: 'Scanner les badges', IN: 'Enregistrer une entrée', OUT: 'Enregistrer une sortie', scan: 'Scanner', cancel: 'Fermer le lecteur',
    GATE: 'Visez le code QR affiché au poste de garde.', BADGE: 'Vérifiez la carte du personnel et visez son code QR.',
    permission: 'Autorisez la caméra dans les réglages du téléphone.', invalid: 'Ce code ne correspond pas au mode de lecture sélectionné.',
    busy: 'Enregistrement du passage…', retry: 'Passage non confirmé. Réessayez ce pointage.', witness: 'Le poste de garde ne peut pas vérifier ce téléphone sur le réseau de l’établissement.',
    conflict: 'Ce passage est incompatible avec le pointage actuel.', denied: 'Le service de pointage a refusé ce passage. Votre compte n’est peut-être pas encore lié à une fiche RH : demandez aux RH de lier votre identifiant.', again: 'Réessayer',
    doneIn: 'Entrée enregistrée', doneOut: 'Sortie enregistrée', id: 'Matricule', latest: 'Dernier passage enregistré', in: 'Entrée', out: 'Sortie',
    shifts: 'Gardes publiées pour aujourd’hui', noShifts: 'Aucune garde publiée pour aujourd’hui.', unavailable: 'Votre journée de travail est indisponible. Si cela continue, votre compte n’est peut-être pas lié à une fiche RH : demandez aux RH de lier votre identifiant.', saved: 'Un pointage précédent reste à confirmer.',
    storage: 'Le stockage sécurisé est indisponible. Le pointage reste à confirmer.', network: 'Réseau de l’établissement', reachable: 'Vérifié', unknown: 'Non vérifié',
    signIn: 'Reconnectez-vous pour pointer.', noAccess: 'Votre rôle ne comprend pas le pointage.', phoneOnly: 'Le pointage se fait avec l’application Medicuria sur un téléphone.',
    managed: 'Le scan des badges exige un téléphone de garde géré par l’hôpital. Ce téléphone n’a pas d’identité de poste de garde.', myShifts: 'Mes gardes', badgeHint: 'Mode agent' },
} as const;
type Msg = 'permission' | 'invalid' | 'busy' | 'retry' | 'witness' | 'conflict' | 'denied' | 'saved' | 'storage';
type Workday = { staffNumber: string; timeZone: string; lastGate?: { enteredAt: string; exitedAt: string | null } | null; shifts: { startsAt: string; endsAt: string }[]; witnessOrigin?: string };
type Access = { api: Api; permissions: string[]; expiresAt: number; userId: string; scope: string | null };
const managed = requireOptionalNativeModule<{ attest: (origin: string, challenge: string) => Promise<string> }>('MedicuriaGateWitness');

async function gatePost(origin: string, path: 'attest' | 'network', body: string): Promise<string> {
  if (new URL(origin).protocol !== 'https:' || new URL(origin).origin !== origin) throw new Error('gate_origin');
  const abort = new AbortController(), timeout = setTimeout(() => abort.abort(), 5000);
  try {
    const r = await fetch(origin + '/' + path, { method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'Content-Type': 'text/plain' }, body, signal: abort.signal });
    if (!r.ok || r.redirected || (r.url && r.url !== origin + '/' + path)) throw new Error('witness_unavailable');
    const value = await r.text();
    if (value.length > 220) throw new Error('invalid_witness');
    return value;
  } finally { clearTimeout(timeout); }
}
const witness: Witness = async (origin, body, badge) => {
  if (!badge) return gatePost(origin, 'attest', body);
  if (!managed) throw new Error('managed_identity_unavailable');
  return managed.attest(origin, body);
};

/** HR through the gateway: <gateway>/hr/<rest> reaches hr/api/v1/<rest>, and the HR API lives under /hr, so paths read /gate/intent etc. */
function useAttendanceAccess(): Access | null | 'none' {
  const { role } = useSession();
  const [access, setAccess] = useState<Access | null | 'none'>(null);
  useEffect(() => {
    let live = true;
    void getToken().then((token) => {
      if (!live) return;
      const c = token ? hospitalClaims(token, MEDICURIA.gatewayAudience) : null;
      if (!token || !c?.ok) { setAccess('none'); return; }
      const claims = c.value;
      // The gateway token carries the person's permissions when the issuer includes them; otherwise the desk decides which
      // mode is offered and HR still checks m24:self_gate_scan / m24:gate_record on every call.
      const permissions = claims.permissions.length ? claims.permissions
        : ['m24:self_gate_scan', 'm24:self_workday_read', ...(role === 'security' || role === 'admin' ? ['m24:gate_record'] : [])];
      const usable = () => claims.exp > Date.now();
      setAccess({
        api: { base: MEDICURIA.gatewayUrl + '/hr/hr', token: () => (usable() ? token : null), http: (url, init) => fetch(url, init), uuid: () => ExpoCrypto.randomUUID() },
        permissions, expiresAt: claims.exp, userId: claims.sub, scope: claims.cell && claims.facility ? claims.cell + '/' + claims.facility : null,
      });
    });
    return () => { live = false; };
  }, [role]);
  return access;
}

export default function GateAttendance() {
  const { language } = useA11y();
  const locale = language === 'fr' ? 'fr' : 'en';
  const t = copy[locale];
  const k = useKit(true);
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const access = useAttendanceAccess();
  const hrOff = useModulesOff().includes('M24');
  // Switched off by the hospital: said plainly, without a camera or a button that would only be refused.
  if (hrOff) return <KScreen dark label={t.title}><KHeading k={k} eyebrow={t.eyebrow} title={t.title} /><KMessage k={k} text={HR_OFF[locale]} />
    <KButton k={k} kind="ghost" label={locale === 'fr' ? 'Accueil' : 'Home'} onPress={() => router.navigate('/(staff)/desk' as never)} /></KScreen>;
  if (access === null) return <KScreen dark label={t.title}><KHeading k={k} eyebrow={t.eyebrow} title={t.title} /></KScreen>;
  if (access === 'none') return <KScreen dark label={t.title}><KHeading k={k} eyebrow={t.eyebrow} title={t.title} /><KMessage k={k} error text={t.signIn} />
    <KButton k={k} kind="ghost" label={t.myShifts} onPress={() => router.navigate('/(staff)/shifts' as never)} /></KScreen>;
  // One screen per person, site and handset: a change of any of them starts a fresh screen (as staff-mobile keyed it).
  const deviceId = offline.snapshot().deviceId;
  return <Attendance key={[access.userId, access.scope, deviceId].join(':')} access={access} deviceId={deviceId} locale={locale} badgeFirst={params.mode === 'badge'} />;
}

function Attendance({ access, deviceId, locale, badgeFirst }: { access: Access; deviceId: string | null; locale: 'en' | 'fr'; badgeFirst: boolean }) {
  const t = copy[locale];
  const k = useKit(true);
  const router = useRouter();
  const slot = gateScanSlot(access.userId, access.scope, deviceId), since = useRef(gateScanGeneration());
  const self = access.permissions.includes('m24:self_gate_scan'), attendant = access.permissions.includes('m24:gate_record');
  const canRead = access.permissions.includes('m24:self_workday_read');
  const [kind, setKind] = useState<ScanKind>(attendant && (badgeFirst || !self) ? 'BADGE' : 'GATE'), [direction, setDirection] = useState<Direction>('IN');
  const [permission, requestPermission] = useCameraPermissions(), [camera, setCamera] = useState(false), armed = useRef(false);
  const [pending, setPending] = useState<Crossing | null>(null), [message, setMessage] = useState<Msg | null>(null), [ready, setReady] = useState(false);
  const [receipt, setReceipt] = useState<{ direction: Direction; at: string; staffNumber: string } | null>(null), busy = useRef(false), active = useRef(false);
  const [workday, setWorkday] = useState<Workday | null>(null), [readError, setReadError] = useState(false), [revision, refresh] = useState(0), [network, setNetwork] = useState(false);
  const [expired, setExpired] = useState(() => access.expiresAt <= Date.now());
  useEffect(() => {
    const timer = setTimeout(() => { armed.current = false; setCamera(false); setWorkday(null); setReceipt(null); setExpired(true); }, Math.max(0, access.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [access.expiresAt]);
  useEffect(() => {
    active.current = true;
    let cancelled = false;
    readGateScan(slot).then((raw) => {
      if (cancelled) return;
      if (raw) { const item: unknown = JSON.parse(raw); if (!isCrossing(item)) throw new Error('invalid_pending'); setPending(item); setMessage('saved'); }
      setReady(true);
    }).catch(() => { if (!cancelled) setMessage('storage'); });
    return () => { active.current = false; armed.current = false; cancelled = true; };
  }, [slot]);
  useEffect(() => {
    let cancelled = false;
    if (!canRead || expired) return;
    void apiCall<Workday>(access.api, 'GET', '/me/workday').then((r) => {
      if (cancelled) return;
      if (r.ok && r.value && Array.isArray(r.value.shifts)) { setWorkday(r.value); setReadError(false); }
      else { setWorkday(null); setReadError(true); }
    });
    return () => { cancelled = true; };
  }, [access, canRead, revision, expired]);
  useEffect(() => {
    const origin = workday?.witnessOrigin;
    let sequence = 0;
    if (!origin) return;
    async function check() {
      const current = ++sequence;
      if (!access.api.token()) return;
      const nonce = (access.api.uuid() + access.api.uuid()).replace(/-/g, '');
      const value = await gatePost(origin!, 'network', nonce).catch(() => '');
      if (current === sequence) setNetwork(value === nonce);
    }
    void check();
    const timer = setInterval(check, 30000);
    return () => { ++sequence; clearInterval(timer); };
  }, [access, workday?.witnessOrigin]);
  const submit = useCallback(async (c: Crossing) => {
    if (busy.current || !active.current) return;
    busy.current = true; setMessage('busy'); setReceipt(null); setPending(c);
    // SM-04: saved through gateScanStore, which drops this write if sign-out or a wipe cleared the scans after this screen opened.
    const save = (item: Crossing) => saveGateScan(slot, JSON.stringify(item), since.current);
    try {
      await save(c);
      const r = await recordCrossing(access.api, c, witness, save, () => active.current && !!access.api.token());
      if (r.ok || !r.retry) await forgetGateScan(slot);
      if (!active.current) return;
      if (r.ok) { setPending(null); setReceipt(r.receipt); setMessage(null); refresh((v) => v + 1); }
      else { if (!r.retry) setPending(null); setMessage(r.reason); }
    } catch { if (active.current) setMessage('storage'); }
    finally { busy.current = false; }
  }, [access, slot]);
  async function open() {
    if (busy.current || pending || armed.current) return;
    try {
      if (!(permission?.granted || (await requestPermission()).granted)) { if (active.current) setMessage('permission'); return; }
      if (!active.current) return;
      setReceipt(null); setMessage(null); armed.current = true; setCamera(true);
    } catch { if (active.current) setMessage('permission'); }
  }
  function detected(data: string) {
    if (!armed.current) return;
    if (scanKind(data) !== kind) { setMessage('invalid'); return; }
    armed.current = false; setCamera(false);
    void submit({ scan: data, direction, key: access.api.uuid() });
  }
  const format = (date: string) => formatHospitalDate(new Date(date), workday?.timeZone ?? wireZone(), locale === 'fr', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const last = workday?.lastGate;
  const phone = Platform.OS === 'ios' || Platform.OS === 'android';
  const row = (label: string, value: string) => (
    <View accessible accessibilityLabel={label + ': ' + value} style={{ gap: 2 }}>
      <AppText variant="caption" color={k.muted}>{label}</AppText>
      <AppText weight="semibold" color={k.text}>{value}</AppText>
    </View>
  );
  return (
    <KScreen dark label={t.title}>
      <KHeading k={k} eyebrow={t.eyebrow} title={t.title} />
      {expired ? <KMessage k={k} error text={t.signIn} /> : null}
      {!self && !attendant && !canRead ? <KMessage k={k} error text={t.noAccess} /> : null}
      {workday ? (
        <KPanel k={k}>
          {row(t.id, workday.staffNumber)}
          {row(t.shifts, workday.shifts.length ? workday.shifts.map((s) => format(s.startsAt) + ' – ' + format(s.endsAt)).join('\n') : t.noShifts)}
          {last ? row(t.latest, (last.exitedAt ? t.out : t.in) + ' · ' + format(last.exitedAt ?? last.enteredAt)) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <AppText variant="caption" color={k.muted}>{t.network}</AppText>
            <KPill k={k} tone={workday.witnessOrigin && network ? 'success' : 'warning'} label={workday.witnessOrigin && network ? t.reachable : t.unknown} />
          </View>
        </KPanel>
      ) : null}
      {readError ? <KMessage k={k} error text={t.unavailable} /> : null}
      {!phone ? <KMessage k={k} error text={t.phoneOnly} /> : null}
      {phone && !expired && ready && (self || attendant) && !camera && !pending ? (
        <KPanel k={k}>
          {self && attendant ? <KTabs<ScanKind> k={k} tabs={[{ key: 'GATE', label: t.gate }, { key: 'BADGE', label: t.badge }]} value={kind} onChange={setKind} /> : null}
          <KTabs<Direction> k={k} tabs={[{ key: 'IN', label: t.IN }, { key: 'OUT', label: t.OUT }]} value={direction} onChange={setDirection} />
          <AppText color={k.text}>{t[kind]}</AppText>
          {kind === 'BADGE' && !managed ? <KMessage k={k} error text={t.managed} /> : null}
          <KButton k={k} icon={KI.qr} label={t.scan} onPress={() => void open()} />
        </KPanel>
      ) : null}
      {camera ? (
        <View style={{ gap: space(3) }}>
          <CameraView style={{ width: '100%', height: 260, borderRadius: radius.card, overflow: 'hidden' }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onMountError={() => { armed.current = false; setCamera(false); setMessage('permission'); }}
            onBarcodeScanned={({ data }) => detected(data)} />
          <KButton k={k} kind="ghost" label={t.cancel} onPress={() => { armed.current = false; setCamera(false); }} />
        </View>
      ) : null}
      {message ? <KMessage k={k} error={message !== 'busy'} text={t[message]} /> : null}
      {pending && message !== 'busy' && !expired ? <KButton k={k} icon={KI.refresh} label={t.again} onPress={() => void submit(pending)} /> : null}
      {receipt ? <KMessage k={k} text={(receipt.direction === 'IN' ? t.doneIn : t.doneOut) + ' · ' + t.id + ' ' + receipt.staffNumber + ' · ' + format(receipt.at)} /> : null}
      <KButton k={k} kind="ghost" label={t.myShifts} onPress={() => router.navigate('/(staff)/shifts' as never)} />
    </KScreen>
  );
}
