/**
 * Desk home of the staff phone drawing (22-staff-phone-app.html): the drawn hero (.hero: desk icon, desk · today in the
 * hospital time zone, the signed-in name, a "My check-in code" button; no sample figures), then the paused form card,
 * what needs attention, and the first lines of the desk's main list. The menu sections are in the side menu (shell/StaffMenu.tsx).
 * The drawing's large banner with charts is parked by the owner (HANDOVER.md, 17 December 2026) and is not built.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { AppText, Screen, StateView } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useModulesOff } from '../../../src/medicuria/modulesOff';
import { useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { SPEC, screenOf, sid, tr } from '../../../src/drawn/spec';
import { deskIcon, iconFor } from '../../../src/drawn/icons';
import { IOS } from '../../../src/drawn/look';
import { HospitalSeal } from '../../../src/hospital/HospitalSeal';
import { useDeskMenu } from '../../../src/drawn/menu';
import { shortLabel } from '../../../src/drawn/words';
import { ButtonGrid, Card, Credit, MenuGroup, SectionTitle } from '../../../src/drawn/ui';
import { discardPausedForm, hydratePausedForm, usePausedForms } from '../../../src/drawn/paused';
import { useOpenDrawn } from '../../../src/drawn/useOpenDrawn';
import { formatHospitalDate, useHospitalTimeZone } from '../../../src/drawn/hospitalTime';
import { Columns, useLayout } from '../../../src/drawn/layout';
import { Note, RecordRow } from '../../../src/drawn/parts';
import { useMaySee } from '../../../src/drawn/access';
import { useCtx } from '../../../src/drawn/useCtx';
import { useLoad } from '../../../src/drawn/useLoad';
import { HOME, wireOf } from '../../../src/drawn/wire';
import type { Ctx } from '../../../src/drawn/wire/types';
import { Icon } from '../../../src/components';
import { jobOf, jobTitle } from '../../../src/medicuria/jobs';
import { readMyRecord } from '../../../src/medicuria/staffSession';
import { askSignOut, setDesk } from '../../../src/shell/session';

export default function DeskHome() {
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const session = useSession();
  const router = useRouter();
  const ctx = useCtx();
  const desk = ctx?.desk ?? null;
  const paused = usePausedForms();
  const urgent = useLoad(`home:${desk}`, ctx && HOME[ctx.desk] ? () => HOME[ctx.desk](ctx) : null, fr);
  const open = useOpenDrawn(desk);
  const zone = useHospitalTimeZone();
  const menu = useDeskMenu(desk);
  const maySee = useMaySee(desk);
  const modulesOff = useModulesOff();
  const attention = urgent.data?.filter((u) => u.screen && maySee(u.screen)), notices = urgent.data?.filter((u) => !u.screen) ?? [];
  const { wide } = useLayout();
  useEffect(() => { void hydratePausedForm(session.id); }, [session.id]);
  // The desk comes from the person's job. A job the app does not know is read once from their staff record; nobody is asked.
  const [unknown, setUnknown] = useState(false);
  const home = jobOf(session.job)?.home;
  useEffect(() => {
    // A job with a working page of its own opens it at once; the staff record only adds the name.
    if (!desk && home) router.replace(home as never);
    if (desk && session.name) return;
    let live = true;
    void readMyRecord().then((r) => {
      if (!live || desk) return;
      if (home) return;
      if (r.desk) setDesk(r.desk); else setUnknown(true);
    });
    return () => { live = false; };
  }, [desk, home, session.id, session.name, router]);

  // The kiosk has one page only.
  useEffect(() => { if (desk === 'kiosk') router.replace('/(staff)/desk/ticket' as never); }, [desk, session.id, router]);

  if (!desk && unknown) return (
    <Screen>
      <Card>
        <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20 }} color={palette.nightNavy}>{fr ? 'Votre fonction n’est pas encore réglée' : 'Your job is not set yet'}</AppText>
        <AppText color={palette.slate}>{fr ? 'Demandez aux ressources humaines de renseigner votre fonction dans votre dossier, puis réessayez.' : 'Ask human resources to enter your job in your staff record, then try again.'}</AppText>
        <ButtonGrid items={[
          { label: fr ? 'Réessayer' : 'Try again', icon: 'refresh', go: true, onPress: () => { setUnknown(false); void readMyRecord().then((r) => { if (r.desk) setDesk(r.desk); else setUnknown(true); }); } },
          { label: fr ? 'Se déconnecter' : 'Sign out', icon: 'logout', onPress: () => { void askSignOut().then((out) => { if (out) router.replace('/' as never); }); } },
        ]} />
      </Card>
    </Screen>
  );
  if (!desk || desk === 'kiosk') return <Screen><StateView kind="loading" /></Screen>;
  const d = SPEC.desks[desk];
  const today = formatHospitalDate(new Date(), zone, fr, { weekday: 'long', day: 'numeric', month: 'long' });
  const first = d.bar.map(sid).find(maySee);
  const titleOf = (id: string) => tr(screenOf(desk, id)?.title ?? id, language);
  const small = (['w-colours', 'w-gate-code'] as const).filter((id) => screenOf(desk, id) && maySee(id))
    .map((id) => ({ label: tr(shortLabel(screenOf(desk, id)!.title), language), icon: iconFor(screenOf(desk, id)!.title), onPress: () => open(id) }));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Medicuria', headerTitleAlign: IOS ? 'center' : 'left', headerTitle: () => <HospitalSeal size={40} white /> }} />
      {/* Drawn hero (.hero): desk icon, desk · today, signed-in name; then My check-in code. */}
      <View style={{ backgroundColor: palette.clinicalNavy, borderRadius: 16, padding: 14, gap: space(3) }}>
        <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
          <View style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={deskIcon(desk)} size={24} color={palette.white} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="caption" color={palette.iceCyan}>{`${tr(jobTitle(session.job, desk) ?? d.name, language)} · ${today}`}</AppText>
            <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20, lineHeight: 26 }} color={palette.white}>{session.name || tr(jobTitle(session.job, desk) ?? d.name, language)}</AppText>
          </View>
        </View>
      </View>
      {screenOf(desk, 'w-attendance') && maySee('w-attendance') ? (
        <RecordRow row={{ id: 'attendance', title: titleOf('w-attendance'), sub: fr ? 'Planning, jours travaillés et heures dues' : 'Timetable, days worked and hours owed' }} go={fr ? 'Ouvrir' : 'Open'} onPress={() => open('w-attendance')} />
      ) : null}
      <ButtonGrid items={small} />

      {paused.map((f) => (
        <Card key={f.href}>
          <AppText weight="bold" color={palette.nightNavy}>{[`${fr ? 'En pause' : 'Paused'} · ${tr(f.title, language)}`, f.row?.title].filter(Boolean).join(' · ')}</AppText>
          <AppText variant="secondary" color={palette.slate}>{f.unknown ? (fr ? 'Envoyé sans réponse : ouvrez pour l’envoyer de nouveau' : 'Sent without an answer: open it to send it again') : fr ? 'Rien n’a encore été envoyé' : 'Nothing was sent yet'}</AppText>
          <ButtonGrid items={[
            { label: fr ? 'Reprendre' : 'Resume', icon: 'tick', go: true, onPress: () => router.push(f.href as never) },
            { label: fr ? 'Abandonner' : 'Discard', icon: 'close', onPress: () => { void discardPausedForm(f.href); } },
          ]} />
        </Card>
      ))}

      {HOME[desk] ? (
        <View style={{ gap: space(2) }}>
          <SectionTitle>{fr ? 'À traiter maintenant' : 'Needs attention now'}</SectionTitle>
          {urgent.loading && !urgent.data ? <StateView kind="loading" /> : null}
          {urgent.error ? <Note tone="warn" text={urgent.error} /> : null}
          {notices.map((u) => <Note key={u.label} tone={u.tone === 'info' ? 'info' : 'warn'} text={tr(u.label, language)} />)}
          {attention && !attention.length && !notices.length ? <Note tone="ok" text={fr ? 'Rien d’urgent pour l’instant.' : 'Nothing urgent right now.'} /> : null}
          {attention?.map((u) => <RecordRow key={u.screen + u.label} row={{ id: u.screen, title: tr(u.label, language), status: { label: String(u.count), tone: u.tone ?? 'warn' } }} icon={iconFor(screenOf(desk, u.screen)?.title ?? u.label)} go={fr ? 'Ouvrir' : 'Open'} onPress={() => open(u.screen)} />)}
        </View>
      ) : null}

      {!first && modulesOff.length ? <Note tone="info" text={fr ? 'Les pages de votre poste ne sont pas activées dans cet établissement. Votre profil et vos congés restent dans le menu.' : 'The pages of your desk are not switched on at this hospital. Your profile and leave are still in the menu.'} /> : null}
      {first ? <MainList ctx={ctx!} screen={first} title={titleOf(first)} onOpen={() => open(first)} /> : null}

      {/* On a phone the sections are in the side menu, as drawn; a tablet or iPad has the room to show them here too. */}
      {wide ? <Columns>{menu.map((m, n) => <MenuGroup key={`${n}${m.heading}`} heading={m.heading} rows={m.rows} />)}</Columns> : null}
      <Credit />
    </Screen>
  );
}

/** The first lines of the desk's main list, read from its service; the whole list is one tap away. */
function MainList({ ctx, screen, title, onOpen }: { ctx: Ctx; screen: string; title: string; onOpen: () => void }) {
  const fr = ctx.lang === 'fr';
  const list = wireOf(ctx.desk, screen)?.list;
  const rows = useLoad(`${ctx.desk}:${screen}:`, list ? () => list.load(ctx) : null, fr);
  if (!list) return null;
  return (
    <View style={{ gap: space(2) }}>
      <SectionTitle>{title}</SectionTitle>
      {rows.loading && !rows.data ? <StateView kind="loading" /> : null}
      {rows.error ? <Note tone="warn" text={rows.error} /> : null}
      {rows.data && !rows.data.length ? <Note tone="info" text={tr(list.empty, ctx.lang) || (fr ? 'Rien dans cette liste.' : 'Nothing in this list.')} /> : null}
      {rows.data?.slice(0, 3).map((r) => <RecordRow key={r.id} row={r} go={fr ? 'Ouvrir' : 'Open'} onPress={onOpen} />)}
      {(rows.data?.length ?? 0) > 3 ? <ButtonGrid items={[{ label: fr ? `Voir les ${rows.data!.length}` : `See all ${rows.data!.length}`, icon: 'list', onPress: onOpen }]} /> : null}
    </View>
  );
}
