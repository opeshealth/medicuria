/**
 * Privacy requests (privacy-core, M32), read only (m32:read): access, correction, complaint and incident cases of this facility.
 * No patient record is opened here; review and fulfilment stay with the privacy officer roles.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { space } from '../../src/theme';
import { KScreen, KTabs, useKit } from '../../src/g7/kit';
import { codeWord, privacyCases } from '../../src/admin/api';
import { Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

const S = {
  en: { eyebrow: 'Privacy', title: 'Privacy requests', open: 'Open', closed: 'Closed', loading: 'Loading…', empty: 'No requests.', closedOn: 'Closed', reason: 'Reason',
    cat: { ACCESS: 'Access request', CORRECTION: 'Correction request', COMPLAINT: 'Complaint', INCIDENT: 'Privacy incident' } as Record<string, string> },
  fr: { eyebrow: 'Confidentialité', title: 'Demandes de confidentialité', open: 'Ouvertes', closed: 'Clôturées', loading: 'Chargement…', empty: 'Aucune demande.', closedOn: 'Clôturée', reason: 'Motif',
    cat: { ACCESS: 'Demande d’accès', CORRECTION: 'Demande de rectification', COMPLAINT: 'Plainte', INCIDENT: 'Incident de confidentialité' } as Record<string, string> },
};

export default function AdminPrivacy() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [status, setStatus] = useState<'OPEN' | 'CLOSED'>('OPEN');
  const load = useCallback(() => privacyCases(status), [status]);
  const [state, reload] = useLoad(load, lang, 60_000);
  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      <KTabs k={k} tabs={[{ key: 'OPEN', label: s.open }, { key: 'CLOSED', label: s.closed }]} value={status} onChange={setStatus} />
      <LoadView k={k} state={state} onRetry={reload} loading={s.loading} empty={s.empty} isEmpty={(v) => v.length === 0}>
        {(rows) => <View style={{ gap: space(2) }}>{rows.map((c) => (
          <Row key={c.id} k={k} title={s.cat[c.category] ?? c.category} badge={codeWord(c.status, lang)}
            lines={[`${s.reason}: ${codeWord(c.reason, lang)}`, when(c.created_at), c.closed_at ? `${s.closedOn}: ${when(c.closed_at)}${c.close_reason ? ` · ${codeWord(c.close_reason, lang)}` : ''}` : null]} />
        ))}</View>}
      </LoadView>
    </KScreen>
  );
}
