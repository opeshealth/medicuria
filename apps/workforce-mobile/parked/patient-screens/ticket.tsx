import React, { useCallback, useState } from 'react';
import { Pressable, Share, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { AppText, Button, Icon, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, monoFont, radius, space } from '../../src/theme';
import { getMyRoom, getMyTicket } from '../patient-code/shared/api';
import { useAnnounce, usePoll, useT } from '../patient-code/shared/hooks';
import { cancelPublicTicket, getPublicTicket, type PublicTicket } from '../patient-code/shared/publicTicket';
import type { RoomInfo, Ticket } from '../patient-code/shared/types';
import { useSession } from '../../src/shell';

type Row = { label: string; note?: string; state: 'done' | 'now' | 'next' };

/** PatientTicket design: dark live ticket with progress ring and visit timeline. Works with or without an account. */
export default function PatientTicketScreen() {
  const router = useRouter();
  const tr = useT();
  const announce = useAnnounce();
  const session = useSession();
  const signedIn = session.kind === 'patient';
  const { palette, highContrast, textScale } = useA11y();
  const ringSize = Math.min(236, useWindowDimensions().width - 64);
  const hc = highContrast;

  const loadTicket = useCallback(() => (signedIn ? getMyTicket() : Promise.resolve(null)), [signedIn]);
  const loadRoom = useCallback(() => (signedIn ? getMyRoom() : Promise.resolve(null)), [signedIn]);
  const loadPublic = useCallback(() => (signedIn ? Promise.resolve(null) : getPublicTicket()), [signedIn]);
  const ticket = usePoll<Ticket | null>(loadTicket, (t) => (t && t.position && t.position > 11 ? 45_000 : 15_000));
  const room = usePoll<RoomInfo | null>(loadRoom, 15_000);
  const pub = usePoll<PublicTicket | null>(loadPublic, (p) => (p && (p.ahead ?? 99) > 10 ? 45_000 : 15_000));
  const [leaving, setLeaving] = useState(false);

  const t = ticket.data;
  const p = pub.data;
  const number = t?.ticket ?? p?.number;
  const status = t?.status ?? p?.status ?? '';
  const ahead = t ? (t.position ? t.position - 1 : 0) : (p?.ahead ?? (p?.position ? p.position - 1 : 0));
  const eta = t?.eta_minutes;
  const roomName = room.data?.consult_point?.name ?? p?.room?.name ?? t?.consult_point?.name ?? null;
  const doctor = room.data?.doctor?.name ?? null;
  const onSeat = p?.doctor_on_seat;

  const vitals = !!t?.timestamps?.vitals_recorded_at || ['vitals_done', 'in_consultation', 'completed'].includes(status);
  const withDoctor = status === 'in_consultation';
  const complete = status === 'completed';
  const time = (s?: string | null) => (s ? new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined);

  const rows: Row[] = [
    { label: tr.tlCheckedIn, note: time(t?.timestamps?.joined_at), state: 'done' },
    ...(t?.payment ? [{ label: tr.tlPaid, state: t.payment.cleared ? 'done' : 'now' } as Row] : []),
    { label: tr.tlVitals, note: time(t?.timestamps?.vitals_recorded_at), state: vitals ? 'done' : 'next' },
    { label: withDoctor || complete ? tr.tlWithDoctor : tr.tlWaitingDoctor, note: withDoctor || complete ? undefined : tr.tlNotify, state: complete ? 'done' : withDoctor || vitals ? 'now' : 'next' },
    { label: tr.tlAfter, note: tr.tlIfPrescribed, state: complete ? 'now' : 'next' },
  ];
  // Only one "now": the first not-done row.
  const firstOpen = rows.findIndex((x) => x.state !== 'done');
  rows.forEach((x, i) => { if (x.state !== 'done') x.state = i === firstOpen ? 'now' : 'next'; });
  const progress = rows.filter((x) => x.state === 'done').length / rows.length;

  const C = 2 * Math.PI * 104;
  const bg = hc ? '#FFF' : palette.clinicalNavy;
  const fg = hc ? '#000' : palette.glacier;
  const loading = (signedIn ? ticket.loading : pub.loading) && !number;

  async function leave() {
    setLeaving(true);
    try {
      await cancelPublicTicket();
      announce(tr.ticketEnded, 'tap');
      router.replace('/(patient)/home' as never);
    } catch {
      announce(tr.error, 'tap');
    } finally {
      setLeaving(false);
    }
  }

  const iconBtn = { width: minTarget, height: minTarget, borderRadius: 14, backgroundColor: bg, borderWidth: hc ? 2 : 0, borderColor: '#000', alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <Screen night accessibilityLabel={tr.yourVisit} style={{ maxWidth: 640 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(patient)/home' as never))} style={iconBtn}>
          <Icon name="back" size={26} strokeWidth={2} color={fg} />
        </Pressable>
        <AppText weight="semibold" inverse={!hc} accessibilityRole="header">{tr.yourVisit}</AppText>
        {number ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr.shareTicket} onPress={() => Share.share({ message: `${tr.ticket} ${number}` })} style={iconBtn}>
            <Icon name="share" size={26} color={fg} />
          </Pressable>
        ) : <View style={{ width: minTarget }} />}
      </View>

      {loading && <AppText inverse={!hc}>{tr.loading}</AppText>}
      {!loading && !number && (
        <View style={{ gap: space(3) }}>
          <AppText inverse={!hc}>{tr.noTicket}</AppText>
          <Button label={tr.startCheckIn} onPress={() => router.replace('/(patient)/check-in' as never)} />
        </View>
      )}

      {number && (
        <>
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View
              style={{ width: ringSize, height: ringSize }}
              accessible
              accessibilityLiveRegion="polite"
              accessibilityLabel={`${tr.ticket} ${number.split('').join(' ')}. ${tr.aheadSpoken(ahead, eta)}.`}
            >
              <Svg width={ringSize} height={ringSize} viewBox="0 0 236 236">
                <Circle cx={118} cy={118} r={104} fill="none" stroke={hc ? '#D7DCE1' : palette.imperial} strokeWidth={14} />
                <Circle cx={118} cy={118} r={104} fill="none" stroke={hc ? '#000' : palette.silverMist} strokeWidth={14} strokeLinecap="round" strokeDasharray={`${C}`} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 118 118)" />
              </Svg>
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
                <AppText variant="secondary" color={hc ? '#000' : palette.softSteel}>{tr.ticket}</AppText>
                <AppText weight="bold" inverse={!hc} style={{ fontSize: 52 * Math.min(textScale, 1.2), lineHeight: 60 * Math.min(textScale, 1.2), fontFamily: monoFont, letterSpacing: -1 }}>{number}</AppText>
                <AppText weight="semibold" color={hc ? '#000' : palette.silverMist}>{tr.ahead(ahead, eta)}</AppText>
              </View>
            </View>
            {!!roomName && (
              <View style={{ marginTop: space(2), paddingVertical: space(2), paddingHorizontal: 14, borderRadius: 12, backgroundColor: bg, borderWidth: hc ? 2 : 0 }}>
                <AppText variant="secondary" color={hc ? '#000' : palette.silverMist} style={{ fontSize: 15 * textScale }}>
                  {`${tr.waitNear} `}
                  <AppText variant="secondary" weight="bold" inverse={!hc} style={{ fontSize: 15 * textScale }}>{roomName}</AppText>
                  {doctor ? ` · ${doctor}` : onSeat == null ? '' : ` · ${onSeat ? tr.doctorOnSeat : tr.doctorNotOnSeat}`}
                </AppText>
              </View>
            )}
            {p?.room && (
              <AppText variant="secondary" color={hc ? '#000' : palette.softSteel}>
                {`${tr.door} ${p.room.door} · ${tr.block} ${p.room.block} · ${tr.floor} ${p.room.floor}`}
              </AppText>
            )}
          </View>

          <View style={{ backgroundColor: bg, borderRadius: radius.hero, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 6, borderWidth: hc ? 2 : 0 }} accessibilityRole="list">
            {rows.map((x, i) => {
              const last = i === rows.length - 1;
              const dot = x.state === 'done' ? (hc ? '#000' : palette.glacier) : x.state === 'now' ? (hc ? '#FFF' : palette.nightNavy) : bg;
              const ring = x.state === 'next' ? (hc ? '#000' : palette.slate) : hc ? '#000' : palette.glacier;
              const line = last ? 'transparent' : x.state === 'done' ? (hc ? '#000' : palette.glacier) : hc ? '#000' : palette.imperial;
              const color = hc ? '#000' : x.state === 'done' ? palette.glacier : x.state === 'now' ? palette.silverMist : palette.softSteel;
              const word = x.state === 'done' ? tr.done : x.state === 'now' ? tr.current : tr.notYet;
              return (
                <View key={x.label} style={{ flexDirection: 'row', gap: 14 }} accessible accessibilityLabel={`${x.label}, ${word}${x.note ? `. ${x.note}` : ''}`}>
                  <View style={{ alignItems: 'center' }}>
                    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: dot, borderWidth: 2, borderColor: ring, alignItems: 'center', justifyContent: 'center' }}>
                      {x.state === 'done' && <Icon name="tick" size={16} strokeWidth={3} color={hc ? '#FFF' : palette.nightNavy} />}
                    </View>
                    <View style={{ width: 2, flex: 1, minHeight: 18, backgroundColor: line }} />
                  </View>
                  <View style={{ paddingBottom: 14, gap: 2, flex: 1 }}>
                    <AppText weight="semibold" color={color}>{x.label}</AppText>
                    {!!x.note && <AppText variant="secondary" color={hc ? '#000' : palette.softSteel}>{x.note}</AppText>}
                  </View>
                </View>
              );
            })}
          </View>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {signedIn && t?.payment && !t.payment.cleared && (
              <View style={{ flex: 1 }}>
                <Button label={tr.payBill} onPress={() => router.push('/(patient)/pay' as never)} />
              </View>
            )}
            {!signedIn && p && (
              <View style={{ flex: 1 }}>
                <Button variant="inverse" label={tr.cancelTicket} loading={leaving} onPress={leave} />
              </View>
            )}
          </View>
        </>
      )}
    </Screen>
  );
}
