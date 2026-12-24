/** Scan a printed patient access card, so its holder joins the triage list. */
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space, type } from '../../src/theme';
import { Field, useAnnounce } from '../../src/console/ui';
import { newIdempotencyKey } from '../../src/triage/api';
import { normaliseCardCode, redeemAccessCard, type AccessCardRedemption } from '../../src/accessCard/api';
import { useT } from '../../src/i18n/accessCard';
import { NotInMedicuria } from '../../src/medicuria/gateway';
import { errMsg } from '../../src/components/ErrorCard';

/** Nurse: scan a printed patient access card → the holder joins the triage worklist (POST /access-cards/{code}/redeem). */
export default function AccessCardScan() {
  const t = useT();
  const { palette, haptic } = useA11y();
  const announce = useAnnounce();
  const [permission, requestPermission] = useCameraPermissions();
  const [code, setCode] = useState('');
  const [holder, setHolder] = useState('');
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AccessCardRedemption | null>(null);
  const scanned = useRef(false);
  // One key per card attempt, so a retry after a timeout cannot issue two tickets.
  const attempt = useRef<{ code: string; key: string } | null>(null);

  const redeem = async (raw: string) => {
    const c = normaliseCardCode(raw);
    if (!c) { setError(t.badCode); announce(t.badCode); haptic('moved'); return; }
    if (attempt.current?.code !== c) attempt.current = { code: c, key: newIdempotencyKey() };
    setBusy(true); setError(null);
    try {
      const r = await redeemAccessCard(c, holder.trim() ? { holder_name: holder.trim() } : {}, attempt.current.key);
      setResult(r);
      haptic('called');
      announce(`${r.already_open ? t.alreadyOpen : t.issued}. ${t.ticket} ${r.ticket}. ${r.patient.full_name}.`);
    } catch (e) {
      const msg = e instanceof NotInMedicuria ? t.notYet : errMsg(e, t.error);
      setError(msg); announce(msg); haptic('moved');
    } finally { setBusy(false); }
  };

  const startScan = async () => {
    const p = permission?.granted ? permission : await requestPermission();
    if (!p.granted) { setError(t.cameraDenied); announce(t.cameraDenied); return; }
    scanned.current = false;
    setScanning(true);
  };

  const reset = () => { setResult(null); setCode(''); setHolder(''); setError(null); attempt.current = null; };

  if (result) {
    return (
      <Screen accessibilityLabel={t.title}>
        <Card style={{ borderWidth: 3, borderColor: result.already_open ? palette.warning : palette.success }} accessibilityLiveRegion="assertive">
          <AppText variant="title" weight="bold" color={result.already_open ? palette.warning : palette.success}>{result.already_open ? t.alreadyOpen : t.issued}</AppText>
          <AppText accessibilityLabel={`${t.ticket} ${result.ticket}`} style={{ fontSize: type.title * 1.6, fontWeight: '700' }}>{result.ticket}</AppText>
          <AppText weight="semibold">{t.patient}: {result.patient.full_name}</AppText>
          {result.position != null ? <AppText>{t.position}: {result.position}</AppText> : null}
          <AppText variant="secondary">{result.card.code}</AppText>
          {result.patient.needs_details ? <Badge tone="warning" label={t.needsDetails} /> : null}
        </Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {result.status === 'awaiting_vitals'
            ? <Button label={t.takeVitals} onPress={() => router.replace({ pathname: '/(staff)/vitals/[id]', params: { id: String(result.queue_id) } })} />
            : null}
          <Button label={t.another} variant="secondary" onPress={reset} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen accessibilityLabel={t.title} avoidKeyboard>
      <ScrollView keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        <AppText variant="secondary" style={{ marginBottom: space(3) }}>{t.help}</AppText>
        <Card>
          <Field label={t.code} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} returnKeyType="go" onSubmitEditing={() => redeem(code)} />
          <Field label={t.holderName} value={holder} onChangeText={setHolder} autoCorrect={false} />
          {error ? <AppText accessibilityRole="alert" color={palette.danger} weight="semibold">{error}</AppText> : null}
          <Button label={t.redeem} onPress={() => redeem(code)} loading={busy} disabled={busy || !code.trim()} />
          {scanning ? (
            <View style={{ gap: space(2) }}>
              <View style={{ height: 280, borderRadius: 12, overflow: 'hidden' }} accessibilityLabel={t.scan}>
                <CameraView
                  style={{ flex: 1 }}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => {
                    if (scanned.current) return;
                    scanned.current = true;
                    setScanning(false);
                    setCode(data);
                    redeem(data);
                  }}
                />
              </View>
              <Button label={t.stopScan} variant="secondary" onPress={() => setScanning(false)} />
            </View>
          ) : (
            <Button label={t.scan} variant="secondary" onPress={startScan} />
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}
