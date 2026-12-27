/** Shared words, fields and notices for stores, maintenance, transport and mortuary. */
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { idempotencyKey, NotInMedicuria } from '../medicuria/gateway';
import { afterSend, refusalWords } from '../drawn/wire/util';
import { space } from '../theme';
import { CODES } from './codes';

/** Labelled input and choice chips: the app's existing shared style (src/bloodBank/ui.tsx), reused, not copied. */
export { Field, Chips } from '../bloodBank/ui';

type Lang = 'en' | 'fr';
type Bi = { en: string; fr: string };

/** Words shared by the support-service screens (stores, maintenance, transport, mortuary). */
const COMMON = {
  loading: { en: 'Loading…', fr: 'Chargement…' },
  retry: { en: 'Try again', fr: 'Réessayer' },
  loadError: { en: 'Could not load. Try again.', fr: 'Chargement impossible. Réessayez.' },
  refused: { en: 'This was not accepted. Check what you entered, then try again.', fr: 'Ceci n’a pas été accepté. Vérifiez votre saisie, puis réessayez.' },
  notFound: { en: 'The hospital’s system has nothing here. Refresh the page.', fr: 'Le système de l’hôpital n’a rien ici. Actualisez la page.' },
  noAnswer: { en: 'No answer from the hospital. Check the network.', fr: 'Pas de réponse de l’hôpital. Vérifiez le réseau.' },
  notYet: { en: 'Not available in Medicuria yet', fr: 'Pas encore disponible dans Medicuria' },
  resend: { en: 'No answer from the server. Press again to resend the same request.', fr: 'Pas de réponse du serveur. Appuyez de nouveau pour renvoyer la même demande.' },
  cancel: { en: 'Cancel', fr: 'Annuler' },
  save: { en: 'Save', fr: 'Enregistrer' },
  done: { en: 'Saved.', fr: 'Enregistré.' },
  open: { en: 'Open', fr: 'Ouvrir' },
  close: { en: 'Close', fr: 'Fermer' },
  required: { en: 'Fill in every field marked as needed.', fr: 'Renseignez tous les champs demandés.' },
  badRef: { en: 'Use letters, numbers and . _ : / - only (no spaces).', fr: 'Utilisez seulement lettres, chiffres et . _ : / - (sans espace).' },
  none: { en: '—', fr: '—' },
} satisfies Record<string, Bi>;

export type Words<T extends Record<string, Bi>> = { [K in keyof T]: string };

/** Picks the screen's language from a { key: {en, fr} } table plus the shared words. */
export function useWords<T extends Record<string, Bi>>(table: T): Words<T & typeof COMMON> & { lang: Lang } {
  const lang: Lang = useA11y().language === 'fr' ? 'fr' : 'en';
  const out: Record<string, string> = { lang };
  for (const [k, v] of Object.entries({ ...COMMON, ...table })) out[k] = v[lang];
  return out as Words<T & typeof COMMON> & { lang: Lang };
}

export function errorText(lang: Lang, e: unknown): string {
  if (e instanceof NotInMedicuria) return COMMON.notYet[lang];
  if (e instanceof ApiError) {
    const d = e.data as { error?: unknown; code?: unknown } | undefined;
    const code = d && typeof d.error === 'string' ? d.error : d && typeof d.code === 'string' ? d.code : null;
    if (code && CODES[code]) return CODES[code][lang];
    if (e.status === 403 || e.status === 503) return refusalWords(e.status, e.message, lang === 'fr');
    return e.status === 0 ? COMMON.noAnswer[lang] : e.status === 404 ? COMMON.notFound[lang] : e.status >= 500 ? COMMON.loadError[lang] : COMMON.refused[lang];
  }
  return COMMON.loadError[lang];
}

/** `code` is the refusal code of the service, for a step that may go on with one more answer (steps.tsx, `after`). */
export type Notice = { kind: 'ok' | 'problem'; text: string; code?: string } | null;
const codeOf = (e: ApiError) => { const d = e.data as { error?: unknown } | undefined; return d && typeof d.error === 'string' ? d.error : undefined; };
export function NoticeView({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return notice.kind === 'problem'
    ? <StateView kind="error" message={notice.text} />
    : <View accessibilityLiveRegion="polite"><Badge tone="success" label={notice.text} /></View>;
}

/**
 * Sends one command. The same command (same signature) keeps its key until the service answers, so a resend after a lost reply
 * cannot duplicate it; an answer from the service (accepted or refused) clears it and reloads. A broken-off answer (500, 502, 504) says
 * nothing about what was recorded, so the key stays.
 */
export function useSender(lang: Lang, reload: () => Promise<void> | void) {
  const { haptic } = useA11y();
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  async function send<R>(sig: string, call: (key: string) => Promise<R>, ok: string, after?: (r: R) => void) {
    if (sending.current) return;
    sending.current = true;
    if (pending.current?.sig !== sig) pending.current = { sig, key: idempotencyKey() };
    const key = pending.current.key;
    setBusy(true); setNotice(null);
    try {
      const r = await call(key);
      pending.current = null;
      haptic('next'); setNotice({ kind: 'ok', text: ok }); after?.(r);
      await reload();
    } catch (e) {
      if (e instanceof ApiError && afterSend(e.status) !== 'unknown') {
        pending.current = null; haptic('called');
        setNotice({ kind: 'problem', text: errorText(lang, e), code: codeOf(e) });
        await reload();
      } else setNotice({ kind: 'problem', text: COMMON.resend[lang] });
    } finally { sending.current = false; setBusy(false); }
  }
  return { send, busy, notice, setNotice };
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{title}</AppText>
      {children}
    </View>
  );
}
