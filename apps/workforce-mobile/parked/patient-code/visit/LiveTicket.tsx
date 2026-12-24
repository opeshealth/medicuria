import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { ApiError } from '../../../src/api/client';
import { useAnnounce } from '../shared/hooks';
import { useT } from '../words/visit';
import { DCard, Eyebrow } from './design';
import { PublicTicket, cancelPublicTicket, getPublicTicket, setTrackingToken } from './public';

const POLL_MS = 15_000;

/** Live, account-free view of a public ticket, polled from its tracking token. */
export function LiveTicket({ token, initial, onClosed }: { token: string; initial: PublicTicket | null; onClosed: (reason: 'cancelled' | 'gone') => void }) {
  const t = useT();
  const announce = useAnnounce();
  const { palette, highContrast: hc } = useA11y();
  const [ticket, setTicket] = useState<PublicTicket | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const lastRoom = useRef<string | null>(initial?.room?.name ?? null);

  const refresh = useCallback(async () => {
    try {
      const next = await getPublicTicket(token);
      setError(false);
      setTicket(next);
      const room = next.room?.name ?? null;
      if (room && room !== lastRoom.current) announce(`${t.goTo} ${t.roomLine(next.room!)}`, 'called');
      lastRoom.current = room;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        await setTrackingToken(null);
        onClosed('gone');
      } else setError(true);
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    if (!initial) refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  async function cancel() {
    setBusy(true);
    try {
      await cancelPublicTicket(token);
      await setTrackingToken(null);
      announce(t.cancelled, 'tap');
      onClosed('cancelled');
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!ticket) return <AppText variant="secondary">{t.loading}</AppText>;
  const urgent = ticket.priority === 'emergency' || ticket.priority === 'urgent';
  const ink = hc ? '#000000' : palette.nightNavy;

  return (
    <View style={{ gap: 14 }}>
      <DCard radius={24} style={{ alignItems: 'center', gap: space(2), paddingVertical: space(6) }}>
        <Eyebrow>{t.yourTicket}</Eyebrow>
        <AppText
          accessibilityLabel={`${t.yourTicket} ${ticket.number.split('').join(' ')}`}
          style={{ fontVariant: ['tabular-nums'], fontSize: 56, lineHeight: 64, fontWeight: '700', letterSpacing: 2 }}
          color={ink}
        >
          {ticket.number}
        </AppText>
        {ticket.department ? <AppText variant="secondary">{ticket.department}</AppText> : null}
        {urgent && <Badge label={t.urgentTicket} tone="danger" />}
        <View accessibilityLiveRegion="polite" style={{ alignItems: 'center', gap: 2, marginTop: space(2) }}>
          {ticket.ahead !== null && <AppText variant="headline" weight="semibold" color={ink}>{t.ahead(ticket.ahead)}</AppText>}
          {ticket.position !== null && <AppText variant="secondary">{t.positionN(ticket.position)}</AppText>}
        </View>
      </DCard>

      {ticket.room && (
        <DCard radius={18} style={{ borderWidth: 2, borderColor: hc ? '#000' : palette.techBlue }}>
          <Eyebrow color={hc ? '#000' : palette.techBlue}>{t.goTo}</Eyebrow>
          <AppText variant="headline" weight="semibold" accessibilityRole="alert">{t.roomLine(ticket.room)}</AppText>
          {ticket.doctor_on_seat !== null && (
            <AppText variant="secondary">{ticket.doctor_on_seat ? t.doctorIn : t.doctorOut}</AppText>
          )}
        </DCard>
      )}

      {error && (
        <View accessibilityRole="alert">
          <AppText weight="semibold" color={hc ? '#000' : palette.danger}>{t.error}</AppText>
        </View>
      )}
      <AppText variant="secondary" center color={palette.slate}>{t.liveNote}</AppText>
      <Button label={t.cancelTicket} variant="secondary" onPress={cancel} loading={busy} disabled={busy} />
    </View>
  );
}
