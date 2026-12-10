import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { dropBlocked, onSyncChange, triggerFlush, type QueuedWrite } from '../api/offline';

/**
 * Batch 7: visible sync status. Shown when clinical writes are queued
 * (offline) or blocked (conflict / validation). Tapping "Retry" flushes;
 * "Clear blocked" drops items the user has reconciled manually.
 */
export default function SyncBanner() {
  const { language, highContrast } = useA11y();
  const fr = language === 'fr';
  const [items, setItems] = useState<QueuedWrite[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const off = onSyncChange(setItems);
    return off;
  }, []);

  const pending = items.filter((i) => !i.blocked_reason).length;
  const blocked = items.filter((i) => !!i.blocked_reason).length;
  if (pending === 0 && blocked === 0) return null;

  return (
    <View style={{ position: 'absolute', top: 6, left: 12, right: 12, zIndex: 999, flexDirection: 'row', alignItems: 'center', gap: space(2), paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 14, backgroundColor: highContrast ? '#000' : (blocked > 0 ? '#7F1D1D' : '#083344'), borderWidth: highContrast ? 2 : 0, borderColor: '#FFF' }}>
      <AppText weight="bold" color={highContrast ? '#FFF' : (blocked > 0 ? '#FCA5A5' : '#67E8F9')} style={{ fontSize: 12 }}>
        {blocked > 0
          ? (fr ? `${blocked} écriture(s) bloquée(s)` : `${blocked} blocked write${blocked === 1 ? '' : 's'}`)
          : (fr ? `${pending} écriture(s) en attente` : `${pending} write${pending === 1 ? '' : 's'} waiting`)}
      </AppText>
      <View style={{ flex: 1 }} />
      {pending > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Réessayer' : 'Retry'} disabled={busy}
          onPress={async () => { setBusy(true); try { await triggerFlush(); } finally { setBusy(false); } }}
          style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: highContrast ? '#FFF' : 'rgba(255,255,255,0.18)' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000' : '#FFF'}>{busy ? (fr ? '…' : '…') : (fr ? 'Réessayer' : 'Retry')}</AppText>
        </Pressable>
      ) : null}
      {blocked > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={fr ? 'Effacer bloqués' : 'Clear blocked'} disabled={busy}
          onPress={() => { void dropBlocked(); }}
          style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(2.5), borderRadius: 999, backgroundColor: highContrast ? '#FFF' : 'rgba(255,255,255,0.18)' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000' : '#FFF'}>{fr ? 'Effacer' : 'Clear'}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
