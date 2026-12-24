/** Fields, choices, notices and safe sending for the blood bank pages. */
import React, { useRef, useState } from 'react';
import { Alert, TextInput, View, type TextInputProps } from 'react-native';
import { AppText, Badge, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { maybeRecorded } from '../ward/answers';
import { idempotencyKey } from '../medicuria/gateway';
import { minTarget, radius, space, type } from '../theme';
import { bbError, type BbStrings } from './i18n';

/** Labelled text field in the app's input style (theme tokens only). */
export function Field({ label, hint, ...rest }: TextInputProps & { label: string; hint?: string }) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="medium">{label}</AppText>
      <TextInput autoCorrect={false} accessibilityLabel={label} {...rest}
        style={{ minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: radius.sm,
          paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale }} />
      {hint ? <AppText variant="caption">{hint}</AppText> : null}
    </View>
  );
}

/** Choice chips (worded, with icon). */
export function Chips({ words, value, onChange }: { words: Record<string, string>; value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {Object.entries(words).map(([code, w]) => (
        <RowAction key={code} label={w} icon={value === code ? 'tick' : 'plus'} tone={value === code ? 'primary' : 'secondary'}
          accessibilityLabel={`${w}${value === code ? ' ✓' : ''}`} onPress={() => onChange(code)} />
      ))}
    </View>
  );
}

export type Notice = { kind: 'ok' | 'problem'; text: string } | null;
export function NoticeView({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return notice.kind === 'problem'
    ? <StateView kind="error" message={notice.text} />
    : <View accessibilityLiveRegion="polite"><Badge tone="success" label={notice.text} /></View>;
}

/**
 * Sends one command. The same command (same signature) keeps its key and its first body until the service answers,
 * so a resend after a lost reply cannot duplicate it; a service answer (accepted or refused) clears it.
 */
export function useSender(t: BbStrings, reload: () => Promise<void> | void) {
  const { haptic } = useA11y();
  const pending = useRef<{ sig: string; key: string; body: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  async function send<B, R>(sig: string, makeBody: () => B, call: (body: B, key: string) => Promise<R>, ok: string, after?: (r: R) => void) {
    if (pending.current?.sig !== sig) pending.current = { sig, key: idempotencyKey(), body: makeBody() };
    const p = pending.current;
    setBusy(true); setNotice(null);
    try {
      const r = await call(p.body as B, p.key);
      pending.current = null;
      haptic('next'); setNotice({ kind: 'ok', text: ok }); after?.(r);
      await reload();
    } catch (e) {
      if (!maybeRecorded(e)) {
        pending.current = null; haptic('called');
        setNotice({ kind: 'problem', text: bbError(t, e) });
        await reload();
      } else setNotice({ kind: 'problem', text: `${bbError(t, e)} ${t.resend}` });
    } finally { setBusy(false); }
  }
  return { send, busy, notice, setNotice };
}

export const confirmBox = (t: BbStrings, title: string, message: string, danger = false) => new Promise<boolean>((resolve) => {
  Alert.alert(title, message, [
    { text: t.cancel, style: 'cancel', onPress: () => resolve(false) },
    { text: t.confirm, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
  ], { cancelable: true, onDismiss: () => resolve(false) });
});
