import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { ApiError } from '../api/client';
import { idempotencyKey, NotInMedicuria } from '../medicuria/gateway';
import { space } from '../theme';

/** Labelled input and choice chips: the app's existing shared style (src/bloodBank/ui.tsx), reused, not copied. */
export { Field, Chips } from '../bloodBank/ui';

type Lang = 'en' | 'fr';
type Bi = { en: string; fr: string };

/** Words shared by the support-service screens (stores, maintenance, transport, mortuary). */
const COMMON = {
  loading: { en: 'Loading…', fr: 'Chargement…' },
  retry: { en: 'Try again', fr: 'Réessayer' },
  loadError: { en: 'Could not load. Try again.', fr: 'Chargement impossible. Réessayez.' },
  refused: { en: 'Refused', fr: 'Refusé' },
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

/** Server problem codes (OperationsErrors -> {"error": code}) in plain words. */
const CODES: Record<string, Bi> = {
  stale_version: { en: 'Someone else changed this. It has been reloaded.', fr: 'Quelqu’un d’autre l’a modifié. Rechargé.' },
  transition_denied: { en: 'This step is not allowed from the current state. It has been reloaded.', fr: 'Cette étape n’est pas permise depuis l’état actuel. Rechargé.' },
  invalid_transition: { en: 'This step was not accepted.', fr: 'Cette étape n’a pas été acceptée.' },
  maker_checker_denied: { en: 'A different person must approve this. You cannot approve your own request.', fr: 'Une autre personne doit approuver. Vous ne pouvez pas approuver votre propre demande.' },
  conflict_of_interest_declared: { en: 'A declared conflict of interest blocks you from this step.', fr: 'Un conflit d’intérêts déclaré vous empêche de faire cette étape.' },
  trusted_evidence_required: { en: 'This step needs proof issued independently (for example an inspection or qualification record). None was found for that reference.', fr: 'Cette étape exige une preuve délivrée de façon indépendante (inspection, qualification…). Aucune n’a été trouvée pour cette référence.' },
  trusted_evidence_reference_required: { en: 'Enter the reference of the independent proof for this step.', fr: 'Saisissez la référence de la preuve indépendante pour cette étape.' },
  required_business_field_missing: { en: 'A field this step needs is missing.', fr: 'Il manque un champ nécessaire à cette étape.' },
  title_required: { en: 'Give a short title.', fr: 'Donnez un titre court.' },
  record_type_denied: { en: 'This kind of record is not accepted here.', fr: 'Ce type de dossier n’est pas accepté ici.' },
  invalid_reference: { en: 'A code was not accepted. Use letters, numbers and . _ : / - only.', fr: 'Un code n’a pas été accepté. Utilisez seulement lettres, chiffres et . _ : / -.' },
  idempotency_key_required: { en: 'The request was incomplete. Try again.', fr: 'La demande était incomplète. Réessayez.' },
  capability_denied: { en: 'Your role does not allow this. Nothing was saved.', fr: 'Votre rôle ne permet pas ceci. Rien n’a été enregistré.' },
  not_found: { en: 'Not found.', fr: 'Introuvable.' },
  concurrent_conflict: { en: 'Someone else saved at the same time. Reload and check.', fr: 'Quelqu’un a enregistré en même temps. Rechargez et vérifiez.' },
  invalid_receipt: { en: 'The receipt lines do not add up (accepted cannot exceed received; condition must match).', fr: 'Les lignes de réception sont incohérentes (accepté ne peut dépasser reçu ; l’état doit correspondre).' },
  invalid_stock_quantity: { en: 'Quantity must be between 1 and 1,000,000.', fr: 'La quantité doit être entre 1 et 1 000 000.' },
  invalid_stock_movement: { en: 'This stock movement was not accepted.', fr: 'Ce mouvement de stock n’a pas été accepté.' },
  invalid_stock_count: { en: 'This count was not accepted.', fr: 'Ce comptage n’a pas été accepté.' },
  reason_required: { en: 'Give a reason (5 to 200 characters).', fr: 'Donnez un motif (5 à 200 caractères).' },
  invalid_mortuary_action: { en: 'This action is not valid for this record. Nothing was saved.', fr: 'Cette action n’est pas valide pour ce dossier. Rien n’a été enregistré.' },
  mortuary_or_resource_integrity_conflict: { en: 'The record changed or a check failed. It has been reloaded; nothing was saved.', fr: 'Le dossier a changé ou une vérification a échoué. Rechargé ; rien n’a été enregistré.' },
  m22_medication_item_refused: { en: 'Medicines and clinical consumables are handled by the pharmacy, not general stores.', fr: 'Les médicaments et consommables cliniques relèvent de la pharmacie, pas du magasin général.' },
  m22_stock_class_not_allowed: { en: 'This stock class is not allowed in general stores.', fr: 'Cette catégorie n’est pas autorisée au magasin général.' },
  not_assigned_driver: { en: 'Only the driver assigned to this trip can answer.', fr: 'Seul le chauffeur affecté à ce trajet peut répondre.' },
  trip_not_dispatched: { en: 'This trip has not been dispatched yet.', fr: 'Ce trajet n’a pas encore été lancé.' },
  already_responded: { en: 'An answer was already recorded for this trip.', fr: 'Une réponse est déjà enregistrée pour ce trajet.' },
  operations_unavailable: { en: 'The operations service is not available right now.', fr: 'Le service des opérations n’est pas disponible pour le moment.' },
};

export type Words<T extends Record<string, Bi>> = { [K in keyof T]: string };

/** Picks the screen's language from a { key: {en, fr} } table plus the shared words. */
export function useWords<T extends Record<string, Bi>>(table: T): Words<T & typeof COMMON> & { lang: Lang } {
  const lang: Lang = useA11y().language === 'fr' ? 'fr' : 'en';
  const out: Record<string, string> = { lang };
  for (const [k, v] of Object.entries({ ...COMMON, ...table })) out[k] = v[lang];
  return out as Words<T & typeof COMMON> & { lang: Lang };
}

export function errorText(lang: Lang, e: unknown): string {
  if (e instanceof NotInMedicuria) return `${COMMON.notYet[lang]}: ${e.feature}`;
  if (e instanceof ApiError) {
    const d = e.data as { error?: unknown; code?: unknown } | undefined;
    const code = d && typeof d.error === 'string' ? d.error : d && typeof d.code === 'string' ? d.code : null;
    if (code && CODES[code]) return CODES[code][lang];
    if (e.status === 403 || e.status === 503) return e.message;
    return `${COMMON.refused[lang]} (${e.status}${code ? ` ${code}` : ''})`;
  }
  return e instanceof Error ? e.message : COMMON.loadError[lang];
}

export type Notice = { kind: 'ok' | 'problem'; text: string } | null;
export function NoticeView({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return notice.kind === 'problem'
    ? <StateView kind="error" message={notice.text} />
    : <View accessibilityLiveRegion="polite"><Badge tone="success" label={notice.text} /></View>;
}

/**
 * Sends one command. The same command (same signature) keeps its key until the service answers, so a resend after a lost reply
 * cannot duplicate it; any answer from the service (accepted or refused) clears it and reloads.
 */
export function useSender(lang: Lang, reload: () => Promise<void> | void) {
  const { haptic } = useA11y();
  const pending = useRef<{ sig: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  async function send<R>(sig: string, call: (key: string) => Promise<R>, ok: string, after?: (r: R) => void) {
    if (busy) return;
    if (pending.current?.sig !== sig) pending.current = { sig, key: idempotencyKey() };
    const key = pending.current.key;
    setBusy(true); setNotice(null);
    try {
      const r = await call(key);
      pending.current = null;
      haptic('next'); setNotice({ kind: 'ok', text: ok }); after?.(r);
      await reload();
    } catch (e) {
      if (e instanceof ApiError && e.status > 0) {
        pending.current = null; haptic('called');
        setNotice({ kind: 'problem', text: errorText(lang, e) });
        await reload();
      } else setNotice({ kind: 'problem', text: `${errorText(lang, e)} ${COMMON.resend[lang]}` });
    } finally { setBusy(false); }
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
