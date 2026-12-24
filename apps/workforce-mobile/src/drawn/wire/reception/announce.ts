/** Says a called ticket aloud in the waiting room: the number and the door, never a name. */
import * as Speech from 'expo-speech';
import { mx } from '../../../medicuria/gateway';
import type { FormWire, Lang } from '../types';
import { join, showTime } from '../util';
import { optional, pick, refuse, RIGHT } from './common';
import { live, loadArrivals, ticketNo } from './queue';

const TONGUE: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR' };
/** The phone's voice. Kept in one place so that the tests can stand in for it. */
export const voice = {
  /** False only when the phone lists its voices and none speaks this language. */
  async has(lang: Lang): Promise<boolean> {
    const all = await Speech.getAvailableVoicesAsync().catch(() => []);
    return !all.length || all.some((v) => v.language?.toLowerCase().startsWith(lang));
  },
  /** Done when the voice has started; a phone that says nothing within eight seconds counts as silent. */
  say: (text: string, lang: Lang) => new Promise<void>((done, failed) => {
    const late = setTimeout(() => failed(new Error('silent')), 8000), end = (f: () => void) => () => { clearTimeout(late); f(); };
    void Speech.stop();
    Speech.speak(text, { language: TONGUE[lang], rate: 0.85, onStart: end(done), onDone: end(done), onError: end(() => failed(new Error('silent'))) });
  }),
};
/** "G-012" is read "G 12": the zeros only make people wait. Said twice, as a person at the desk would. */
export function callWords(ticket: number, service: string, door: string | null | undefined, lang: Lang): string {
  const named = door?.trim() && (/^(door|porte|room|salle|bureau|office)\b/i.test(door.trim()) ? door.trim() : `${lang === 'fr' ? 'porte' : 'door'} ${door.trim()}`);
  const one = lang === 'fr' ? `Ticket G ${ticket}. ${service}${named ? `, ${named}` : ''}.` : `Ticket G ${ticket}. ${service}${named ? `, ${named}` : ''}.`;
  return `${one} ${one}`;
}
export const announce = (lang: Lang): FormWire => ({
  needs: RIGHT.arrivals,
  title: lang === 'fr' ? 'Play in French|Annoncer en français' : 'Play in English|Annoncer en anglais', submitLabel: 'Say it|Annoncer',
  note: 'The phone says the ticket number and the place, never a name. Turn the sound up first.|Le téléphone dit le numéro du ticket et le lieu, jamais un nom. Montez d’abord le son.',
  fields: [{ l: 'Ticket called|Ticket appelé', ty: 'select', req: true, hint: 'Only tickets already called are here, the last one first.|Seuls les tickets déjà appelés sont ici, le dernier en premier.', options: async (ctx) => (await called(ctx)).map((r) => { const { arrival: a, entry: e } = live(r); return { value: r.id, label: join(ticketNo(a.queueNumber), pick(ctx, a.pointNameEn, a.pointNameFr), showTime(e?.calledAt, ctx.lang)) }; }) }],
  async submit({ values: v, ctx }) {
    const [rows, { points }] = await Promise.all([called(ctx), optional(mx.get<{ points: { pointId: string; door: string | null }[] }>('clinical', 'triage/queue-calls/points'), { points: [] })]);
    const row = rows.find((r) => r.id === v[0]);
    if (!row) throw refuse(ctx, 'This ticket is no longer called. Look at the list again.', 'Ce ticket n’est plus appelé. Regardez de nouveau la liste.');
    if (!(await voice.has(lang))) throw refuse(ctx, `This phone has no ${lang === 'fr' ? 'French' : 'English'} voice. Add it in the phone’s settings, or call the ticket yourself.`, `Ce téléphone n’a pas de voix ${lang === 'fr' ? 'française' : 'anglaise'}. Ajoutez-la dans les réglages du téléphone, ou appelez le ticket vous-même.`);
    const a = live(row).arrival;
    try { await voice.say(callWords(a.queueNumber, lang === 'fr' ? a.pointNameFr : a.pointNameEn, points.find((p) => p.pointId === a.pointId)?.door, lang), lang); } catch { throw refuse(ctx, 'The phone said nothing. Call the ticket yourself.', 'Le téléphone n’a rien dit. Appelez le ticket vous-même.'); }
    return { kind: 'sent', message: `${ticketNo(a.queueNumber)} was said aloud.|${ticketNo(a.queueNumber)} a été annoncé.` };
  },
});
const called = async (ctx: Parameters<typeof loadArrivals>[0]) => (await loadArrivals(ctx)).filter((r) => live(r).step === 'Called').sort((p, q) => (live(q).entry?.calledAt ?? '').localeCompare(live(p).entry?.calledAt ?? ''));
