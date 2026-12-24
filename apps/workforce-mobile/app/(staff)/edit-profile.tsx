/** A person changes their own contact details, as human resources keeps them. */
import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, Button, Icon, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { useT } from '../../src/i18n/profile';
import { ErrorCard, errMsg } from '../../src/components/ErrorCard';
import { errorText } from '../../src/consult/text';
import { LabelledField } from '../../src/components/LabelledField';
import { getStaffProfile, NotLinkedToHr, updateStaffProfile } from '../../src/profile/api';

/** HR keeps no field for these yet (about, marital status, religion, years, photo): asking for them would lose what the person types. Turn on when it does. */
const HR_KEEPS_PERSONAL = false;
/** The service's own rule for a phone number. */
const PHONE = /^\+?[0-9][0-9 ().-]{4,28}$/;

const MARITAL = ['single', 'married', 'divorced', 'widowed', 'separated', 'other'] as const;

function Chips({ label, value, options, words, onPick }: { label: string; value: string | null; options: readonly string[]; words: Record<string, string>; onPick: (v: string | null) => void }) {
  const { palette, highContrast, haptic } = useA11y();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <AppText variant="secondary" weight="semibold" color={highContrast ? colors.ink : palette.clinicalNavy}>{label}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1.5) }}>
        {options.map((o) => {
          const on = value === o;
          return (
            <Pressable key={o} accessibilityRole="radio" accessibilityLabel={words[o] ?? o} accessibilityState={{ selected: on }}
              onPress={() => { haptic('tap'); onPick(on ? null : o); }}
              style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 22,
                borderWidth: on || highContrast ? 2 : 1,
                borderColor: highContrast ? colors.ink : on ? palette.techBlue : palette.silverMist,
                backgroundColor: on && !highContrast ? palette.techBlue : palette.white }}>
              <AppText weight={on ? 'bold' : 'regular'} color={highContrast ? colors.ink : on ? colors.white : palette.clinicalNavy}>{words[o] ?? o}</AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function CameraSheet({ onClose, onShot, labels }: { onClose: () => void; onShot: (u: string) => void; labels: { title: string; action: string; close: string; allow: string; why: string } }) {
  const [permission, request] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  async function shot() {
    if (busy) return; setBusy(true);
    try {
      let b64: string | undefined;
      const first = await ref.current?.takePictureAsync({ base64: true, quality: 0.55 });
      if (first?.base64) b64 = first.base64;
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
        <View style={{ flex: 1, backgroundColor: colors.nightNavy, alignItems: 'center', justifyContent: 'center', gap: space(3), padding: space(6) }}>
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
      <View style={{ flex: 1, backgroundColor: colors.nightNavy }}>
        <CameraView ref={ref} style={{ flex: 1 }} facing="front" pictureSize="640x480" accessibilityLabel={labels.title} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(6), paddingVertical: space(5), paddingBottom: space(9) }}>
          <Pressable accessibilityRole="button" accessibilityLabel={labels.close} onPress={onClose} hitSlop={6} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.imperial, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" size={22} color="#F3F7F9" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={labels.action} accessibilityState={{ busy }} onPress={shot} disabled={busy} style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: colors.white, borderWidth: 5, borderColor: colors.cyan, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }} />
          <View style={{ width: 52 }} />
        </View>
      </View>
    </Modal>
  );
}

export default function StaffEditProfile() {
  const t = useT();
  const router = useRouter();
  const { palette, highContrast, textScale, language } = useA11y();
  const wide = useWindowDimensions().width >= 768;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [about, setAbout] = useState('');
  const [address, setAddress] = useState('');
  const [marital, setMarital] = useState<string | null>(null);
  const [religion, setReligion] = useState('');
  const [field, setField] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [license, setLicense] = useState('');
  const [years, setYears] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [unread, setUnread] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const words = (e: unknown, fallback: string) => (e instanceof NotLinkedToHr ? t.notLinked : errMsg({ message: errorText(e, language) }, fallback));

  useEffect(() => {
    (async () => {
      try {
        const p = await getStaffProfile();
        setName(p.name ?? '');
        setPhone(p.phone ?? '');
        setAbout(p.about ?? '');
        setAddress(p.address ?? '');
        setMarital(p.marital_status ?? null);
        setReligion(p.religion ?? '');
        setField(p.professional_field ?? '');
        setSpecialty(p.specialty ?? '');
        setLicense(p.license_number ?? '');
        setYears(p.years_experience != null ? String(p.years_experience) : '');
        setPhoto(p.photo ?? null);
        setUnread(null);
      } catch (e) { setUnread(words(e, t.loadError)); } finally { setLoaded(true); }
    })();
    // Read once, and again only when asked: a change of language must not replace what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again]);

  function fail(m: string) { setError(m); }

  async function save() {
    if (!name.trim()) return fail(t.nameNeeded);
    if (phone.trim() && !PHONE.test(phone.trim())) return fail(t.phoneWrong);
    setError(null); setBusy(true);
    try {
      await updateStaffProfile({
        name: name.trim(), phone: phone.trim(), photo: photo ?? undefined,
        about: about.trim() || undefined, address: address.trim(),
        marital_status: marital ?? undefined, religion: religion.trim() || undefined,
        professional_field: field.trim() || undefined, specialty: specialty.trim() || undefined,
        license_number: license.trim() || undefined,
        years_experience: years.trim() ? Number(years) : undefined,
      });
      router.back();
    } catch (e) { fail(words(e, t.profileNotSaved)); } finally { setBusy(false); }
  }

  if (!loaded) return <Screen accessibilityLabel={t.profile}><AppText>{t.loading}</AppText></Screen>;
  // Without the present details a save could empty them, so the form opens only once they are read.
  if (unread) {
    return (
      <Screen accessibilityLabel={t.profile}>
        <ErrorCard text={unread} retry={t.retry} onRetry={() => { setLoaded(false); setAgain(again + 1); }} />
        <Button variant="secondary" label={t.back} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen accessibilityLabel={t.profile}>
      <View style={{ width: '100%', maxWidth: wide ? 560 : undefined, alignSelf: 'center', gap: 14, flexGrow: 1, paddingTop: space(2) }}>
        <AppText variant="title" style={{ fontSize: typeScale.title * textScale }} accessibilityRole="header">{t.profile}</AppText>
        <View style={{ gap: 14, paddingTop: space(1) }}>
          <LabelledField label={t.fullName} value={name} onChangeText={setName} autoComplete="name" maxLength={120} />
          <LabelledField label={t.phoneNumber} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} />
          <LabelledField label={t.address} value={address} onChangeText={setAddress} maxLength={200} />
          {HR_KEEPS_PERSONAL ? <>
          <LabelledField label={t.about} value={about} onChangeText={setAbout} multiline />
          <Chips label={t.maritalStatus} value={marital} options={MARITAL as unknown as readonly string[]} words={t.maritalWords} onPick={setMarital} />
          <LabelledField label={t.religion} value={religion} onChangeText={setReligion} />
          </> : null}
          <LabelledField label={t.profField} value={field} onChangeText={setField} editable={HR_KEEPS_PERSONAL} />
          <LabelledField label={t.specialty} value={specialty} onChangeText={setSpecialty} editable={HR_KEEPS_PERSONAL} />
          <LabelledField label={t.licenseNumber} value={license} onChangeText={setLicense} editable={HR_KEEPS_PERSONAL} />
          {HR_KEEPS_PERSONAL ? <>
          <LabelledField label={t.yearsExp} value={years} onChangeText={(v) => setYears(v.replace(/[^0-9]/g, '').slice(0, 2))} keyboardType="number-pad" />
          <View style={{ gap: 8 }}>
            <AppText variant="secondary" color={palette.slate}>{t.optionalPhoto}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={photo ? t.changePhoto : t.addPhoto} onPress={() => setCamera(true)}
              style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), borderWidth: 1.5, borderStyle: 'dashed', borderColor: highContrast ? colors.ink : palette.steelGrey, borderRadius: 18, padding: space(3), backgroundColor: palette.white }}>
              {photo ? <Image source={{ uri: photo }} style={{ width: 56, height: 56, borderRadius: 14 }} accessibilityIgnoresInvertColors /> : <Icon name="camera" size={26} color={highContrast ? colors.ink : palette.techBlue} />}
              <AppText weight="semibold" color={highContrast ? colors.ink : palette.clinicalNavy}>{photo ? t.changePhoto : t.addPhoto}</AppText>
              <View style={{ flex: 1 }} />
              {photo && (
                <Pressable accessibilityRole="button" accessibilityLabel={t.removePhoto} onPress={() => setPhoto(null)} hitSlop={6} style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: highContrast ? colors.ink : palette.silverMist }}>
                  <Icon name="close" size={18} color={highContrast ? colors.ink : palette.danger} />
                </Pressable>
              )}
            </Pressable>
          </View>
          </> : <AppText variant="secondary" color={palette.slate}>{t.heldByHr}</AppText>}
          {!!error && <ErrorCard text={error} retry={t.retry} />}
        </View>
        <View style={{ flexGrow: 1 }} />
        <Button size="large" label={t.saveProfile} onPress={save} loading={busy} />
        <Button variant="secondary" label={t.back} onPress={() => router.back()} />
      </View>
      {camera && <CameraSheet onClose={() => setCamera(false)} onShot={(u) => { setPhoto(u); setCamera(false); }} labels={{ title: t.addPhoto, action: t.addPhoto, close: t.removePhoto, allow: t.addPhoto, why: t.optionalPhoto }} />}
    </Screen>
  );
}