import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, Card, Icon, PresencePill, Screen } from '../../src/components';
import type { IconName } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, monoFont, radius, space } from '../../src/theme';
import { acceptTransfer, getMyRoom, getMyTicket } from '../patient-code/shared/api';
import { pillState, useAnnounce, usePoll, useT } from '../patient-code/shared/hooks';
import { setLastRoom } from '../patient-code/shared/store';
import { getPublicTicket, publicSteps, type PublicTicket, type StepState } from '../patient-code/shared/publicTicket';
import type { RoomInfo, Ticket } from '../patient-code/shared/types';
import { staffHome, useSession } from '../../src/shell';
import { useDemo } from '../../src/demo/useDemo';
import { demoPatientSignIn, demoStaffSignIn } from '../../src/demo/api';
import { DemoRoleButtons } from '../../src/demo/DemoRoleButtons';

/** Shortcuts on patient home: start a visit only without a ticket, pay only while the bill is unpaid. */
export function homeActions(t: Ticket | null | undefined): ('checkIn' | 'pay' | 'book' | 'notifications' | 'feedback')[] {
  const out: ('checkIn' | 'pay' | 'book' | 'notifications' | 'feedback')[] = [];
  if (t === null) out.push('checkIn');
  if (t && t.payment && !t.payment.cleared) out.push('pay');
  out.push('book', 'notifications', 'feedback');
  return out;
}

function steps(t: Ticket): StepState[] {
  const done = [true, !!t.payment?.cleared, !!t.timestamps?.vitals_recorded_at, t.status === 'in_consultation' || t.status === 'completed'];
  const first = done.indexOf(false);
  return done.map((d, i) => (d ? 'done' : i === first ? 'current' : 'todo'));
}

const URGENCY_TONE: Record<string, 'danger' | 'warning' | 'success' | 'primary'> = { red: 'danger', orange: 'warning', yellow: 'warning', green: 'success' };

/** One view model for both the signed-in ticket and the no-login public ticket. */
type View_ = { number: string; ahead: number; eta?: number | null; priority?: string | null; department?: string | null; steps: StepState[]; labels: string[] };

const noTicket = () => Promise.resolve(null);

export default function PatientHome() {
  const router = useRouter();
  const tr = useT();
  const session = useSession();
  const signedIn = session.kind === 'patient';
  const { palette, highContrast, textScale } = useA11y();
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  // Signed in: account ticket + room. Not signed in: the public ticket from the stored tracking token.
  const loadTicket = useCallback(() => (signedIn ? getMyTicket() : noTicket()), [signedIn]);
  const loadRoom = useCallback(() => (signedIn ? getMyRoom() : Promise.resolve(null)), [signedIn]);
  const loadPublic = useCallback(() => (signedIn ? noTicket() : getPublicTicket()), [signedIn]);
  const ticket = usePoll<Ticket | null>(loadTicket, (t) => (t && t.position && t.position > 11 ? 45_000 : 15_000));
  const room = usePoll<RoomInfo | null>(loadRoom, 15_000);
  const pub = usePoll<PublicTicket | null>(loadPublic, (p) => (p && (p.ahead ?? 99) > 10 ? 45_000 : 15_000));
  const [moving, setMoving] = useState(false);
  const demo = useDemo();
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // Demo mode (server-side flag): a sample patient with a ticket, or a staff role, in one tap.
  async function tryDemo(role: string) {
    if (demoBusy) return;
    setDemoBusy(role);
    setDemoError(null);
    try {
      if (role === 'patient') {
        await demoPatientSignIn();
      } else {
        const staffRole = await demoStaffSignIn(role);
        router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(staffRole) } } as never);
      }
    } catch {
      setDemoError(tr.demoFailed);
      announce(tr.demoFailed, 'tap');
    } finally {
      setDemoBusy(null);
    }
  }

  const prevRoomId = useRef<number | null | undefined>(undefined);
  const prevStatus = useRef<string | undefined>(undefined);

  useEffect(() => {
    const r = room.data;
    if (!r) return;
    setLastRoom(r);
    const id = r.consult_point?.id ?? null;
    if (prevRoomId.current !== undefined && prevRoomId.current !== id && r.consult_point) {
      announce(tr.moved(r.consult_point.name, r.consult_point.door), 'moved');
      router.push('/(patient)/room-changed' as never);
    }
    prevRoomId.current = id;
  }, [room.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = ticket.data?.status ?? pub.data?.status;
  useEffect(() => {
    if (prevStatus.current !== undefined && status !== prevStatus.current && status === 'in_consultation') announce(tr.called, 'called');
    prevStatus.current = status;
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function move(id: number) {
    setMoving(true);
    try {
      const r = await acceptTransfer(id);
      prevRoomId.current = r.consult_point?.id ?? null;
      room.setData(r);
      setLastRoom(r);
      if (r.consult_point) announce(tr.moved(r.consult_point.name, r.consult_point.door), 'moved');
      router.push('/(patient)/room-changed' as never);
    } catch {
      announce(tr.error, 'tap');
    } finally {
      setMoving(false);
    }
  }

  const t = ticket.data;
  const p = pub.data;
  const r = room.data;
  const v: View_ | null = t
    ? {
        number: t.ticket, ahead: t.position ? t.position - 1 : 0, eta: t.eta_minutes, priority: t.priority,
        department: t.consult_point?.name ?? null, steps: steps(t), labels: [tr.checkedIn, tr.paid, tr.vitals, tr.doctor],
      }
    : p
      ? {
          number: p.number, ahead: p.ahead ?? (p.position ? p.position - 1 : 0), priority: p.priority,
          department: p.department, steps: publicSteps(p.status), labels: [tr.checkedIn, tr.vitals, tr.doctor],
        }
      : null;

  const loading = (signedIn ? ticket.loading : pub.loading) && !v;
  const failed = !!(signedIn ? ticket.error : pub.error);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? tr.goodMorning : hour < 18 ? tr.goodAfternoon : tr.goodEvening;
  const hc = highContrast;
  const ink = hc ? '#000' : palette.clinicalNavy;

  type Tile = { key: string; label: string; icon: IconName; href: string; tone?: 'neutral'; hint?: string };
  const priv = (href: string) => (signedIn ? href : '/(patient)/sign-in');
  const tiles: Tile[] = [
    ...(!v ? [{ key: 'checkIn', label: tr.checkIn, icon: 'checkIn' as IconName, href: '/(patient)/check-in' }] : []),
    { key: 'book', label: tr.bookVisit, icon: 'calendar', href: '/(patient)/book' },
    { key: 'results', label: tr.results, icon: 'flask', href: priv('/(patient)/records'), hint: signedIn ? undefined : tr.verifyToSee },
    { key: 'medicines', label: tr.medicines, icon: 'pill', href: priv('/(patient)/records'), hint: signedIn ? undefined : tr.verifyToSee },
    ...(signedIn && t?.payment && !t.payment.cleared ? [{ key: 'pay', label: tr.payBill, icon: 'card' as IconName, href: '/(patient)/pay', tone: 'neutral' as const }] : []),
    { key: 'feedback', label: tr.feedback, icon: 'message', href: '/(patient)/feedback' },
  ];

  return (
    <Screen padded={false} accessibilityLabel={tr.yourTicket}>
      {/* Navy header */}
      <View style={{ backgroundColor: hc ? '#FFF' : palette.clinicalNavy, paddingTop: space(6), paddingHorizontal: wide ? Math.max(space(5), (width - 720) / 2 + space(4)) : space(5), paddingBottom: v ? 92 : space(6), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: hc ? 2 : 0 }}>
        <View style={{ gap: space(1), flex: 1 }}>
          <AppText variant="secondary" color={hc ? '#000' : palette.softSteel} style={{ fontSize: 15 * textScale }}>{greeting}</AppText>
          <AppText variant="title" inverse={!hc} accessibilityRole="header" style={{ fontSize: 26 * textScale }}>{session.name ?? tr.welcomeGuest}</AppText>
        </View>
        {signedIn && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.notifications}
            onPress={() => router.push('/(patient)/notifications' as never)}
            style={{ width: minTarget, height: minTarget, borderRadius: 14, backgroundColor: hc ? '#FFF' : palette.imperial, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.imperial, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="bell" size={24} color={hc ? '#000' : palette.glacier} />
          </Pressable>
        )}
      </View>

      <View style={{ paddingHorizontal: space(4), gap: space(4), marginTop: v ? -76 : space(4), paddingBottom: space(6), width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        {loading && <AppText>{tr.loading}</AppText>}
        {failed && (
          <Card>
            <AppText color={palette.danger} accessibilityRole="alert">{`! ${tr.error}`}</AppText>
            <Button variant="secondary" label={tr.retry} icon={<Icon name="refresh" size={20} color={palette.clinicalNavy} />} onPress={() => { ticket.refresh(); room.refresh(); pub.refresh(); }} />
          </Card>
        )}

        {/* Ticket card */}
        {v && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${tr.yourTicket} ${v.number.split('').join(' ')}. ${tr.aheadSpoken(v.ahead, v.eta)}.`}
            accessibilityHint={tr.openTicket}
            accessibilityLiveRegion="polite"
            onPress={() => router.push('/(patient)/ticket' as never)}
            style={{ backgroundColor: palette.white, borderRadius: radius.hero, padding: 18, gap: 14, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.silverMist }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flex: 1 }}>
                <AppText variant="secondary" weight="semibold" color={hc ? '#000' : palette.techBlue} style={{ flex: 1 }}>
                  {v.department ? `${tr.visitInProgress} · ${v.department}` : tr.visitInProgress}
                </AppText>
              </View>
              {!!v.priority && tr.urgency[v.priority.toLowerCase()] && (
                <Badge tone={URGENCY_TONE[v.priority.toLowerCase()] ?? 'primary'} label={tr.urgency[v.priority.toLowerCase()]} />
              )}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space(2) }}>
              <View style={{ gap: 2, flexShrink: 1 }}>
                <AppText variant="caption" weight="regular" color={palette.slate}>{tr.yourTicket}</AppText>
                <AppText weight="bold" color={ink} adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 44 * textScale, lineHeight: 52 * textScale, letterSpacing: -1, fontFamily: monoFont }}>{v.number}</AppText>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <AppText variant="caption" weight="regular" color={palette.slate}>{tr.aheadOfYou}</AppText>
                <AppText weight="bold" color={hc ? '#000' : palette.techBlue} style={{ fontSize: 28 * textScale, lineHeight: 34 * textScale }}>{String(v.ahead)}</AppText>
                {!!v.eta && <AppText variant="caption" weight="regular" color={palette.slate}>{tr.minutes(v.eta)}</AppText>}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {v.steps.map((s, i) => (
                <View key={v.labels[i]} style={{ flex: 1, minWidth: 0, gap: 6 }} accessible accessibilityLabel={`${v.labels[i]}: ${s === 'done' ? tr.done : s === 'current' ? tr.current : tr.notYet}`}>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: s === 'done' ? (hc ? '#000' : palette.techBlue) : palette.silverMist }} />
                  <AppText variant="caption" color={s === 'done' ? ink : palette.slate}>{v.labels[i]}</AppText>
                </View>
              ))}
            </View>
          </Pressable>
        )}

        {/* No ticket: check in straight away, no account */}
        {!v && !loading && !failed && (
          <Card>
            <AppText variant="headline" accessibilityRole="header">{tr.noTicket}</AppText>
            <AppText variant="secondary">{tr.noTicketHint}</AppText>
            <Button size="large" label={tr.startCheckIn} onPress={() => router.push('/(patient)/check-in' as never)} iconRight icon={<Icon name="arrowRight" size={20} strokeWidth={2} color={palette.white} />} />
          </Card>
        )}

        {/* Demo mode only: try the app as a sample patient or a staff role */}
        {!signedIn && demo.enabled && (
          <Card>
            <DemoRoleButtons title={tr.demoTitle} body={tr.demoBody} roles={demo.roles} names={tr.demoRoles} a11yLabel={tr.demoStaffAs}
              busy={demoBusy} error={demoError} onPick={tryDemo}>
              <Button label={tr.demoPatient} icon={<Icon name="profile" size={20} color={palette.white} />} accessibilityHint={tr.demoPatientHint} loading={demoBusy === 'patient'}
                disabled={demoBusy !== null && demoBusy !== 'patient'} onPress={() => tryDemo('patient')} />
            </DemoRoleButtons>
          </Card>
        )}

        {/* Shortcut tiles */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {tiles.map((a) => (
            <Pressable
              key={a.key}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              accessibilityHint={a.hint}
              onPress={() => router.push(a.href as never)}
              style={{ flexBasis: wide ? '22%' : '30%', flexGrow: 1, maxWidth: wide ? '24%' : '32%', minHeight: 96, backgroundColor: palette.white, borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: space(2), alignItems: 'center', gap: space(2), borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.silverMist }}
            >
              <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={a.icon} size={28} color={ink} />
              </View>
              <AppText variant="caption" color={ink} center>{a.label}</AppText>
            </Pressable>
          ))}
        </View>

        {/* Room + doctor (signed-in room service) */}
        {r?.doctor && r.consult_point && (
          <Card>
            <AppText variant="secondary" accessibilityRole="header">{tr.yourRoom}</AppText>
            <AppText variant="headline">{`${r.consult_point.name} · ${tr.door} ${r.consult_point.door}`}</AppText>
            <PresencePill state={pillState(r.doctor.presence.state)} label={`${r.doctor.name} · ${r.doctor.presence.label}`} />
          </Card>
        )}

        {/* Shorter queue offer */}
        {r?.offer && (
          <Card accessibilityRole="summary">
            <Badge tone="primary" label={tr.shorter} />
            <AppText variant="headline">{r.offer.name}</AppText>
            <AppText>{`${tr.door} ${r.offer.door} · ${tr.block} ${r.offer.block} · ${tr.floor} ${r.offer.floor}`}</AppText>
            <AppText variant="secondary">{tr.waiting(r.offer.waiting)}</AppText>
            {r.offer.doctor && <PresencePill state={pillState(r.offer.doctor.presence.state)} label={`${r.offer.doctor.name} · ${r.offer.doctor.presence.label}`} />}
            <Button label={tr.moveTo(r.offer.name)} icon={<Icon name="swap" size={20} color={palette.white} />} loading={moving} onPress={() => move(r.offer!.id)} accessibilityHint={tr.waiting(r.offer.waiting)} />
          </Card>
        )}

        {!signedIn && (
          <Button variant="secondary" label={tr.verifyToSee} icon={<Icon name="shieldCheck" size={20} color={palette.clinicalNavy} />} onPress={() => router.push('/(patient)/sign-in' as never)} />
        )}
        <Button variant="ghost" label={tr.settings} icon={<Icon name="settings" size={20} color={hc ? '#000' : palette.glacier} />} onPress={() => router.push('/(patient)/accessibility' as never)} />
      </View>
    </Screen>
  );
}
