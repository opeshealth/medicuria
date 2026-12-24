/** GatePhone design: night console, QR scan frame, light result card, "New visitor" / "Record entry" bar. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { radius, space, colors, type as typeScale } from '../../src/theme';
import { passRefusal } from '../../src/drawn/wire/reception/gate';
import { errorWords } from '../../src/drawn/useLoad';
import { useSession } from '../../src/shell/session';
import { checkIn, checkOut, findPass, onSite, VisitorPass } from '../../src/console/api';
import { useAnnounce } from '../../src/console/ui';
import { hhmm, KButton, KField, KI, KIcon, KMessage, KScreen, Seal, toneColors, useKit } from '../../src/console/kit';
import { useT } from '../../src/i18n/cashier';

/** Why a pass is denied (toPass in src/console/api.ts gives it in English). */
const DENIED_FR: Record<string, string> = { blocked: 'bloqué', revoked: 'annulé', 'not yet valid': 'pas encore valable' };

export default function Gate() {
  const t = useT();
  const c = t.k7;
  const session = useSession();
  const { haptic, language } = useA11y();
  const fr = language === 'fr';
  const k = useKit(true);
  const announce = useAnnounce();
  const [permission, requestPermission] = useCameraPermissions();

  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [pass, setPass] = useState<VisitorPass | null>(null);
  const [result, setResult] = useState<{ valid: boolean; text: string } | null>(null);
  // A failed call is not a verdict on the pass: it is shown apart, and the pass stays ready to try again.
  const [problem, setProblem] = useState<string | null>(null);
  const [inside, setInside] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const scanned = useRef(false);

  const refreshCount = useCallback(() => { onSite().then((o) => setInside(o.headcount)).catch(() => undefined); }, []);
  useEffect(() => { refreshCount(); }, [refreshCount]);

  const verdict = (p: VisitorPass | null): { valid: boolean; text: string } => {
    if (!p) return { valid: false, text: t.notFound };
    if (p.visitor?.blocked) return { valid: false, text: t.blockedVisitor };
    if (p.status === 'registered' || p.status === 'checked_in') return { valid: true, text: t.passStatus[p.status] };
    return { valid: false, text: p.denial_reason ? `${t.passStatus[p.status]} · ${fr ? DENIED_FR[p.denial_reason] ?? p.denial_reason : p.denial_reason}` : t.passStatus[p.status] ?? p.status };
  };

  const lookup = async (raw: string) => {
    const v0 = raw.trim();
    if (!v0) return;
    setBusy(true); setProblem(null); setPass(null); setResult(null);
    try {
      const p = await findPass(v0);
      const v = verdict(p);
      setPass(p);
      setResult(v);
      haptic(v.valid ? 'called' : 'moved');
      announce(`${v.valid ? c.passValid : c.passInvalid}. ${p?.visitor?.full_name ?? ''}. ${v.text}`);
    } catch (e) {
      const text = errorWords(e, fr);
      setProblem(text);
      announce(text);
    } finally { setBusy(false); }
  };

  const startScan = async () => {
    const p = permission?.granted ? permission : await requestPermission();
    if (!p.granted) { announce(t.cameraDenied); setProblem(t.cameraDenied); return; }
    scanned.current = false;
    setScanning(true);
  };

  const act = async (kind: 'in' | 'out') => {
    if (!pass) return;
    setBusy(true); setProblem(null);
    try {
      const p = kind === 'in' ? await checkIn(pass) : await checkOut(pass);
      setPass(p);
      setResult(verdict(p));
      announce(kind === 'in' ? t.entered : t.exited);
      haptic('tap');
      refreshCount();
    } catch (e) {
      const why = passRefusal(e);
      const text = why ? why.split('|')[fr ? 1 : 0] : errorWords(e, fr);
      // Refused, or already recorded by a try whose answer was lost: show the pass as the hospital has it now.
      const now = why ? await findPass(pass.pass_code).catch(() => null) : null;
      if (now) { setPass(now); setResult(verdict(now)); refreshCount(); }
      setProblem(text);
      announce(text);
    } finally { setBusy(false); }
  };

  const reset = () => { setPass(null); setResult(null); setProblem(null); setCode(''); setScanning(false); };

  const eyebrow = [c.mainGate, session.name, inside !== null ? `${inside} ${c.insideNow}` : null].filter(Boolean).join(' · ');
  const bad = toneColors(k, 'danger');
  const frameColor = k.hc ? colors.ink : k.p.silverMist;

  const sub = !pass ? '' : pass.status === 'checked_in' && pass.checked_in_at ? `${c.alreadyInside} ${hhmm(pass.checked_in_at)}` : pass.expires_at ? `${c.visitingUntil} ${hhmm(pass.expires_at)}` : result?.text ?? '';

  return (
    <KScreen dark label={c.visitorCheck} maxWidth={560}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(3) }}>
        <View style={{ flexShrink: 1 }}>
          <AppText variant="secondary" weight="semibold" color={k.accent}>{eyebrow}</AppText>
          <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title, marginTop: space(1) }}>{c.visitorCheck}</AppText>
        </View>
        <Seal />
      </View>

      {scanning ? (
        <View style={{ gap: space(2) }}>
          <View style={{ height: 270, borderRadius: 26, overflow: 'hidden' }} accessibilityLabel={c.pointAt}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (scanned.current) return;
                scanned.current = true;
                setScanning(false);
                setCode(data);
                lookup(data);
              }}
            />
          </View>
          <KButton k={k} kind="ghost" label={t.stopScan} onPress={() => setScanning(false)} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={t.scan} accessibilityHint={c.tapToScan} onPress={startScan}
          style={{ height: 270, borderRadius: 26, backgroundColor: k.panel, borderWidth: k.hc ? 2 : 0, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={200} height={200} viewBox="0 0 200 200" fill="none" stroke={frameColor} strokeWidth={5} strokeLinecap="round">
            <Path d={KI.frame} />
            <Path d="M24 100h152" strokeWidth={2} />
          </Svg>
          <AppText variant="secondary" color={k.muted} style={{ position: 'absolute', bottom: space(4) }}>{c.pointAt}</AppText>
        </Pressable>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: space(2) }}>
        <KField k={k} label={c.orType} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} returnKeyType="search" onSubmitEditing={() => lookup(code)} />
        <KButton k={k} label={t.check} height={48} onPress={() => lookup(code)} loading={busy && !pass} disabled={busy || !code.trim()} />
      </View>

      {problem ? <KMessage k={k} text={problem} error /> : null}
      {result && (
        <View accessibilityLiveRegion="assertive" style={{ backgroundColor: k.hc ? colors.white : k.p.glacier, borderRadius: radius.hero, borderWidth: k.hc ? 3 : result.valid ? 0 : 2, borderColor: k.hc ? colors.ink : bad.fg, padding: space(4.5), gap: space(3) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
            <KIcon d={result.valid ? KI.check : KI.cross} size={28} sw={2.2} color={k.hc ? colors.ink : result.valid ? k.p.nightNavy : bad.fg} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="headline" weight="bold" color={k.hc ? colors.ink : result.valid ? k.p.nightNavy : bad.fg} style={{ fontSize: typeScale.headline }}>{result.valid ? c.passValid : c.passInvalid}</AppText>
              <AppText variant="secondary" color={k.hc ? colors.ink : k.p.slate}>{result.valid ? sub : result.text}</AppText>
            </View>
          </View>
          {pass && (
            <>
              <View style={{ height: 1, backgroundColor: k.hc ? colors.ink : k.p.silverMist }} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space(2.5) }}>
                <Cell k={k} label={c.visitorLabel} value={pass.visitor?.full_name ?? '-'} />
                <Cell k={k} label={c.visitingLabel} value={pass.patient?.full_name ?? pass.host_name ?? '-'} />
                <Cell k={k} label={c.wardBed} value={pass.ward ?? '-'} />
                <Cell k={k} label={pass.relationship ? t.relationship : c.passLabel} value={pass.relationship ?? pass.pass_code} />
              </View>
              {pass.overstayed && <AppText weight="bold" color={k.hc ? colors.ink : k.p.warning}>{t.overstay}</AppText>}
            </>
          )}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: space(2.5), marginTop: 'auto', paddingTop: space(2) }}>
        {pass || result ? (
          <KButton k={k} kind="ghost" label={c.newVisitor} style={{ flex: 1, paddingHorizontal: space(2) }} height={56} onPress={reset} />
        ) : null}
        {pass?.status === 'checked_in' ? (
          <KButton k={k} label={t.recordExit} style={{ flex: 1, paddingHorizontal: space(2) }} height={56} onPress={() => act('out')} loading={busy} disabled={busy} />
        ) : (
          <KButton k={k} label={t.recordEntry} style={{ flex: 1, paddingHorizontal: space(2) }} height={56} onPress={() => act('in')} loading={busy && !!pass}
            disabled={busy || !(result?.valid && pass?.status === 'registered')} />
        )}
      </View>
    </KScreen>
  );
}

function Cell({ k, label, value }: { k: ReturnType<typeof useKit>; label: string; value: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ width: '50%', paddingRight: space(2) }}>
      <AppText variant="caption" weight="regular" color={k.hc ? colors.ink : k.p.slate}>{label}</AppText>
      <AppText weight="semibold" color={k.hc ? colors.ink : k.p.nightNavy} style={{ fontSize: typeScale.body }}>{value}</AppText>
    </View>
  );
}
