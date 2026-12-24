import React, { useState } from 'react';
import { Modal, TextInput, View } from 'react-native';
import { AppText, Button } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { P, useCan } from '../medicuria/permissions';
import { FEATURE_READY } from '../medicuria/features';
import { quarantineBatch, recallBatch, releaseQuarantine } from './api';
import { pharmacyError, usePharmacyText } from './text';
import { pharmacyWord } from './words';

/** True when the signed-in person holds any batch action grant (pharmacy.stock.propose or pharmacy.stock.approve). */
export function useCanHoldBatches(): boolean {
  return useCan(P.pharmacyStockPropose, P.pharmacyStockApprove) && FEATURE_READY.pharmacyBatchHold;
}

/**
 * Quarantine / recall (pharmacy.stock.propose, reason 3–200 chars) and quarantine release (pharmacy.stock.approve). Maker/checker is the
 * service's: releasing a quarantine by the person who quarantined it is refused (approver_must_be_independent) and the refusal is shown.
 */
export function BatchActions({ batch, onClose, onDone }: { batch: { id: string; label: string; status: string } | null; onClose: () => void; onDone: () => void }) {
  const t = usePharmacyText();
  const { palette, language } = useA11y();
  const canPropose = useCan(P.pharmacyStockPropose);
  const canApprove = useCan(P.pharmacyStockApprove);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = reason.trim().length >= 3 && reason.trim().length <= 200;

  async function act(step: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await step(); setReason(''); onDone(); }
    catch (e) { setError(pharmacyError(e, language === 'fr' ? 'fr' : 'en')); }
    finally { setBusy(false); }
  }

  return (
    <Modal visible={!!batch} animationType="slide" onRequestClose={onClose}>
      {batch ? (
        <View style={{ flex: 1, backgroundColor: palette.glacier, paddingTop: 60, paddingHorizontal: 20, gap: space(3) }}>
          <AppText variant="title" accessibilityRole="header">{t.hold}</AppText>
          <AppText variant="secondary">{batch.label} · {pharmacyWord(batch.status, language === 'fr' ? 'fr' : 'en')}</AppText>
          {batch.status === 'ACTIVE' && canPropose ? (
            <>
              <TextInput value={reason} onChangeText={setReason} placeholder={t.reason} accessibilityLabel={t.reason} maxLength={200}
                style={{ minHeight: minTarget, borderWidth: 1, borderColor: palette.silverMist, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: palette.nightNavy, backgroundColor: palette.white }} />
              <Button label={t.quarantine} loading={busy} disabled={busy || !ok} onPress={() => void act(() => quarantineBatch(batch.id, reason))} />
              <Button label={t.recall} variant="secondary" loading={busy} disabled={busy || !ok} onPress={() => void act(() => recallBatch(batch.id, reason))} />
            </>
          ) : null}
          {batch.status === 'QUARANTINED' && canApprove ? (
            <>
              <AppText variant="caption">{t.holdNote}</AppText>
              <Button label={t.releaseHold} loading={busy} disabled={busy} onPress={() => void act(() => releaseQuarantine(batch.id))} />
            </>
          ) : null}
          {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
          <Button label={t.close} variant="secondary" onPress={onClose} />
        </View>
      ) : null}
    </Modal>
  );
}
