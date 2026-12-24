/**
 * One imaging request on the phone: details, screening review, booking, acquisition, PACS viewer launch, report drafting and verification.
 * Each action is offered only for the grant the person holds and the state the request is in; the service decides and its refusal is shown
 * in words (never hidden). A command whose answer did not arrive keeps its commandId so the retry is replayed, never duplicated.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Linking, View } from 'react-native';
import { AppText, Badge, Button, Card } from '../components';
import { space } from '../theme';
import { Choices, Field } from '../triage/ui';
import { idempotencyKey } from '../medicuria/gateway';
import { P, usePermissions } from '../medicuria/permissions';
import { useSession } from '../shell/session';
import { appointmentsDay } from '../clinic/api';
import { useA11y } from '../a11y/A11yProvider';
import { showDateTime } from '../drawn/wire/util';
import { useCommand as useKeptCommand, type Send } from '../lab/useCommand';
import { digits, patientNames, words } from '../drawn/wire/lab/common';
import {
  ACQUISITION_OUTCOMES, AMEND_REASONS, RETURN_REASONS, REVIEW_DECISIONS, REVIEW_REASONS, acquire, book, criticalDefinitions, draftReport, editReport, requestDetail,
  returnReport, safeViewerUrl, screeningReview, submitReport, verifyReport, viewerLaunch, type ConfigItem, type ImagingDetail, type ReportVersion,
} from './api';
import { imagingError, useImagingT, type ImagingStrings } from './i18n';
import { answersOf, eventName, modalityName } from './words';

type Msg = { ok: boolean; text: string } | null;
/** The language of the reader, for dates and coded words. */
const useLang = () => (useA11y().language === 'fr' ? 'fr' as const : 'en' as const);

/** Runs one command with a kept key and moment (lab/useCommand), and says what came of it. */
function useCommand(t: ImagingStrings, onDone: () => void) {
  const { busy, pending, run: send } = useKeptCommand();
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (fn: Send<unknown>, okText: string) => {
    try {
      await send(fn);
      setMsg({ ok: true, text: okText }); AccessibilityInfo.announceForAccessibility(okText);
      onDone();
    } catch (e) { const text = imagingError(t, e); setMsg({ ok: false, text }); AccessibilityInfo.announceForAccessibility(text); }
  };
  const fail = (text: string) => { setMsg({ ok: false, text }); AccessibilityInfo.announceForAccessibility(text); };
  return { run, fail, msg, busy, pending };
}

function Message({ msg }: { msg: Msg }) {
  return msg ? <AppText accessibilityRole={msg.ok ? undefined : 'alert'} weight="semibold">{msg.text}</AppText> : null;
}

/** One imaging request, with the form of each step this person may take. */
export function ImagingPanel({ requestId }: { requestId: string }) {
  const t = useImagingT();
  const lang = useLang();
  const [patient, setPatient] = useState('');
  const perms = usePermissions();
  const can = (p: string) => perms.includes(p);
  const [d, setD] = useState<ImagingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setD(await requestDetail(requestId)); setError(null); } catch (e) { setError(imagingError(t, e)); }
  }, [requestId, t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const patientId = d?.patientId;
  useEffect(() => {
    if (!patientId) return;
    let on = true;
    void patientNames([patientId], lang).then((name) => { if (on) setPatient(name(patientId)); });
    return () => { on = false; };
  }, [patientId, lang]);

  if (!d) {
    return (
      <View style={{ padding: space(4), gap: space(2) }}>
        {error ? <><AppText accessibilityRole="alert" weight="semibold">{error}</AppText><Button label={t.retry} variant="secondary" onPress={load} /></> : <AppText>…</AppText>}
      </View>
    );
  }
  const live = !d.cancelledAt;
  const screeningOk = d.screeningState === 'CLEARED' || d.screeningState === 'REVIEW_APPROVED';
  const life = d.lifecycleState ?? '';
  const openDraft = d.reports.find((r) => r.status === 'DRAFT' || r.status === 'RETURNED');
  const submitted = d.reports.filter((r) => r.status === 'SUBMITTED');
  const latestVerified = [...d.reports].reverse().find((r) => r.status === 'VERIFIED');

  return (
    <View style={{ padding: space(4), gap: space(3) }}>
      {error ? <AppText accessibilityRole="alert" weight="semibold">{error}</AppText> : null}
      <Card style={{ gap: space(1) }}>
        <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap', alignItems: 'center' }}>
          <AppText variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>{d.procedureDisplay ?? '—'}</AppText>
          {d.cancelledAt ? <Badge tone="neutral" label={t.cancelled} /> : <Badge tone="primary" label={t.life[life] ?? life} />}
          {d.priority && d.priority !== 'ROUTINE' ? <Badge tone="danger" label={t.priorities[d.priority] ?? words(d.priority)} /> : null}
          {d.contrastRequired ? <Badge tone="warning" label={t.contrast} /> : null}
        </View>
        {patient ? <AppText weight="semibold">{patient}</AppText> : null}
        <AppText variant="caption">{t.accession}: {d.accessionNumber ?? '—'} · {d.modalityCode ? modalityName(d.modalityCode, lang) : '—'} · {t.screen[d.screeningState ?? ''] ?? d.screeningState}</AppText>
        {d.indication ? <AppText>{t.indication}: {d.indication}</AppText> : null}
      </Card>

      {answersOf(d, lang).map((g) => (
        <Card key={g.id} style={{ gap: space(1) }}>
          <AppText variant="headline" accessibilityRole="header">{t.answers}</AppText>
          <AppText variant="caption">{g.title}{g.at ? ` · ${showDateTime(g.at, lang)}` : ''}</AppText>
          {g.lines.map(([k, v]) => <AppText key={k}>{k}: <AppText weight="semibold">{v}</AppText></AppText>)}
        </Card>
      ))}

      {live && d.screeningState === 'PENDING_REVIEW' && can(P.imagingScreeningReview) ? <ReviewForm t={t} d={d} onDone={load} /> : null}
      {live && screeningOk && (life === 'REQUESTED' || life === 'SCHEDULED') && can(P.imagingSchedule) ? <BookForm t={t} d={d} onDone={load} /> : null}
      {live && screeningOk && (life === 'REQUESTED' || life === 'SCHEDULED') && can(P.imagingAcquire) ? <AcquireForm t={t} d={d} onDone={load} /> : null}
      {d.acquisition ? (
        <Card style={{ gap: space(1) }}>
          <AppText variant="headline" accessibilityRole="header">{t.acquire}</AppText>
          <AppText>{t.outcomes[d.acquisition.outcome] ?? words(d.acquisition.outcome)} · {d.acquisition.numberOfSeries} / {d.acquisition.numberOfInstances} · {showDateTime(d.acquisition.performedAt, lang)}</AppText>
        </Card>
      ) : null}
      {d.acquisition && can(P.imagingPacsLaunch) ? <ViewerButton t={t} requestId={d.requestId} /> : null}

      {d.reports.length ? <AppText variant="headline" accessibilityRole="header">{t.reports}</AppText> : null}
      {d.reports.map((r) => <ReportCard key={r.versionId} t={t} r={r} />)}
      {live && can(P.imagingReport) && openDraft ? <ReportForm t={t} d={d} draft={openDraft} onDone={load} /> : null}
      {live && can(P.imagingReport) && !openDraft && submitted.length === 0 && !latestVerified && (life === 'ACQUIRED' || life === 'REPORTED') ? <ReportForm t={t} d={d} onDone={load} /> : null}
      {live && can(P.imagingReport) && !openDraft && submitted.length === 0 && latestVerified ? <ReportForm t={t} d={d} amends={latestVerified} onDone={load} /> : null}
      {can(P.imagingVerify) ? submitted.map((r) => <VerifyForm key={r.versionId} t={t} r={r} onDone={load} />) : null}

      {d.events.length ? (
        <Card style={{ gap: space(1) }}>
          <AppText variant="headline" accessibilityRole="header">{t.history}</AppText>
          {d.events.map((e) => <AppText key={e.seq} variant="caption">{showDateTime(e.occurredAt, lang)} · {eventName(e.eventType, lang)}</AppText>)}
        </Card>
      ) : null}
    </View>
  );
}

function ReportCard({ t, r }: { t: ImagingStrings; r: ReportVersion }) {
  return (
    <Card style={{ gap: space(1) }}>
      <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap', alignItems: 'center' }}>
        <AppText weight="bold">{t.version} {r.versionNo}{r.kind === 'AMENDMENT' ? ` · ${t.amendment}` : ''}</AppText>
        <Badge tone={r.status === 'VERIFIED' ? 'success' : r.status === 'RETURNED' ? 'warning' : 'primary'} label={t.reportStatus[r.status] ?? r.status} />
        {r.criticalFinding ? <Badge tone="danger" label={t.critical} /> : null}
      </View>
      {r.findings ? <AppText>{t.findings}: {r.findings}</AppText> : null}
      {r.impression ? <AppText>{t.impression}: {r.impression}</AppText> : null}
      {r.comparison ? <AppText variant="caption">{t.comparison}: {r.comparison}</AppText> : null}
      {r.returnReasonCode ? <AppText variant="caption">{t.returnReason}: {t.reasons[r.returnReasonCode] ?? words(r.returnReasonCode)}</AppText> : null}
    </Card>
  );
}

/** Decide on the safety questions before the examination. */
function ReviewForm({ t, d, onDone }: { t: ImagingStrings; d: ImagingDetail; onDone: () => void }) {
  const cmd = useCommand(t, onDone);
  const [decision, setDecision] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const send = () => {
    if (!decision || !reason) return cmd.fail(t.needChoice);
    void cmd.run((k) => screeningReview(d.requestId, decision, reason, k), t.reviewed);
  };
  return (
    <Card style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.reviewTitle}</AppText>
      <Choices<string> label={t.decision} value={decision ? [decision] : []} onChange={(v) => setDecision(v[0] ?? null)} options={REVIEW_DECISIONS.map((x) => ({ value: x, label: t.decisions[x] }))} />
      <Choices<string> label={t.reason} value={reason ? [reason] : []} onChange={(v) => setReason(v[0] ?? null)} options={REVIEW_REASONS.map((x) => ({ value: x, label: t.reasons[x] }))} />
      <Message msg={cmd.msg} />
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.review} onPress={send} loading={cmd.busy} disabled={cmd.busy} />
    </Card>
  );
}

/** Give the examination a time and a machine. */
function BookForm({ t, d, onDone }: { t: ImagingStrings; d: ImagingDetail; onDone: () => void }) {
  const cmd = useCommand(t, onDone);
  const lang = useLang();
  const [ref, setRef] = useState('');
  // The patient's own imaging appointments of the week: nobody types the number of an appointment.
  const [slots, setSlots] = useState<{ value: string; label: string }[] | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    Promise.all([0, 1, 2, 3, 4, 5, 6].map((k) => appointmentsDay(k))).then((days) => {
      if (on) setSlots(days.flatMap((x) => x.items).filter((a) => a.patientRef?.toLowerCase() === d.patientId.toLowerCase() && a.resourceType === 'IMAGING' && ['CONFIRMED', 'ARRIVED'].includes(a.status))
        .map((a) => ({ value: a.appointmentId, label: showDateTime(a.startsAt, lang) })));
    }, (e) => { if (on) setSlotError(imagingError(t, e)); });
    return () => { on = false; };
  }, [d.patientId, lang, t]);
  const active = d.bookings.find((b) => b.status === 'ACTIVE');
  const send = () => {
    if (!ref) return cmd.fail(t.needAppointment);
    void cmd.run((k) => book(d.requestId, ref, d.version, k), t.booked);
  };
  return (
    <Card style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.bookings}</AppText>
      {active ? <AppText variant="caption">{showDateTime(active.startsAt, lang)}</AppText> : null}
      {slotError ? <AppText accessibilityRole="alert">{slotError}</AppText> : null}
      {slots && !slots.length ? <AppText variant="caption">{t.noAppointment}</AppText> : null}
      {slots?.length ? <Choices<string> label={t.appointmentRef} value={ref ? [ref] : []} onChange={(v) => setRef(v[0] ?? '')} options={slots} /> : null}
      <Message msg={cmd.msg} />
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.book} onPress={send} loading={cmd.busy} disabled={cmd.busy || !slots?.length} />
    </Card>
  );
}

/** Record that the pictures were taken. */
function AcquireForm({ t, d, onDone }: { t: ImagingStrings; d: ImagingDetail; onDone: () => void }) {
  const cmd = useCommand(t, onDone);
  const [outcome, setOutcome] = useState<(typeof ACQUISITION_OUTCOMES)[number] | null>(null);
  const [series, setSeries] = useState('');
  const [images, setImages] = useState('');
  const [uid, setUid] = useState('');
  const [identity, setIdentity] = useState(false);
  const [contrast, setContrast] = useState<'yes' | 'no' | null>(null);
  const [agent, setAgent] = useState('');
  const [volume, setVolume] = useState('');
  const send = () => {
    if (!outcome) return cmd.fail(t.needCounts);
    if (!/^\d{1,6}$/.test(series.trim()) || !/^\d{1,7}$/.test(images.trim())) return cmd.fail(t.needCounts);
    if (!identity) return cmd.fail(t.needIdentity);
    void cmd.run((k, at) => acquire(d.requestId, {
      outcome, numberOfSeries: Number(series.trim()), numberOfInstances: Number(images.trim()), performedAt: at, identityConfirmed: true,
      studyInstanceUid: uid, contrastGiven: contrast == null ? undefined : contrast === 'yes', contrastAgent: agent, contrastVolumeMl: digits(volume),
    }, d.version, k), t.acquired);
  };
  return (
    <Card style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.acquire}</AppText>
      <Choices<string> label={t.outcome} value={outcome ? [outcome] : []} onChange={(v) => setOutcome((v[0] as typeof outcome) ?? null)}
        options={ACQUISITION_OUTCOMES.map((x) => ({ value: x, label: t.outcomes[x] }))} />
      <Field label={t.series} value={series} onChange={setSeries} numeric />
      <Field label={t.instances} value={images} onChange={setImages} numeric />
      <Field label={t.studyUid} value={uid} onChange={setUid} />
      <Choices<string> label={t.identity} value={identity ? ['yes'] : []} onChange={(v) => setIdentity(v.includes('yes'))} multi options={[{ value: 'yes', label: t.identity }]} />
      <Choices<string> label={t.contrastGiven} value={contrast ? [contrast] : []} onChange={(v) => setContrast((v[0] as 'yes' | 'no') ?? null)}
        options={[{ value: 'yes', label: t.yes }, { value: 'no', label: t.no }]} />
      {contrast === 'yes' ? <><Field label={t.contrastAgent} value={agent} onChange={setAgent} /><Field label={t.contrastVolume} value={volume} onChange={setVolume} numeric /></> : null}
      <Message msg={cmd.msg} />
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.acquire} onPress={send} loading={cmd.busy} disabled={cmd.busy} />
    </Card>
  );
}

/** Opens the pictures in the hospital's viewer. */
function ViewerButton({ t, requestId }: { t: ImagingStrings; requestId: string }) {
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const launch = async () => {
    setBusy(true);
    try {
      // A launch is single-use on the server, so every tap is a new command.
      const r = await viewerLaunch(requestId, idempotencyKey());
      if (!r.pacs?.available) { setMsg({ ok: false, text: [t.viewerRefused, t.codes[r.pacs?.reason ?? '']].filter(Boolean).join(': ') }); return; }
      const url = safeViewerUrl(r.pacs.launchReference);
      if (!url) { setMsg({ ok: false, text: t.viewerBadUrl }); return; }
      setMsg(null);
      await Linking.openURL(url);
    } catch (e) {
      setMsg({ ok: false, text: imagingError(t, e) });
    } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(1) }}>
      <Message msg={msg} />
      <Button label={t.viewer} variant="secondary" onPress={launch} loading={busy} disabled={busy} />
    </View>
  );
}

/** Write the report. */
function ReportForm({ t, d, draft, amends, onDone }: { t: ImagingStrings; d: ImagingDetail; draft?: ReportVersion; amends?: ReportVersion; onDone: () => void }) {
  const save = useCommand(t, onDone);
  const sub = useCommand(t, onDone);
  const [findings, setFindings] = useState(draft?.findings ?? amends?.findings ?? '');
  const [impression, setImpression] = useState(draft?.impression ?? amends?.impression ?? '');
  const [comparison, setComparison] = useState(draft?.comparison ?? amends?.comparison ?? '');
  const [critical, setCritical] = useState(!!draft?.criticalFinding);
  const [defId, setDefId] = useState<string | null>(draft?.criticalDefinitionId ?? null);
  const [amendReason, setAmendReason] = useState<string | null>(null);
  const [defs, setDefs] = useState<ConfigItem[] | null>(null);
  const [defsError, setDefsError] = useState<string | null>(null);
  const [open, setOpen] = useState(!amends);
  useEffect(() => {
    let live = true;
    criticalDefinitions().then((x) => { if (live) setDefs(x); }).catch((e) => { if (live) setDefsError(imagingError(t, e)); });
    return () => { live = false; };
  }, [t]);
  if (!open) return <Button label={t.amend} variant="secondary" onPress={() => setOpen(true)} />;
  const text = { findings, impression, comparison, criticalFinding: critical, criticalDefinitionId: critical ? defId : null };
  const doSave = () => {
    if (amends && !amendReason) return save.fail(t.needChoice);
    void save.run((k) => draft ? editReport(draft.versionId, text, draft.rowVersion, k) : draftReport(d.requestId, text, amends ? { versionId: amends.versionId, reasonCode: amendReason! } : undefined, k), t.saved);
  };
  const label = (c: ConfigItem) => { const x = c.content ?? {}; const s = (k: string) => (typeof x[k] === 'string' ? (x[k] as string) : null); return s('label') ?? s('display') ?? s('name') ?? c.configKey; };
  return (
    <Card style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{draft ? `${t.report} · ${t.reportStatus[draft.status] ?? draft.status}` : amends ? t.amend : t.newDraft}</AppText>
      {amends ? <Choices<string> label={t.amendReason} value={amendReason ? [amendReason] : []} onChange={(v) => setAmendReason(v[0] ?? null)} options={AMEND_REASONS.map((x) => ({ value: x, label: t.reasons[x] }))} /> : null}
      <Field label={t.findings} value={findings} onChange={setFindings} multiline />
      <Field label={t.impression} value={impression} onChange={setImpression} multiline />
      <Field label={t.comparison} value={comparison} onChange={setComparison} multiline />
      <Choices<string> label={t.criticalFlag} value={critical ? ['yes'] : []} onChange={(v) => { setCritical(v.includes('yes')); if (!v.includes('yes')) setDefId(null); }} multi options={[{ value: 'yes', label: t.criticalFlag }]} />
      {critical && defsError ? <AppText accessibilityRole="alert">{defsError}</AppText> : null}
      {critical && defs && defs.length === 0 ? <AppText variant="caption">{t.noCriticalDefs}</AppText> : null}
      {critical && defs && defs.length ? <Choices<string> label={t.criticalDef} value={defId ? [defId] : []} onChange={(v) => setDefId(v[0] ?? null)} options={defs.map((c) => ({ value: c.configId, label: label(c) }))} /> : null}
      <Message msg={save.msg} />
      <Button note={save.pending ? t.resume : null} label={save.pending ? t.sendAgain : t.saveDraft} onPress={doSave} loading={save.busy} disabled={save.busy || sub.busy} />
      {draft && draft.status === 'DRAFT' ? (
        <>
          <Message msg={sub.msg} />
          <Button note={sub.pending ? t.resume : null} label={sub.pending ? t.sendAgain : t.submit} variant="secondary" onPress={() => void sub.run((k) => submitReport(draft.versionId, draft.rowVersion, k), t.submittedOk)} loading={sub.busy} disabled={save.busy || sub.busy} />
        </>
      ) : null}
    </Card>
  );
}

/** Confirm the report or send it back. */
function VerifyForm({ t, r, onDone }: { t: ImagingStrings; r: ReportVersion; onDone: () => void }) {
  const { id } = useSession();
  const ver = useCommand(t, onDone);
  const ret = useCommand(t, onDone);
  const [reason, setReason] = useState<string | null>(null);
  const mine = id != null && String(id).toLowerCase() === (r.authorId ?? '').toLowerCase();
  return (
    <Card style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.verify} · {t.version} {r.versionNo}</AppText>
      {mine ? <AppText variant="caption">{t.selfVerifyNote}</AppText> : null}
      <Message msg={ver.msg} />
      {/* Not hidden for the author: the service decides, and its separation-of-duties refusal is shown. */}
      <Button note={ver.pending ? t.resume : null} label={ver.pending ? t.sendAgain : t.verify} onPress={() => void ver.run((k) => verifyReport(r.versionId, r.rowVersion, k), t.verifiedOk)} loading={ver.busy} disabled={ver.busy || ret.busy} />
      <Choices<string> label={t.returnReason} value={reason ? [reason] : []} onChange={(v) => setReason(v[0] ?? null)} options={RETURN_REASONS.map((x) => ({ value: x, label: t.reasons[x] }))} />
      <Message msg={ret.msg} />
      <Button note={ret.pending ? t.resume : null} label={ret.pending ? t.sendAgain : t.returnIt} variant="secondary" disabled={ver.busy || ret.busy} loading={ret.busy}
        onPress={() => (reason ? void ret.run((k) => returnReport(r.versionId, reason, r.rowVersion, k), t.returnedOk) : ret.fail(t.needChoice))} />
    </Card>
  );
}
