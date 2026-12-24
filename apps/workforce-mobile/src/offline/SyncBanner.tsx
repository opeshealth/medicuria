/** Says how many entries wait to be sent or were refused, and lets the person send them again or clear them. */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../components';
import { useSession } from '../shell/session';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { dropBlocked, onSyncChange, queueIsStored, triggerFlush, type QueuedWrite } from '../api/offline';

/**
 * Batch 7: visible sync status. Shown when clinical writes are queued
 * (offline) or blocked (conflict / validation). Tapping "Retry" flushes;
 * "Clear" asks first, then drops items the user has reconciled manually.
 */
export default function SyncBanner() {
  const { language, highContrast } = useA11y();
  const fr = language === 'fr';
  const { id } = useSession();
  const [items, setItems] = useState<QueuedWrite[]>([]);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const off = onSyncChange(setItems);
    return off;
    // Another person sees their own entries only.
  }, [id]);

  const pending = items.filter((i) => !i.blocked_reason).length;
  const blocked = items.filter((i) => !!i.blocked_reason).length;
  if (pending === 0 && blocked === 0) return null;
  const lost = !queueIsStored();
  const words = asking
    ? (fr ? `Supprimer ${blocked} saisie(s) refusée(s) ? Elles ne sont pas dans le dossier du patient.` : `Delete ${blocked} refused ${blocked === 1 ? 'entry' : 'entries'}? They are not in the patient’s file.`)
    : (blocked > 0
      ? (fr ? `${blocked} saisie(s) refusée(s)` : `${blocked} refused ${blocked === 1 ? 'entry' : 'entries'}`)
      : (fr ? `${pending} saisie(s) en attente` : `${pending} ${pending === 1 ? 'entry' : 'entries'} waiting`))
      + (lost ? (fr ? '. Le téléphone ne peut pas les garder : ne fermez pas l’application.' : '. This phone cannot keep them: do not close the app.') : '');

  return (
    <View style={{ position: 'absolute', top: 6, left: 12, right: 12, zIndex: 999, flexDirection: 'row', alignItems: 'center', gap: space(2), paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 14, backgroundColor: highContrast ? '#000' : (blocked > 0 ? '#7F1D1D' : '#083344'), borderWidth: highContrast ? 2 : 0, borderColor: '#FFF' }}>
      <AppText weight="bold" color={highContrast ? '#FFF' : (blocked > 0 ? '#FCA5A5' : '#67E8F9')} style={{ fontSize: 12, flex: 1 }}>
        {words}
      </AppText>
      {pending > 0 && !asking ? (
        <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Réessayer' : 'Retry'} disabled={busy}
          onPress={async () => { setBusy(true); try { await triggerFlush(true); } finally { setBusy(false); } }}
          style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: highContrast ? '#FFF' : 'rgba(255,255,255,0.18)' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000' : '#FFF'}>{busy ? (fr ? '…' : '…') : (fr ? 'Réessayer' : 'Retry')}</AppText>
        </Pressable>
      ) : null}
      {blocked > 0 && asking ? (
        <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Garder les saisies' : 'Keep the entries'} onPress={() => setAsking(false)}
          style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: highContrast ? '#FFF' : 'rgba(255,255,255,0.18)' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000' : '#FFF'}>{fr ? 'Garder' : 'Keep'}</AppText>
        </Pressable>
      ) : null}
      {blocked > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={asking ? (fr ? 'Supprimer les saisies refusées' : 'Delete the refused entries') : (fr ? 'Effacer les saisies refusées' : 'Clear the refused entries')} disabled={busy}
          onPress={() => { if (!asking) return setAsking(true); setAsking(false); void dropBlocked(); }}
          style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: highContrast ? '#FFF' : 'rgba(255,255,255,0.18)' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000' : '#FFF'}>{asking ? (fr ? 'Supprimer' : 'Delete') : (fr ? 'Effacer' : 'Clear')}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
