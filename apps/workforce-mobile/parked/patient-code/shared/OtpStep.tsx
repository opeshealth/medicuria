import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText, Button, Icon } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, radius, space } from '../../../src/theme';
import { useT } from './hooks';

/** "+237677123456" -> "+237 6 77 •• •• 56" (only the first and last digits stay visible). */
export function maskPhone(raw: string): string {
  const d = raw.replace(/[^\d+]/g, '');
  const m = d.match(/^(\+237)?(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (m) return `${m[1] ?? ''} ${m[2]} ${m[3]} •• •• ${m[6]}`.trim();
  return d.length > 4 ? `${'•'.repeat(Math.max(0, d.length - 4))}${d.slice(-4)}` : d;
}

/** Back button used by the patient auth screens (48px, white card style). */
export function BackSquare({ onPress, label }: { onPress: () => void; label: string }) {
  const { palette, highContrast } = useA11y();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: minTarget, height: minTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
        backgroundColor: palette.white, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist,
      }}
    >
      <Icon name="back" size={26} strokeWidth={2} color={palette.clinicalNavy} />
    </Pressable>
  );
}

const RESEND_SECONDS = 60;

/** PatientOtp design: 6 digit boxes, resend countdown, "Verify & continue". */
export function OtpStep({
  destination, code, onChangeCode, onVerify, onResend, onBack, busy, error,
}: {
  destination: string;
  code: string;
  onChangeCode: (c: string) => void;
  onVerify: () => void;
  onResend: () => void;
  onBack: () => void;
  busy?: boolean;
  error?: string | null;
}) {
  const tr = useT();
  const { palette, highContrast, textScale } = useA11y();
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const [left, setLeft] = useState(RESEND_SECONDS);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const digits = code.padEnd(6, ' ').slice(0, 6).split('');
  const active = Math.min(code.length, 5);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return (
    <View style={{ gap: space(4), flexGrow: 1 }}>
      <BackSquare onPress={onBack} label={tr.changeNumber} />
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: highContrast ? '#000' : palette.techBlue, alignItems: 'center', justifyContent: 'center', marginTop: space(2) }}
      >
        <Icon name="message" size={36} color={palette.glacier} />
      </View>
      <AppText variant="title" style={{ fontSize: 28 * textScale }} accessibilityRole="header">{tr.enterCode}</AppText>
      <AppText color={palette.slate}>
        {`${tr.codeSentTo} `}
        <AppText weight="bold" color={palette.clinicalNavy}>{maskPhone(destination)}</AppText>
      </AppText>

      <View style={{ position: 'relative' }}>
        <View style={{ flexDirection: 'row', gap: space(2) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {digits.map((d, i) => (
            <View
              key={i}
              style={{
                flex: 1, minHeight: 58, borderRadius: radius.md, borderWidth: 2, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center',
                borderColor: highContrast ? '#000' : i === active ? palette.techBlue : palette.silverMist,
              }}
            >
              <AppText variant="title" color={palette.clinicalNavy}>{d.trim()}</AppText>
            </View>
          ))}
        </View>
        <TextInput
          ref={input}
          value={code}
          onChangeText={(v) => onChangeCode(v.replace(/\D/g, '').slice(0, 6))}
          accessibilityLabel={tr.codeGroup}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          autoFocus
          caretHidden
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent', fontSize: 1 }}
        />
      </View>

      {!!error && (
        <AppText color={palette.danger} accessibilityRole="alert" accessibilityLiveRegion="assertive">{`! ${error}`}</AppText>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1) }}>
        <AppText variant="secondary" style={{ fontSize: 15 * textScale }}>{tr.noCode}</AppText>
        {left > 0 ? (
          <AppText variant="secondary" weight="semibold" color={palette.techBlue} style={{ fontSize: 15 * textScale }} accessibilityLiveRegion="none">{tr.resendIn(clock)}</AppText>
        ) : (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={tr.resend}
            onPress={() => { setLeft(RESEND_SECONDS); onResend(); }}
            style={{ minHeight: minTarget, justifyContent: 'center' }}
          >
            <AppText weight="semibold" color={palette.techBlue}>{tr.resend}</AppText>
          </Pressable>
        )}
      </View>

      <View style={{ flexGrow: 1 }} />
      <Button size="large" label={tr.verify} onPress={onVerify} loading={busy} disabled={code.length < 6} />
    </View>
  );
}
