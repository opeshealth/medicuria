import React, { useCallback, useEffect, useState } from 'react';
import { VerifyGate } from '../patient-code/booking/VerifyGate';
import { useT as useGateT , useT } from '../patient-code/words/booking';
import { Image, Pressable, Share, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { AppText, Badge, Button, Card, ReadAloudButton, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { fonts, minTarget, space } from '../../src/theme';
import { confirmHealthIdLink, ConsentItem, getConsents, getHealthCard, HealthCard, setConsent, startHealthIdLink } from '../patient-code/booking/api';
import { ErrorCard, errMsg, Field, Toggle, useAnnounce } from '../patient-code/booking/ui';
import { Icon } from '../patient-code/booking/icons';

const MONO = 'Courier';

function HealthIdScreenInner() {
  const tr = useT();
  const { palette, highContrast, textScale } = useA11y();
  const announce = useAnnounce();
  const wide = useWindowDimensions().width >= 768;
  const [card, setCard] = useState<HealthCard | null>(null);
  const [consents, setConsents] = useState<ConsentItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hid, setHid] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, k] = await Promise.all([getHealthCard(), getConsents().catch(() => [] as ConsentItem[])]);
      setCard(c); setConsents(k);
    } catch (e) { setError(errMsg(e, tr.error)); }
  }, [tr.error]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function sendCode() {
    setBusy(true); setError(null);
    try {
      const r = await startHealthIdLink(hid.trim());
      if (r.linked) {
        // Facility allows linking without the SMS code: linked instantly (stays "pending" until the front desk verifies).
        setHid(''); announce(tr.linked); await load();
        return;
      }
      setChallenge(r.challenge_id ?? null);
      announce(tr.codeSent(r.destination ?? ''));
    } catch (e) { const m = errMsg(e, tr.error); setError(m); announce(m); } finally { setBusy(false); }
  }
  async function confirmCode() {
    if (!challenge) return;
    setBusy(true); setError(null);
    try {
      await confirmHealthIdLink(challenge, code.trim());
      setChallenge(null); setCode(''); announce(tr.linked); await load();
    } catch (e) { const m = errMsg(e, tr.error); setError(m); announce(m); } finally { setBusy(false); }
  }
  async function toggleSharing(v: boolean) {
    try { setConsents(await setConsent('opescare_sharing', v)); announce(`${tr.sharingConsent}: ${v ? tr.on : tr.off}`); } catch (e) { setError(errMsg(e, tr.error)); }
  }

  const id = card?.health_id;
  const bornYear = card?.dob ? String(new Date(card.dob).getFullYear()) : tr.unknown;
  const sharing = consents.find((c) => c.purpose === 'opescare_sharing')?.granted ?? false;

  // Design: dark navy health card. High contrast: white with black borders/text.
  const bg = highContrast ? '#FFF' : palette.nightNavy;
  const surface = highContrast ? '#FFF' : palette.clinicalNavy;
  const tile = highContrast ? '#FFF' : palette.imperial;
  const line = highContrast ? '#000' : palette.imperial;
  const fg = highContrast ? '#000' : palette.glacier;
  const muted = highContrast ? '#000' : palette.softSteel;
  const accent = highContrast ? '#000' : palette.softSteel;

  const facts = card ? [
    { k: tr.bloodGroup, v: card.blood_group ?? tr.unknown },
    { k: tr.allergies, v: card.allergies || tr.noAllergies },
    { k: tr.born, v: bornYear },
  ] : [];

  const shieldText = !card?.verified ? tr.shieldPending : sharing ? tr.shieldLinked : tr.shieldNotShared;

  const idCard = card && (
    <View
      accessible
      accessibilityLabel={`${tr.idOwnerLabel}. ${card.full_name}. ${id ? id.split('').join(' ') : tr.notLinked}. ${facts.map((f) => `${f.k} ${f.v}`).join('. ')}.`}
      style={{ borderRadius: 26, backgroundColor: surface, borderWidth: highContrast ? 2 : 1, borderColor: line, padding: space(5), gap: space(4), flex: wide ? 1 : undefined }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(3) }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="caption" weight="semibold" color={accent} style={{ letterSpacing: 2, textTransform: 'uppercase' }}>{tr.idOwnerLabel}</AppText>
          <AppText weight="bold" color={fg} style={{ fontSize: 22 * textScale, lineHeight: 28 * textScale }}>{card.full_name}</AppText>
        </View>
        <Image source={require('../../assets/medicuria-seal.png')} style={{ width: 48, height: 48 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
      {id ? (
        <View accessible accessibilityRole="image" accessibilityLabel={tr.qrLabel(id)} style={{ alignSelf: 'center', width: wide ? 240 : 200, height: wide ? 240 : 200, borderRadius: 18, backgroundColor: palette.glacier, padding: 14, alignItems: 'center', justifyContent: 'center', borderWidth: highContrast ? 2 : 0, borderColor: '#000' }}>
          <QRCode value={id} size={(wide ? 240 : 200) - 28} color={palette.nightNavy} backgroundColor={palette.glacier} />
        </View>
      ) : (
        <Badge tone={card.pending_health_id ? 'warning' : 'neutral'} label={card.pending_health_id ? tr.pending : tr.notLinked} />
      )}
      {id && <AppText center weight="bold" color={fg} style={{ fontFamily: MONO, fontWeight: '700', fontSize: 18 * textScale, letterSpacing: 1.4 }}>{id}</AppText>}
      {id && <AppText variant="secondary" center color={muted}>{tr.showQr}</AppText>}
      <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
        {facts.map((f) => (
          <View key={f.k} style={{ flex: 1, minWidth: textScale > 1.2 ? 140 : 84, backgroundColor: tile, borderRadius: 14, padding: 10, gap: 2, borderWidth: highContrast ? 2 : 0, borderColor: '#000' }}>
            <AppText variant="caption" weight="regular" color={muted}>{f.k}</AppText>
            <AppText weight="bold" color={fg} numberOfLines={2}>{f.v}</AppText>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <Screen accessibilityLabel={tr.healthIdTitle} style={{ backgroundColor: bg, paddingHorizontal: space(5) }}>
      <Watermark opacity={0.05} size={280} />
      <AppText weight="semibold" center color={fg} accessibilityRole="header">{tr.healthIdTitle}</AppText>
      {!card && !error && <AppText color={fg}>{tr.loading}</AppText>}
      {!!error && <Card><ErrorCard text={error} retry={tr.retry} onRetry={load} /></Card>}
      <View style={wide ? { flexDirection: 'row', gap: space(4), alignItems: 'flex-start' } : { gap: space(4) }}>
        {idCard}
        <View style={{ gap: space(4), flex: wide ? 1 : undefined }}>
          {card && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="shield" size={18} color={highContrast ? '#000' : palette.silverMist} />
              <AppText variant="secondary" color={muted} style={{ flex: 1 }}>{shieldText}</AppText>
            </View>
          )}
          {card && !card.verified && (
            <Card>
              <AppText variant="headline" accessibilityRole="header">{tr.link}</AppText>
              {!challenge ? (
                <>
                  <Field label={tr.healthId} value={hid} onChangeText={setHid} autoCapitalize="characters" placeholder={tr.linkHint} accessibilityHint={tr.linkHint} />
                  <Button label={tr.sendCode} onPress={sendCode} loading={busy} disabled={hid.trim().length < 4} />
                </>
              ) : (
                <>
                  <Field label={tr.code} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" autoComplete="sms-otp" />
                  <Button label={tr.confirm} onPress={confirmCode} loading={busy} disabled={code.trim().length < 4} />
                </>
              )}
            </Card>
          )}
          {card && (
            <Card>
              <Toggle label={tr.sharingConsent} value={sharing} onChange={toggleSharing} onWord={tr.granted} offWord={tr.withdrawn} />
              <ReadAloudButton text={`${tr.healthId}: ${id ? id.split('').join(' ') : tr.notLinked}. ${facts.map((f) => `${f.k}: ${f.v}`).join('. ')}.`} />
            </Card>
          )}
          {card && id && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr.shareClinic}
              onPress={() => Share.share({ message: `${tr.healthId}: ${id} (${card.full_name})` })}
              style={({ pressed }) => ({
                minHeight: Math.max(minTarget, 54), borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(4),
                backgroundColor: highContrast ? '#000' : palette.techBlue, opacity: pressed ? 0.85 : 1,
              })}
            >
              <AppText weight="semibold" color="#FFF" style={{ fontFamily: fonts.semibold }}>{tr.shareClinic}</AppText>
            </Pressable>
          )}
        </View>
      </View>
    </Screen>
  );
}

/** Private: asks for the SMS phone check in place (never the first screen of the app). */
export default function HealthIdScreen() {
  const g = useGateT();
  return (
    <VerifyGate title={g.gateTitle} body={g.gateHealthId} verify={g.gateVerify} checkIn={g.gateCheckIn}>
      <HealthIdScreenInner />
    </VerifyGate>
  );
}
