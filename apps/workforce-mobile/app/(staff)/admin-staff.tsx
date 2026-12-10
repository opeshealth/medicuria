/** AdminStaff design: Staff / Rooms / Rota tabs over a staff table (tablet) or stacked rows (phone).
 *  Full management: add staff (temp password shown once), edit name/email/phone/role,
 *  deactivate / reactivate, reset password, require password change at next sign-in. */
import React, { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit, usePoll } from '../../src/g7/kit';
import {
  createStaff, getStaff, linkBadge, requireStaffPasswordChange, resetStaffPassword, unlinkBadge, updateStaff, type StaffMember,
} from '../../src/g8/adminApi';
import { ApiError } from '../../src/api/client';

const S = {
  en: {
    eyebrow: 'Administration', title: 'Staff, rooms & rota', staff: 'Staff', rooms: 'Rooms', rota: 'Rota', name: 'Name', role: 'Role', twoStep: '2-step', status: 'Status',
    on: 'On', notSet: 'Not set', active: 'Active', inactive: 'Deactivated', locked: 'Locked', loading: 'Loading…', error: 'Could not load staff.', empty: 'No staff yet.',
    roles: { doctor: 'Doctor', nurse: 'Nurse', lab: 'Lab technician', pharmacist: 'Pharmacist', cashier: 'Cashier', security: 'Security / Gate', admin: 'Administrator' } as Record<string, string>,
    addStaff: 'Add staff member', editStaff: 'Edit staff member', fullName: 'Full name', email: 'Email', phone: 'Phone (optional)',
    roleLabel: 'Role', password: 'Password (optional — generated if empty)', save: 'Save', saving: 'Saving…', cancel: 'Cancel',
    tempTitle: 'Temporary password', tempHint: 'Shown only once. Give it to the staff member — they change it at first sign-in.',
    deactivated: 'Deactivated - sign-in refused, kept in history.', reactivated: 'Reactivated - can sign in again.',
    badgeTitle: 'Access card (badge)', badgeHint: 'The plastic card printed with AC-….. Its tap at the reception terminal clocks this person in/out.',
    badgeCode: 'Card code (AC-…)', badgeLink: 'Link card', badgeUnlink: 'Withdraw card', badgeLinked: 'Access card linked.', badgeUnlinked: 'Access card withdrawn.',
    resetPwd: 'Reset password', newTemp: 'New temporary password generated.', requirePwd: 'Require password change at next sign-in', requirePwdDone: 'The next sign-in will ask for a new password.',
    pickRole: 'Choose a role', account: 'Account', closeEdit: 'Close', deactivate: 'Deactivate account', reactivate: 'Reactivate account', done: 'Done',
  },
  fr: {
    eyebrow: 'Administration', title: 'Personnel, salles et planning', staff: 'Personnel', rooms: 'Salles', rota: 'Planning', name: 'Nom', role: 'Rôle', twoStep: '2 étapes', status: 'Statut',
    on: 'Activée', notSet: 'Non configurée', active: 'Actif', inactive: 'Désactivé', locked: 'Bloqué', loading: 'Chargement…', error: 'Impossible de charger le personnel.', empty: 'Aucun membre du personnel.',
    roles: { doctor: 'Médecin', nurse: 'Infirmier·e', lab: 'Technicien de labo', pharmacist: 'Pharmacien', cashier: 'Caissier', security: 'Sécurité / Entrée', admin: 'Administrateur' } as Record<string, string>,
    addStaff: 'Ajouter un membre', editStaff: 'Modifier le membre', fullName: 'Nom complet', email: 'E-mail', phone: 'Téléphone (facultatif)',
    roleLabel: 'Rôle', password: 'Mot de passe (facultatif — généré sinon)', save: 'Enregistrer', saving: 'Enregistrement…', cancel: 'Annuler',
    tempTitle: 'Mot de passe temporaire', tempHint: 'Affiché une seule fois. Transmettez-le au membre — il le change à la première connexion.',
    deactivated: 'Désactivé - connexion refusée, historique conservé.', reactivated: 'Réactivé - peut se connecter à nouveau.',
    badgeTitle: 'Carte d’accès (badge)', badgeHint: 'La carte plastique AC-…. Son passage au terminal d’accueil pointe l’arrivée / la sortie.',
    resetPwd: 'Réinitialiser le mot de passe', newTemp: 'Nouveau mot de passe temporaire généré.', requirePwd: 'Exiger un nouveau mot de passe à la prochaine connexion', requirePwdDone: 'La prochaine connexion demandera un nouveau mot de passe.',
    badgeCode: 'Code de la carte (AC-…)', badgeLink: 'Lier la carte', badgeUnlink: 'Retirer la carte', badgeLinked: 'Carte d’accès liée.', badgeUnlinked: 'Carte d’accès retirée.',
    pickRole: 'Choisir un rôle', account: 'Compte', closeEdit: 'Fermer', deactivate: 'Désactiver le compte', reactivate: 'Réactiver le compte', done: 'Terminé',
  },
};

const ALL_ROLES = ['doctor', 'nurse', 'ward_nurse', 'lab', 'radiologist', 'sonographer', 'pediatrician', 'obstetrician', 'pharmacist', 'cashier', 'security', 'admin'];

const initials = (n: string) => n.split(/\s+/).map((w) => w.replace(/[^A-Za-zÀ-ÿ]/g, '')[0] ?? '').join('').slice(0, 2).toUpperCase();
const COLS = [2, 1.2, 1, 1];

function SecretBox({ title, hint, secret, onDone }: { title: string; hint: string; secret: string; onDone: () => void }) {
  const k = useKit(true);
  return (
    <View style={{ gap: space(2), padding: space(4), borderRadius: 18, backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.p.iceCyan }}>
      <AppText weight="bold" accessibilityRole="header" color={k.text}>{title}</AppText>
      <AppText variant="secondary" color={k.soft}>{hint}</AppText>
      <AppText weight="bold" style={{ fontFamily: 'Courier', fontSize: 22, letterSpacing: 2, color: k.hc ? '#000000' : k.p.iceCyan, textAlign: 'center' }}>{secret}</AppText>
      <KButton k={k} label="OK" onPress={onDone} />
    </View>
  );
}

function StaffForm({ k, s, editing, onDone, onCancel }: {
  k: ReturnType<typeof useKit>; s: typeof S.en; editing: StaffMember | null;
  onDone: (secret: string | null, message: string) => void; onCancel: () => void;
}) {
  const { language } = useA11y();
  const [name, setName] = useState(editing?.name ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [role, setRole] = useState<string>(editing?.role ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roleWord = (r: string) => s.roles[r] ?? r;

  async function save() {
    setBusy(true); setError(null);
    try {
      if (editing) {
        await updateStaff(editing.id, { name: name.trim(), email: email.trim(), phone: phone.trim() || null, role, is_active: editing.is_active, version: editing.version });
        onDone(null, `${name.trim()} ${language === 'fr' ? 'mis à jour.' : 'updated.'}`);
      } else {
        const r = await createStaff({ name: name.trim(), email: email.trim(), phone: phone.trim() || undefined, role, password: password.trim() || undefined });
        onDone(r.temporary_password, `${name.trim()} ${language === 'fr' ? 'créé.' : 'created.'}`);
      }
    } catch (e) { setError(e instanceof ApiError ? e.message : s.error); } finally { setBusy(false); }
  }

  const field = (label: string, value: string, onChange: (v: string) => void, opts?: { autoCapitalize?: 'none' | 'words' | 'characters'; keyboardType?: 'default' | 'email-address' | 'phone-pad' }) => (
    <View style={{ gap: 6 }}>
      <AppText variant="caption" weight="bold" color={k.soft} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</AppText>
      <TextInput
        value={value} onChangeText={onChange} accessibilityLabel={label}
        autoCapitalize={opts?.autoCapitalize ?? 'words'} keyboardType={opts?.keyboardType ?? 'default'}
        autoCorrect={false}
        style={{ minHeight: minTarget, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.p.slate, borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: k.hc ? '#000000' : k.text, backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial }}
      />
    </View>
  );

  return (
    <View style={{ gap: space(3) }}>
      {field(s.fullName, name, setName)}
      {field(s.email, email, setEmail, { autoCapitalize: 'none', keyboardType: 'email-address' })}
      {field(s.phone, phone, setPhone, { autoCapitalize: 'none', keyboardType: 'phone-pad' })}
      <View style={{ gap: 6 }}>
        <AppText variant="caption" weight="bold" color={k.soft} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{s.roleLabel}</AppText>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
          {ALL_ROLES.map((r) => {
            const on = role === r;
            return (
              <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={roleWord(r)}
                onPress={() => setRole(r)}
                style={{ minHeight: minTarget, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? (k.hc ? '#000000' : k.p.iceCyan) : k.p.slate, backgroundColor: on && !k.hc ? k.p.imperial : 'transparent' }}>
                <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={on ? (k.hc ? '#000000' : k.p.glacier) : k.soft}>{roleWord(r)}</AppText>
              </Pressable>
            );
          })}
        </View>
      </View>
      {!editing ? field(s.password, password, setPassword, { autoCapitalize: 'none' }) : null}
      <View style={{ flexDirection: 'row', gap: space(2) }}>
        <KButton k={k} kind="ghost" label={s.cancel} onPress={onCancel} style={{ flex: 1 }} />
        <KButton k={k} label={busy ? s.saving : s.save} loading={busy} disabled={busy || !name.trim() || !email.trim() || !role} onPress={save} style={{ flex: 1 }} />
      </View>
      {error ? <KMessage k={k} text={error} error /> : null}
    </View>
  );
}

function EditSheet({ k, s, member, onChanged, onClose }: { k: ReturnType<typeof useKit>; s: typeof S.en; member: StaffMember; onChanged: (secret: string | null, message: string) => void; onClose: () => void }) {
  const { language } = useA11y();
  const [password, setPassword] = useState('');
  const [badgeCode, setBadgeCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  const bidi = (en: string, fr: string) => (language === 'fr' ? fr : en);

  return (
    <View style={{ gap: space(3) }}>
      {/* Badge: the staff access card (taps clock in/out at reception) */}
      <View style={{ gap: space(1.5), borderWidth: k.hc ? 2 : 1.5, borderColor: k.hc ? '#000000' : k.p.slate, borderRadius: 14, padding: 12 }}>
        <AppText variant="caption" weight="bold" color={k.muted} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{s.badgeTitle}</AppText>
        <AppText variant="secondary" color={k.soft}>{s.badgeHint}</AppText>
        {member.badge ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <AppText weight="bold" color={k.text} style={{ fontFamily: 'Courier', fontSize: 16 }}>{member.badge}</AppText>
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="button" accessibilityLabel={s.badgeUnlink} disabled={busy}
              onPress={() => run(async () => { await unlinkBadge(member.id as number); onChanged(null, s.badgeUnlinked); })}
              style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? '#000000' : k.p.danger }}>
              <AppText weight="semibold" color={k.hc ? '#000000' : k.p.danger}>{s.badgeUnlink}</AppText>
            </Pressable>
          </View>
        ) : (
          <>
            <KField k={k} label={s.badgeCode} value={badgeCode} onChangeText={(v) => setBadgeCode(v.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} />
            <KButton k={k} label={s.badgeLink} disabled={busy || badgeCode.trim().length < 6}
              onPress={() => run(async () => {
                const linked = await linkBadge(member.id as number, badgeCode.trim());
                setNote(bidi(`Badge ${linked.code} linked — tap it at reception to clock in/out.`, `Badge ${linked.code} lié — tappez-le à l’accueil pour pointer.`));
                onChanged(null, s.badgeLinked);
              })} />
          </>
        )}
        {note ? <AppText variant="caption" color={k.soft}>{note}</AppText> : null}
      </View>

      <KButton k={k} kind="ghost" label={s.resetPwd} disabled={busy} onPress={() => run(async () => {
        const r = await resetStaffPassword(member.id, password.trim() || undefined);
        onChanged(r.temporary_password, s.newTemp);
      })} />
      <KField k={k} label={s.password} value={password} onChangeText={setPassword} />
      <KButton k={k} kind="ghost" label={s.requirePwd} disabled={busy} onPress={() => run(async () => {
        await requireStaffPasswordChange(member.id);
        onChanged(null, s.requirePwdDone);
      })} />
      <KButton k={k} kind={member.is_active ? 'alarm' : 'primary'} icon={member.is_active ? undefined : undefined} label={member.is_active ? s.deactivate : s.reactivate} disabled={busy}
        onPress={() => run(async () => {
          const m = await updateStaff(member.id, { is_active: !member.is_active, version: member.version });
          onChanged(null, m.is_active ? s.reactivated : s.deactivated);
        })} />
      <KButton k={k} kind="ghost" label={s.cancel} onPress={onClose} />
    </View>
  );
}

export default function AdminStaff() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const closeForm = useCallback(() => { setFormOpen(false); setEditing(null); }, []);

  const load = useCallback(async () => {
    try { setStaff(await getStaff()); setError(false); } catch { setError(true); }
  }, []);
  usePoll(load, 60_000);

  async function onSaved(secret: string | null, message: string) {
    closeForm();
    setFlash(message);
    if (secret) setSecret(secret);
    await load();
  }

  const line = k.hc ? '#000000' : k.p.imperial;
  const tabs: { label: string; sel: boolean; go?: string }[] = [
    { label: s.staff, sel: true }, { label: s.rooms, sel: false, go: '/(staff)/nurse-rooms' }, { label: s.rota, sel: false, go: '/(staff)/timetable' },
  ];
  const statusOf = (m: StaffMember) => (m.locked ? s.locked : m.is_active ? s.active : s.inactive);

  return (
    <KScreen dark label={s.title}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 200 }}>
          <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: 13 }}>{s.eyebrow}</AppText>
          <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{s.title}</AppText>
        </View>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 4, borderRadius: 14, backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
          {tabs.map((t) => (
            <Pressable key={t.label} accessibilityRole="tab" accessibilityState={{ selected: t.sel }} accessibilityLabel={t.label}
              onPress={() => t.go && router.push(t.go as never)}
              style={{ minHeight: minTarget, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center', backgroundColor: t.sel ? (k.hc ? '#000000' : k.p.imperial) : 'transparent' }}>
              <AppText variant="secondary" weight="semibold" color={t.sel ? (k.hc ? '#FFFFFF' : k.p.glacier) : k.muted} style={{ fontSize: 14 }}>{t.label}</AppText>
            </Pressable>
          ))}
        </View>
      </View>

      <KButton k={k} label={s.addStaff} onPress={() => { setEditing(null); setFormOpen(true); }} />
      {flash ? <KMessage k={k} text={flash} /> : null}
      {error ? <KMessage k={k} text={s.error} error /> : null}
      {!staff && !error ? <AppText color={k.muted}>{s.loading}</AppText> : null}

      {secret ? (
        <SecretBox title={editing ? s.newTemp : s.tempTitle} hint={s.tempHint} secret={secret} onDone={() => setSecret(null)} />
      ) : null}

      {/* Add / staff detail + edit (tap a row: profile edit + account actions) */}
      <Modal visible={formOpen || !!editing} animationType="slide" onRequestClose={closeForm}>
        {/* key: fresh form state whenever a different member (or "add") opens */}
        <View key={editing?.id ?? 'add'} style={{ flex: 1, backgroundColor: k.hc ? '#FFFFFF' : k.p.nightNavy, paddingTop: space(6), paddingHorizontal: space(4) }}>
          <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
            <AppText variant="title" accessibilityRole="header" color={k.text}>{editing?.name ?? s.addStaff}</AppText>
            <AppText variant="caption" weight="semibold" color={k.accent} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{editing ? s.editStaff : s.addStaff}</AppText>
            {!editing ? <KMessage k={k} text={s.pickRole} /> : null}
            <StaffForm k={k} s={s} editing={editing} onDone={onSaved} onCancel={closeForm} />
            {editing ? (
              <View style={{ gap: space(2), paddingTop: space(2), borderTopWidth: 1, borderTopColor: k.hc ? '#000000' : k.p.imperial }}>
                <AppText variant="caption" weight="bold" color={k.muted} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{s.account}</AppText>
                <EditSheet k={k} s={s} member={editing} onChanged={onSaved} onClose={closeForm} />
              </View>
            ) : null}
          </ScrollView>
          <KButton k={k} kind="ghost" label={s.closeEdit} onPress={closeForm} />
        </View>
      </Modal>

      {staff ? (
        <View style={{ backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderRadius: 20, overflow: 'hidden', borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
          {tablet ? (
            <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 18, backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial, gap: space(2) }}>
              {[s.name, s.role, s.twoStep, s.status].map((h, i) => (
                <AppText key={h} variant="caption" weight="bold" color={k.hc ? '#000000' : k.p.silverMist} style={{ flex: COLS[i], fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase' }}>{h}</AppText>
              ))}
            </View>
          ) : null}
          {staff.length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
          {staff.map((m, i) => {
            const role = s.roles[m.role] ?? m.role;
            const tf = m.two_factor_enabled ? s.on : s.notSet;
            const st = statusOf(m);
            const avatar = (
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: k.hc ? '#000000' : k.p.techBlue, alignItems: 'center', justifyContent: 'center' }}>
                <AppText variant="caption" weight="bold" color={k.hc ? '#FFFFFF' : k.p.glacier} style={{ fontSize: 13 }}>{initials(m.name)}</AppText>
              </View>
            );
            const row = (
              <>
                {tablet ? (
                  <>
                    <View style={{ flex: COLS[0], flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {avatar}
                      <View style={{ flexShrink: 1 }}>
                        <AppText color={k.text} style={{ fontSize: 15, flexShrink: 1 }} numberOfLines={1}>{m.name}</AppText>
                        {m.staff_id ? <AppText variant="caption" color={k.soft} style={{ fontFamily: 'Courier', fontSize: 12 }}>{m.staff_id}</AppText> : null}
                      </View>
                    </View>
                    <AppText color={k.soft} style={{ flex: COLS[1], fontSize: 15 }}>{role}</AppText>
                    <AppText variant="caption" color={k.soft} style={{ flex: COLS[2], fontSize: 13 }}>{tf}</AppText>
                    <AppText variant="caption" weight="semibold" color={m.is_active ? k.text : k.muted} style={{ flex: COLS[3], fontSize: 13 }}>{st}</AppText>
                  </>
                ) : (
                  <>
                    {avatar}
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText weight="semibold" color={k.text} style={{ fontSize: 15 }} numberOfLines={1}>{m.name}{m.staff_id ? <AppText variant="caption" weight="bold" color={k.accent} style={{ fontFamily: 'Courier' }}> · {m.staff_id}</AppText> : null}</AppText>
                      <AppText variant="caption" color={k.muted} style={{ fontSize: 13 }}>{role} · {s.twoStep}: {tf}</AppText>
                    </View>
                    <AppText variant="caption" weight="semibold" color={m.is_active ? k.text : k.muted} style={{ fontSize: 13, flexShrink: 0 }}>{st}</AppText>
                  </>
                )}
              </>
            );
            return (
              <Pressable key={String(m.id)} accessibilityRole="button" accessibilityLabel={`${m.name}, ${role}, ${s.twoStep} ${tf}, ${st}`}
                onPress={() => setEditing(m)}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: tablet ? space(2) : 10, paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: i === 0 && !tablet ? 0 : 1, borderTopColor: line, opacity: pressed ? 0.75 : 1, backgroundColor: m.is_active ? 'transparent' : (k.hc ? '#FFFFFF' : 'rgba(0,0,0,0.25)') }]}>
                {row}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </KScreen>
  );
}
