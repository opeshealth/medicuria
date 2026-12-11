/**
 * Two-step verification (TOTP) for staff, in the app: enrol with any
 * authenticator (QR + secret), confirm with a 6-digit code, get recovery
 * codes once; later regenerate or turn it off with the account password.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Share, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { AppText, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, type, colors } from '../../src/theme';
import { useT } from '../../src/i18n/g9';
import { getSecurity, Security } from '../../src/g9/api';
import { confirmTwoFactorEnrolment, disableTwoFactor, regenerateTwoFactorCodes, startTwoFactorEnrolment } from '../../src/security/twoFactor';
import { ErrorCard, errMsg } from '../../src/g4/ui';

function LocalField({ label, value, onChange, hidden, otp }: { label: string; value: string; onChange: (v: string) => void; hidden?: boolean; otp?: boolean }) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="secondary" weight="semibold" color={palette.nightNavy}>{label}</AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        secureTextEntry={hidden}
        keyboardType={otp ? 'number-pad' : 'default'}
        maxLength={otp ? 6 : undefined}
        textContentType={otp ? 'oneTimeCode' : hidden ? 'password' : undefined}
        autoComplete={otp ? 'sms-otp' : hidden ? 'password' : undefined}
        style={{
          minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? colors.ink : palette.silverMist,
          borderRadius: 14, paddingHorizontal: 14, fontSize: type.body * textScale, color: palette.clinicalNavy, backgroundColor: palette.white,
        }}
      />
    </View>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useT();
  const { palette, speak } = useA11y();
  return (
    <Card>
      <AppText variant="headline" accessibilityRole="header">{t.recoveryTitle}</AppText>
      <AppText variant="secondary" color={palette.danger}>{t.recoveryHint}</AppText>
      <View accessible accessibilityLabel={t.recoveryCodesA11y(codes.length)} style={{ gap: 6, padding: space(3), borderRadius: 12, backgroundColor: palette.primaryBg }}>
        {codes.map((c) => (
          <AppText key={c} style={{ fontVariant: ['tabular-nums'], letterSpacing: 1 }}>{c}</AppText>
        ))}
      </View>
      <Button
        variant="secondary"
        label={t.shareCodes}
        onPress={() => { void Share.share({ message: `${t.recoveryTitle}:\n${codes.join('\n')}` }); speak(t.shareCodes); }}
      />
      <Button label={t.done} onPress={onDone} />
    </Card>
  );
}

export default function TwoFactorScreen() {
  const t = useT();
  const router = useRouter();
  const { palette } = useA11y();
  const [sec, setSec] = useState<Security | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [enrol, setEnrol] = useState<{ secret: string; otpauth: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setSec(await getSecurity()); setError(null); } catch (e) { setError(errMsg(e, t.loadError)); } finally { setLoading(false); }
  }, [t.loadError]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);  

  const tf = sec?.two_factor;
  const enabled = !!tf?.enabled;

  async function startSetup() {
    setBusy(true); setError(null);
    try { setEnrol(await startTwoFactorEnrolment()); } catch (e) { setError(errMsg(e, t.loadError)); } finally { setBusy(false); }
  }

  async function confirmSetup() {
    if (!enrol) return;
    setBusy(true); setError(null);
    try {
      const r = await confirmTwoFactorEnrolment(code);
      setEnrol(null); setCode(''); setCodes(r.recovery_codes); await load();
    } catch (e) { setError(errMsg(e, t.badCode)); } finally { setBusy(false); }
  }

  async function regenerate() {
    setBusy(true); setError(null);
    try { const r = await regenerateTwoFactorCodes(password); setCodes(r.recovery_codes); setPassword(''); } catch (e) { setError(errMsg(e, t.wrongPassword)); } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setError(null);
    try { await disableTwoFactor(password); setPassword(''); await load(); } catch (e) { setError(errMsg(e, t.wrongPassword)); } finally { setBusy(false); }
  }

  return (
    <Screen accessibilityLabel={t.twoStepTitle}>
      <AppText variant="title" accessibilityRole="header">{t.twoStepTitle}</AppText>
      {loading && !sec ? <AppText>{t.loading}</AppText> : null}
      {!!error && <Card><ErrorCard text={error} retry={t.retry} onRetry={error.includes(t.badCode) ? undefined : load} /></Card>}

      {/* Recovery codes just issued: show once */}
      {codes ? <RecoveryCodes codes={codes} onDone={() => { setCodes(null); router.back(); }} /> : null}

      {/* Enrolment in progress: QR + secret + code entry */}
      {enrol && !codes ? (
        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.scanTitle}</AppText>
          <AppText variant="secondary">{t.scanHint}</AppText>
          <View accessible accessibilityRole="image" accessibilityLabel={t.qrHint} style={{ alignSelf: 'center', padding: space(3), borderRadius: 16, backgroundColor: palette.white }}>
            <QRCode value={enrol.otpauth} size={200} color={palette.nightNavy} backgroundColor={palette.white} />
          </View>
          <AppText variant="caption" style={{ fontVariant: ['tabular-nums'], textAlign: 'center' }}>{t.manualEntry} {enrol.secret}</AppText>
          <LocalField label={t.codeLabel} value={code} onChange={setCode} otp />
          <Button label={t.confirmBtn} onPress={confirmSetup} loading={busy} disabled={code.trim().length < 6} />
          <Button variant="secondary" label={t.cancelSetup} onPress={() => { setEnrol(null); setCode(''); }} />
        </Card>
      ) : null}

      {/* Not enrolled: intro + start */}
      {sec && !enabled && !enrol && !codes ? (
        <Card>
          <AppText variant="secondary">{t.twoStepIntro}</AppText>
          <Button label={t.startSetup} onPress={startSetup} loading={busy} />
        </Card>
      ) : null}

      {/* Enrolled: manage */}
      {sec && enabled && !codes ? (
        <Card>
          <AppText variant="secondary">{t.twoStepOn} {tf?.recovery_codes_left ?? 0} {t.codesLeft}.</AppText>
          <LocalField label={t.passwordLabel} value={password} onChange={setPassword} hidden />
          <Button variant="secondary" label={t.regenerateCodes} onPress={regenerate} loading={busy} disabled={password.length < 4} />
          <Button label={t.disableBtn} onPress={disable} loading={busy} disabled={password.length < 4} />
        </Card>
      ) : null}
    </Screen>
  );
}
