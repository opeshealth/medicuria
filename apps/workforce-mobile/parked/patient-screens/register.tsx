import React, { useRef, useState } from 'react';
import { Image, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, Button, Icon, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { setToken } from '../../src/api/client';
import { verifyOtp } from '../patient-code/shared/api';
import { setPatientSession } from '../../src/shell';
import { minTarget, space } from '../../src/theme';
import { useT } from '../patient-code/words/booking';
import { useT as usePatientT } from '../patient-code/shared/hooks';
import { register } from '../patient-code/booking/api';
import { ErrorCard, errMsg, useAnnounce } from '../patient-code/booking/ui';
import { CheckRow, PatientField, Segment } from '../patient-code/shared/form';
import { OtpStep } from '../patient-code/shared/OtpStep';

type Sex = 'male' | 'female';
type Marital = 'single' | 'married' | 'divorced' | 'widowed' | 'separated' | 'other';
type Relation = 'spouse' | 'father' | 'mother' | 'parent' | 'sibling' | 'child' | 'friend' | 'guardian' | 'other';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const MARITAL: Marital[] = ['single', 'married', 'divorced', 'widowed', 'separated'];
const RELATIONS: Relation[] = ['spouse', 'father', 'mother', 'sibling', 'child', 'friend', 'guardian', 'other'];

/** Chip row of choices (blood group, marital status, relationship). */
function Chips<T extends string>({ label, value, options, words, onPick }: {
  label: string; value: T | null; options: readonly T[]; words: Record<string, string>; onPick: (v: T | null) => void;
}) {
  const { palette, highContrast, haptic } = useA11y();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="secondary" weight="semibold" color={highContrast ? '#000' : palette.clinicalNavy}>{label}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
        {options.map((o) => {
          const on = value === o;
          return (
            <Pressable
              key={o}
              accessibilityRole="radio"
              accessibilityLabel={words[o] ?? o}
              accessibilityState={{ selected: on }}
              onPress={() => { haptic('tap'); onPick(on ? null : o); }}
              style={{
                minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 22,
                borderWidth: on || highContrast ? 2 : 1,
                borderColor: highContrast ? '#000' : on ? palette.techBlue : palette.silverMist,
                backgroundColor: on && !highContrast ? palette.techBlue : palette.white,
              }}
            >
              <AppText weight={on ? 'bold' : 'regular'} color={highContrast ? '#000' : on ? '#FFF' : palette.clinicalNavy}>{words[o] ?? o}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Camera sheet: one optional face photo, small so it fits the record as a data URI. */
function CameraSheet({ onClose, onShot, labels }: {
  onClose: () => void; onShot: (dataUri: string) => void;
  labels: { title: string; action: string; close: string; allow: string; why: string };
}) {
  const [permission, request] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);

  async function shot() {
    if (busy) return;
    setBusy(true);
    try {
      let b64: string | undefined;
      const first = await ref.current?.takePictureAsync({ base64: true, quality: 0.55 });
      if (first?.base64) b64 = first.base64;
      // Keep the data URI well under what the server accepts (~300 KB decoded).
      if (b64 && b64.length > 360000) {
        const second = await ref.current?.takePictureAsync({ base64: true, quality: 0.3 });
        if (second?.base64) b64 = second.base64;
      }
      if (b64) onShot(`data:image/jpeg;base64,${b64}`);
      onClose();
    } finally { setBusy(false); }
  }

  if (!permission?.granted) {
    return (
      <Modal visible animationType="fade" onRequestClose={onClose}>
        <View style={{ flex: 1, backgroundColor: '#051F33', alignItems: 'center', justifyContent: 'center', gap: space(3), padding: space(6) }}>
          <Icon name="camera" size={36} color="#C3D2E0" />
          <AppText variant="title" color="#F3F7F9" accessibilityRole="header" center>{labels.title}</AppText>
          <AppText color="#B9C0C9" center>{labels.why}</AppText>
          <Button size="large" label={labels.allow} onPress={() => request()} />
          <Button variant="secondary" label={labels.close} onPress={onClose} />
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#051F33' }}>
        <CameraView ref={ref} style={{ flex: 1 }} facing="front" pictureSize="640x480" accessibilityLabel={labels.title} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(6), paddingVertical: space(5), paddingBottom: space(9) }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.close}
            onPress={onClose}
            hitSlop={6}
            style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#104766', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="close" size={22} color="#F3F7F9" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.action}
            accessibilityState={{ busy }}
            onPress={shot}
            disabled={busy}
            style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: '#FFFFFF', borderWidth: 5, borderColor: '#12A594', alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}
          />
          <View style={{ width: 52 }} />
        </View>
      </View>
    </Modal>
  );
}

/** PatientRegister + PatientOtp designs, with the full identity + emergency contact. */
export default function RegisterScreen() {
  const tr = useT();
  const pt = usePatientT();
  const router = useRouter();
  const announce = useAnnounce();
  const { textScale, palette, highContrast } = useA11y();
  const wide = useWindowDimensions().width >= 768;
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [address, setAddress] = useState('');
  const [profession, setProfession] = useState('');
  const [blood, setBlood] = useState<string | null>(null);
  const [allergies, setAllergies] = useState('');
  const [marital, setMarital] = useState<Marital | null>(null);
  const [ecName, setEcName] = useState('');
  const [ecPhone, setEcPhone] = useState('');
  const [ecRelation, setEcRelation] = useState<Relation | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [care, setCare] = useState(false);
  const [sms, setSms] = useState(true);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fail(m: string) { setError(m); announce(m); }

  async function submit() {
    if (!name.trim() || phone.trim().length < 7 || !care) return fail(tr.missing);
    if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob.trim())) return fail(tr.badDob);
    if (!address.trim() || !profession.trim() || !marital || !blood) return fail(tr.missingMore);
    if (!ecName.trim() || ecPhone.trim().replace(/[^0-9]/g, '').length < 7 || !ecRelation) {
      return fail(!ecName.trim() || ecPhone.trim().replace(/[^0-9]/g, '').length < 7 || !ecRelation ? tr.missingMore : tr.phoneBad);
    }
    setError(null);
    setBusy(true);
    try {
      const r = await register({
        full_name: name.trim(), phone: phone.trim(), email: email.trim() || undefined, gender: sex ?? undefined, dob: dob.trim(),
        address: address.trim() || undefined, profession: profession.trim() || undefined,
        blood_group: blood && blood !== '?' ? blood : undefined,
        allergies: allergies.trim() || undefined, marital_status: marital ?? undefined,
        emergency_contact_name: ecName.trim() || undefined, emergency_contact_phone: ecPhone.trim() || undefined,
        emergency_contact_relation: ecRelation ?? undefined, photo: photo ?? undefined,
        consent: { care, sms_notifications: sms },
      });
      setChallenge(r.challenge_id);
      setSentTo(r.destination ?? phone);
      announce(tr.codeSent(r.destination ?? phone));
    } catch (e) { fail(errMsg(e, tr.error)); } finally { setBusy(false); }
  }

  async function verify() {
    if (!challenge) return;
    setBusy(true); setError(null);
    try {
      await setToken(await verifyOtp(challenge, code.trim()));
      setPatientSession(name.trim());
      router.replace('/(patient)/home' as never);
    } catch (e) { fail(errMsg(e, tr.error)); } finally { setBusy(false); }
  }

  const bloodWords: Record<string, string> = { ...Object.fromEntries(BLOOD.map((b) => [b, b])), '?': tr.bloodUnknown };
  const relWords = tr.relation;
  const maritalWords: Record<string, string> = { single: tr.single, married: tr.married, divorced: tr.divorced, widowed: tr.widowed, separated: tr.separated, other: tr.other };

  return (
    <Screen accessibilityLabel={tr.registerTitle}>
      <View style={{ width: '100%', maxWidth: wide ? 560 : undefined, alignSelf: 'center', gap: 14, flexGrow: 1, paddingTop: space(2) }}>
        {camera && (
          <CameraSheet
            onClose={() => setCamera(false)}
            onShot={(uri) => setPhoto(uri)}
            labels={{ title: tr.photoTitle, action: tr.photoTake, close: tr.photoRemove, allow: tr.photoAllow, why: tr.photoOptional }}
          />
        )}
        {challenge ? (
          <OtpStep
            destination={sentTo}
            code={code}
            onChangeCode={setCode}
            onVerify={verify}
            onResend={submit}
            onBack={() => { setChallenge(null); setCode(''); setError(null); }}
            busy={busy}
            error={error}
          />
        ) : (
          <>
            <AppText variant="title" style={{ fontSize: 28 * textScale }} accessibilityRole="header">{tr.registerTitle}</AppText>
            <AppText color={palette.slate}>{pt.registerSub}</AppText>
            <View style={{ gap: 14, paddingTop: space(1) }}>
              <PatientField label={tr.fullName} value={name} onChangeText={setName} autoComplete="name" textContentType="name" />
              <PatientField label={tr.dob} value={dob} onChangeText={setDob} placeholder="1990-04-02" keyboardType="numbers-and-punctuation" autoComplete="birthdate-full" />
              <PatientField label={tr.phone} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="+237 6XX XXX XXX" />
              <PatientField label={tr.email} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="name@example.com" />
              <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={tr.sex}>
                <AppText variant="secondary" weight="semibold" color={highContrast ? '#000' : palette.clinicalNavy}>{tr.sex}</AppText>
                <View style={{ flexDirection: 'row', gap: space(2) }}>
                  {(['female', 'male'] as Sex[]).map((s) => <Segment key={s} label={tr[s]} selected={sex === s} onPress={() => setSex(s)} />)}
                </View>
              </View>
              <PatientField label={tr.address} value={address} onChangeText={setAddress} placeholder={tr.addressPh} autoComplete="street-address" />
              <PatientField label={tr.profession} value={profession} onChangeText={setProfession} placeholder={tr.professionPh} />
              <Chips
                label={tr.bloodGroupField}
                value={blood}
                options={[...BLOOD, '?'] as const}
                words={bloodWords}
                onPick={setBlood}
              />
              <PatientField label={tr.allergiesField} value={allergies} onChangeText={setAllergies} placeholder={tr.allergiesPh} multiline />
              <Chips label={tr.maritalStatus} value={marital} options={MARITAL} words={maritalWords} onPick={setMarital} />

              <View style={{ gap: 10, borderWidth: 1.5, borderColor: highContrast ? '#000' : palette.silverMist, borderRadius: 18, padding: space(3) }}>
                <AppText variant="secondary" weight="bold" accessibilityRole="header" color={highContrast ? '#000' : palette.clinicalNavy}>{tr.emergencySection}</AppText>
                <AppText color={palette.slate}>{tr.emergencyHint}</AppText>
                <PatientField label={tr.emergencyName} value={ecName} onChangeText={setEcName} />
                <PatientField label={tr.emergencyPhone} value={ecPhone} onChangeText={setEcPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="+237 6XX XXX XXX" />
                <Chips label={tr.emergencyRelation} value={ecRelation} options={RELATIONS} words={relWords} onPick={setEcRelation} />
              </View>

              {/* Optional photo: shown as a tile; capture only when the patient decides to. */}
              <View style={{ gap: 8 }}>
                <AppText variant="secondary" color={palette.slate}>{tr.photoOptional}</AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={photo ? tr.photoRetake : tr.photoAdd}
                  onPress={() => setCamera(true)}
                  style={{
                    minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3),
                    borderWidth: 1.5, borderStyle: 'dashed', borderColor: highContrast ? '#000' : palette.steelGrey,
                    borderRadius: 18, padding: space(3), backgroundColor: palette.white,
                  }}
                >
                  {photo ? (
                    <Image source={{ uri: photo }} style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: palette.silverMist }} accessibilityIgnoresInvertColors />
                  ) : (
                    <Icon name="camera" size={26} color={highContrast ? '#000' : palette.techBlue} />
                  )}
                  <AppText weight="semibold" color={highContrast ? '#000' : palette.clinicalNavy}>{photo ? tr.photoRetake : tr.photoAdd}</AppText>
                  <View style={{ flex: 1 }} />
                  {photo && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr.photoRemove}
                      onPress={() => setPhoto(null)}
                      hitSlop={6}
                      style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: highContrast ? '#000' : palette.silverMist }}
                    >
                      <Icon name="close" size={18} color={highContrast ? '#000' : palette.danger} />
                    </Pressable>
                  )}
                </Pressable>
              </View>

              <CheckRow label={tr.consentCare} value={care} onChange={setCare} />
              <CheckRow label={tr.consentSms} value={sms} onChange={setSms} />
              {!!error && <ErrorCard text={error} retry={tr.retry} />}
            </View>
            <View style={{ flexGrow: 1 }} />
            <Button size="large" label={tr.createAccount} onPress={submit} loading={busy} />
            <Button variant="secondary" label={tr.haveAccount} onPress={() => router.replace('/(patient)/sign-in' as never)} />
          </>
        )}
      </View>
    </Screen>
  );
}
