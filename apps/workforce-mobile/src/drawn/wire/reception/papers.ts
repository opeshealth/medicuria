/** Papers of the reception and records desks: the check-in poster and door card, the numbered copy of a signed document, the correction notice and the merge register. */
import * as Print from 'expo-print';
import { getHospitalIdentity, refreshHospitalIdentity } from '../../../hospital/identity';
import { MEDICURIA } from '../../../medicuria/config';
import { mx, seg } from '../../../medicuria/gateway';
import type { Letterhead } from '../../printHtml';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, WireRow } from '../types';
import { join, serviceCode, showDate, showDateTime, showSex } from '../util';
import { once, optional, patientPath, people, noOf, personLine, pick, recordNo, refuse, RIGHT, words, type Person } from './common';
import { qrSvg } from './qr';

/** The phone's own print page. Kept in one place so that the tests can stand in for it. */
export const printer = { print: (html: string): Promise<void> => Print.printAsync({ html }) };
const x = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* ---- check-in poster and door card ---- */
export type Sheet = { nameEn: string; nameFr: string; department: string | null; door: string | null; block: string | null; floor: string | null; staff?: { displayName: string; role: string }[] };
/** The address in the code: the hospital's web address and the point's own token. It names a point, never a patient. Null when either part cannot be used. */
export const checkInUrl = (origin: unknown, token: unknown): string | null =>
  (typeof origin === 'string' && typeof token === 'string' && /^https:\/\/[^/?#@\s]+$/.test(origin) && /^[A-Za-z0-9_-]{43}$/.test(token) ? `${origin}/check-in?point=${token}` : null);

/** The same sheet as the web's (PointPosters.tsx): both languages, only what is known. */
export function sheetHtml(kind: 'poster' | 'card', p: Sheet, url: string, h: Letterhead, lang: 'en' | 'fr'): string {
  const big = kind === 'poster', two = (en: string, fr: string) => (lang === 'fr' ? [fr, en] : [en, fr]).filter((v, i, a) => v && a.indexOf(v) === i).map(x);
  const [name, other] = two(p.nameEn, p.nameFr), [scan, scan2] = big ? two('Scan to get your queue number', 'Scannez pour obtenir votre numéro') : two('Scan for your number', 'Scannez pour votre numéro');
  const place = ([['Block', 'Bloc', p.block], ['Floor', 'Étage', p.floor], ['Door', 'Porte', p.door]] as const).filter(([, , v]) => v?.trim());
  const team = ([['DOCTOR', 'Doctor', 'Médecin'], ['NURSE', 'Nurse', 'Infirmier(e)']] as const).map(([role, en, fr]) => [two(en, fr).join(' · '), (p.staff ?? []).filter((s) => s.role === role && s.displayName?.trim()).map((s) => x(s.displayName.trim())).join(', ')]).filter(([, v]) => v);
  const contact = [h.address, h.city, h.phone].filter((v): v is string => !!v).map(x).join(' · ');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${name}</title><style>
@page{size:${big ? 'A4' : 'A5'};margin:${big ? '12mm' : '10mm'}}*{box-sizing:border-box}
body{margin:0;background:#fff;color:#051F33;font-family:Inter,Helvetica,Arial,sans-serif;text-align:center}p{margin:0}
header{border-bottom:1px solid #D9E0E7;padding-bottom:4mm;margin-bottom:${big ? 8 : 4}mm}header img{height:${big ? 22 : 12}mm}header b{display:block;font-size:${big ? 20 : 12}pt}
h1{margin:0;font-size:${big ? 40 : 20}pt;line-height:1.15}.other{font-size:${big ? 24 : 13}pt}.soft{color:#526174;font-size:${big ? 14 : 10}pt}
.place{display:flex;border:1px solid #D9E0E7;margin:${big ? 8 : 4}mm 0}.place div{flex:1;padding:${big ? 4 : 2}mm}.place div+div{border-left:1px solid #D9E0E7}.place b{display:block;font-size:${big ? 44 : 24}pt;line-height:1.1}
svg{display:block;margin:0 auto;width:${big ? 105 : 45}mm;height:${big ? 105 : 45}mm}.scan{font-weight:700;font-size:${big ? 22 : 12}pt;margin-top:3mm}
</style></head><body><header>${h.sealUri ? `<img src="${x(h.sealUri)}" alt="">` : ''}${h.name ? `<b>${x(h.name)}</b>` : ''}${p.department ? `<p class="soft">${x(p.department)}</p>` : ''}</header>
<h1>${name}</h1>${other ? `<p class="other">${other}</p>` : ''}
${place.length ? `<div class="place">${place.map(([en, fr, v]) => `<div><span class="soft">${two(en, fr).join(' · ')}</span><b>${x(v!.trim())}</b></div>`).join('')}</div>` : ''}
${qrSvg(url)}<p class="scan">${scan}</p><p class="other">${scan2}</p>
${big ? `<p class="soft">${two('No account needed', 'Sans compte').join(' · ')}</p><p class="scan">${two('No phone? Go to reception.', 'Pas de téléphone ? Allez à l’accueil.').join('<br>')}</p>` : team.map(([k, v]) => `<p><span class="soft">${k}:</span> <b>${v}</b></p>`).join('')}
${big && contact ? `<p class="soft">${contact}</p>` : ''}</body></html>`;
}
/** The web address patients reach, as the hospital has set it: public, no sign-in, read like the hospital's name. Never guessed. */
async function webOrigin(): Promise<string | null> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15_000);
  try {
    const r = await fetch(`${MEDICURIA.server}/api/consultation/web-origin`, { headers: { Accept: 'application/json' }, signal: stop.signal });
    return r.ok ? ((JSON.parse(await r.text()) as { origin?: string }).origin ?? null) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
type QrPoint = { pointId: string; nameEn: string; nameFr: string; department: string | null; active: boolean; qrToken?: string | null; staff?: { displayName: string; role: string }[] };
type Place = { pointId: string; door: string | null; block: string | null; floor: string | null };
const POINTS = 'triage/consultation-points';
const readPoints = async () => (await mx.get<{ points: QrPoint[] }>('clinical', POINTS)).points.filter((p) => p.active);
export const printSheet = (kind: 'poster' | 'card'): FormWire => ({
  needs: RIGHT.points,
  submitLabel: 'Print|Imprimer',
  fields: [{ l: 'Check-in point|Point d’enregistrement', ty: 'select', req: true, options: async (ctx) => (await readPoints()).map((p) => ({ value: p.pointId, label: join(pick(ctx, p.nameEn, p.nameFr), p.department) })) }],
  note: 'Patients scan the code to get their number. A closed point prints nothing.|Les patients scannent le code pour obtenir leur numéro. Un point fermé ne s’imprime pas.',
  async submit({ values: v, ctx }) {
    const [points, places, origin] = await Promise.all([readPoints(), optional(mx.get<{ points: Place[] }>('clinical', 'triage/queue-calls/points'), { points: [] }), webOrigin(), refreshHospitalIdentity()]);
    const p = points.find((q) => q.pointId === v[0]), at = places.points.find((q) => q.pointId === v[0]);
    if (!p) throw refuse(ctx, 'This point is closed. Open it again before you print.', 'Ce point est fermé. Rouvrez-le avant d’imprimer.');
    const url = checkInUrl(origin, p.qrToken);
    if (!url) throw refuse(ctx, 'The code of this point could not be read. Try again, or print from the hospital computer.', 'Le code de ce point n’a pas pu être lu. Réessayez, ou imprimez depuis l’ordinateur de l’hôpital.');
    try { await printer.print(sheetHtml(kind, { ...p, door: at?.door ?? null, block: at?.block ?? null, floor: at?.floor ?? null }, url, getHospitalIdentity(), ctx.lang)); } catch { throw refuse(ctx, 'It was not printed. Check the printer, then try again.', 'L’impression n’a pas abouti. Vérifiez l’imprimante, puis réessayez.'); }
    return { kind: 'sent', message: 'The print page was opened. Scan the paper once with a phone before you put it up.|La page d’impression a été ouverte. Scannez le papier une fois avec un téléphone avant de l’afficher.' };
  },
});

/* ---- a numbered copy of a signed document ---- */
type Detail = { itemVersion: number; documentVersion: number | null; prints?: { documentVersion: number; printKind: string | null }[] };
const NO_PRINT: Record<string, [string, string]> = {
  document_not_signed: ['This document is not signed yet.', 'Ce document n’est pas encore signé.'],
  document_version_superseded: ['This document was replaced or is being changed. Refresh the list.', 'Ce document a été remplacé ou est en cours de modification. Actualisez la liste.'],
  document_not_printable: ['This document has no page to print. Ask its author.', 'Ce document n’a pas de page à imprimer. Demandez à son auteur.'],
  document_signature_unverified: ['The signature of this document is not verified yet.', 'La signature de ce document n’est pas encore vérifiée.'],
  document_signature_revoked: ['The signature of this document was withdrawn.', 'La signature de ce document a été retirée.'],
  document_countersignature_missing: ['A second signature is still missing.', 'Il manque encore une seconde signature.'],
  document_rendition_not_stored: ['The hospital keeps no page of this document to print. Use the signed paper.', 'L’hôpital ne garde pas de page à imprimer pour ce document. Utilisez le papier signé.'],
  document_print_kind_invalid: ['Someone printed this document at the same moment. Send again.', 'Quelqu’un a imprimé ce document au même moment. Envoyez de nouveau.'],
  stale_version: ['This document was changed or printed at the same moment. Send again.', 'Ce document a été modifié ou imprimé au même moment. Envoyez de nouveau.'],
};
/** The hospital records and numbers each copy first (operations DocumentPrintApi), then gives the page to print. The phone never makes the page or the number. */
export const printCopy: FormWire & { when: (r: WireRow) => boolean } = {
  needs: ['m31:read+m31:print'], submitLabel: 'Print|Imprimer', when: (r) => (r.raw as { status?: string }).status === 'DOCUMENT_SIGNED',
  fields: [
    { l: 'Reason for this copy|Motif de cette copie', ty: 'text', req: true },
    { l: 'This copy|Cette copie', ty: 'select', req: true, o: ['One more copy|Une copie de plus', 'The last print failed|L’impression précédente a échoué'], hint: 'The very first print is recorded as the first one.|La toute première impression est notée comme la première.' },
  ],
  initial: () => ({ 1: 'One more copy' }),
  note: 'Each copy is numbered and kept in the document’s history, with your name and the reason.|Chaque copie est numérotée et gardée dans l’historique du document, avec votre nom et le motif.',
  check: (v) => ((v[0] ?? '').length > 500 ? ['The reason has 500 characters at most.|Le motif a 500 caractères au plus.'] : []),
  async submit({ values: v, row, key, ctx }) {
    const at = `operations/M31/documents/${seg(row!.id)}`;
    // Read once for this entry: after a lost answer the same request goes again, and the service gives the same copy number back.
    const body = await once(`${key}:print`, async () => {
      const d = await mx.get<Detail>('operations', at), again = (d.prints ?? []).some((p) => p.printKind && p.documentVersion === d.documentVersion);
      return { documentVersion: d.documentVersion, expectedVersion: d.itemVersion, printPurpose: v[0].replace(/\s+/g, ' ').trim(), printKind: !again ? 'ORIGINAL' : v[1] === 'The last print failed' ? 'REPRINT' : 'COPY', commandId: key };
    });
    if (!body.documentVersion) throw refuse(ctx, ...NO_PRINT.document_not_signed);
    const r = await mx.command<{ html: string; copyNumber: number }>('operations', 'POST', `${at}/print-releases`, body, key).catch((e: unknown) => { const own = NO_PRINT[serviceCode(e)]; throw own ? refuse(ctx, ...own) : e; });
    // The copy is recorded. A printer that fails now is told, never thrown: sending again under a new key would record one more.
    try { await printer.print(r.html); } catch {
      return { kind: 'sent', message: `Copy ${r.copyNumber} is recorded, but it was not printed. Check the printer, print again and choose “The last print failed”.|La copie ${r.copyNumber} est enregistrée, mais pas imprimée. Vérifiez l’imprimante, imprimez de nouveau et choisissez « L’impression précédente a échoué ».` };
    }
    return { kind: 'sent', message: `Copy ${r.copyNumber} is recorded and the print page was opened.|La copie ${r.copyNumber} est enregistrée et la page d’impression a été ouverte.` };
  },
};

/* ---- what was corrected on a record ---- */
type State = { legalName: string | null; dateOfBirth: string | null; estimatedAgeYears: number | null; administrativeSex: string | null };
type Change = State & { kind: string; at: string; reasonCode?: string | null };
const WHY: Record<string, Bi> = { NAME_CORRECTION: 'Name corrected|Nom corrigé', DOB_CORRECTION: 'Date of birth corrected|Date de naissance corrigée', SEX_CORRECTION: 'Sex corrected|Sexe corrigé' };
/** The history holds each value that was replaced; the new one is in the next change, or in the record as it is now. */
export const correctionNotice: DocWire = {
  needs: ['patient:read'], kind: 'doc',
  async load(ctx, row) {
    const id = (row!.raw as { patientId: string }).patientId;
    const [now, { items }] = await Promise.all([mx.get<Person>('clinical', patientPath(id)), mx.get<{ items: Change[] }>('clinical', patientPath(id, '/change-history'))]);
    const changes = items.filter((i) => i.kind === 'DETAILS_CHANGED');
    const born = (s: State) => (s.dateOfBirth ? showDate(s.dateOfBirth, ctx.lang) : s.estimatedAgeYears != null ? pick(ctx, `about ${s.estimatedAgeYears} years`, `environ ${s.estimatedAgeYears} ans`) : pick(ctx, 'Not recorded', 'Non renseignée'));
    const lines = changes.flatMap((was, i) => {
      const next: State = changes[i + 1] ?? now, why = was.reasonCode ? WHY[was.reasonCode] ?? words(was.reasonCode) : '';
      return ([['Name|Nom', was.legalName ?? '', next.legalName ?? ''], ['Date of birth|Date de naissance', born(was), born(next)], ['Sex|Sexe', showSex(was.administrativeSex, ctx.lang), showSex(next.administrativeSex, ctx.lang)]] as const)
        .filter(([, a, b]) => a !== b).map(([l, a, b]) => [showDateTime(was.at, ctx.lang), l, a, b, why]);
    });
    if (!lines.length) throw refuse(ctx, 'No name, date of birth or sex was ever corrected on this record.', 'Aucun nom, aucune date de naissance ni aucun sexe n’a été corrigé dans ce dossier.');
    return {
      number: recordNo(id, now.patientNumber), head: ['Date|Date', 'What was changed|Champ modifié', 'Before|Avant', 'After|Après', 'Reason|Motif'], lines,
      facts: [['Name|Nom', now.legalName], ['Date of birth|Date de naissance', born(now)], ['Sex|Sexe', showSex(now.administrativeSex, ctx.lang)]],
      text: [pick(ctx, 'Changes of telephone or address are not listed here.', 'Les changements de téléphone ou d’adresse ne figurent pas ici.')],
    };
  },
};

/* ---- merge register ---- */
type Merged = Person & { patientId: string };
type Merge = { sourcePatientId: string; targetPatientId: string; status: string; decidedAt: string | null };
const MOST = 100;
/** Every record closed by a merge, with the record kept and the date, from each record's own history. */
export const mergeRegister: DocWire = {
  needs: ['patient:read'], kind: 'doc',
  async load(ctx: Ctx) {
    const { items: closed, nextCursor } = await mx.get<{ items: Merged[]; nextCursor?: string }>('clinical', 'clinical/patients', { order: 'recent', status: 'MERGED', limit: MOST });
    const found: { p: Merged; m?: Merge }[] = [];
    for (let i = 0; i < closed.length; i += 8) {
      found.push(...await Promise.all(closed.slice(i, i + 8).map(async (p) => ({ p, m: (await mx.get<{ merges: Merge[] }>('clinical', patientPath(p.patientId, '/lineage'))).merges.filter((m) => m.sourcePatientId === p.patientId && m.status === 'APPROVED').at(-1) }))));
    }
    const kept = await people(found.map((f) => f.m?.targetPatientId)), keep = (id: string) => { const p = kept.get(id); return p ? personLine(p, ctx.lang) : noOf(kept, id); };
    const lines = found.sort((a, b) => (b.m?.decidedAt ?? '').localeCompare(a.m?.decidedAt ?? '')).map(({ p, m }) => [showDateTime(m?.decidedAt, ctx.lang), personLine(p, ctx.lang), m ? keep(m.targetPatientId) : '']);
    return {
      number: showDate(new Date().toISOString(), ctx.lang), head: ['Decided on|Décidée le', 'Record closed|Dossier fermé', 'Record kept|Dossier conservé'], lines, totals: [['Total|Total', String(lines.length)]],
      text: [...(lines.length ? [] : [pick(ctx, 'No record was merged yet.', 'Aucun dossier n’a encore été fusionné.')]),
        ...(nextCursor ? [pick(ctx, `This list is not complete: it holds ${MOST} records, those registered last.`, `Cette liste n’est pas complète : elle contient ${MOST} dossiers, les derniers inscrits.`)] : []),
        pick(ctx, 'Merges that were refused or undone are not listed.', 'Les fusions refusées ou annulées ne figurent pas ici.')],
    };
  },
};
