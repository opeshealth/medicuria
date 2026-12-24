/**
 * M05 clinical notes on the phone, mirroring web M05-S04/S05 (apps/web/lib/longitudinal-note-commands.mjs, NoteWorkbench).
 * All writes are clinical-core NoteActions operations sent as encounter commands:
 *   POST clinical/patients/{p}/encounters/{e}/commands {commandId, expectedRevision, operation, inputs}
 * Reads: note-index (list) and notes/{id} (one note). The encounter revision is read from summary before each command; a stale
 * revision is refused (409/422) by the service and shown to the user. The service decides every state, author and reviewer rule:
 *   draft -> request_review(reviewerId, not the author) -> ready_to_sign (by the reviewer) -> sign (by the author, note.sign)
 *   signed -> start_amendment(parentId) -> update_amendment(body) -> sign_amendment (note.sign); entered_in_error(reason, note.error.flag)
 * NoteActions has no amendment-reason field, so the reason is written as the first line of the amendment body.
 */
import { idempotencyKey } from '../medicuria/gateway';
import { encounterCommand, noteIndex, readNote, summary, type NoteIndexRow, type NoteRead } from '../g8/consultEncounter';

export type { NoteIndexRow, NoteRead };
export const notesOf = noteIndex;
export const noteOf = readNote;

const newId = () => idempotencyKey().toLowerCase();

/** Entries whose steps are not all answered yet: the note they write and the steps already done, so pressing again finishes the same note. */
const unfinished = new Map<string, { noteId: string; done: Set<string> }>();

/** `entry` names one thing the person is writing; it stays the same while they press again after a failure. */
async function run(p: string, e: string, steps: (noteId: string) => [string, Record<string, string>][], entry: string = newId()): Promise<string> {
  const at = unfinished.get(entry) ?? { noteId: newId(), done: new Set<string>() };
  unfinished.set(entry, at);
  if (unfinished.size > 50) unfinished.delete(unfinished.keys().next().value!);
  for (const [op, inputs] of steps(at.noteId)) {
    const step = `${op}|${JSON.stringify(inputs)}`;
    if (at.done.has(step)) continue;
    const rev = (await summary(p, e)).revision;
    await encounterCommand(p, e, rev, op, inputs);
    at.done.add(step);
  }
  unfinished.delete(entry);
  return at.noteId;
}

/** Creates a draft with a title and body. Returns the new note id. */
export const createNote = (p: string, e: string, title: string, body: string, entry?: string): Promise<string> =>
  run(p, e, (noteId) => [['note.create_draft', { noteId }], ['note.title_draft', { noteId, title }], ['note.write_draft', { noteId, body }]], entry);
export const rewriteDraft = (p: string, e: string, noteId: string, body: string) => run(p, e, () => [['note.write_draft', { noteId, body }]]);
export const requestReview = (p: string, e: string, noteId: string, reviewerId: string) => run(p, e, () => [['note.request_review', { noteId, reviewerId }]]);
export const readyToSign = (p: string, e: string, noteId: string) => run(p, e, () => [['note.ready_to_sign', { noteId }]]);
export const requestRevision = (p: string, e: string, noteId: string, comment: string, entry?: string) =>
  run(p, e, () => [['note.reviewer_comment', { noteId, comment }], ['note.request_revision', { noteId }]], entry);
export const signNote = (p: string, e: string, noteId: string) => run(p, e, () => [['note.sign', { noteId }]]);
export const signAmendment = (p: string, e: string, noteId: string) => run(p, e, () => [['note.sign_amendment', { noteId }]]);
export const enteredInError = (p: string, e: string, noteId: string, reason: string) => run(p, e, () => [['note.entered_in_error', { noteId, reason }]]);

/** Starts, writes and signs an amendment of a signed note. The reason heads the body. */
export async function amendNote(p: string, e: string, parentId: string, reasonLine: string, text: string, entry?: string): Promise<void> {
  await run(p, e, (noteId) => [
    ['note.start_amendment', { noteId, parentId }],
    ['note.update_amendment', { noteId, body: `${reasonLine}\n\n${text}` }],
    ['note.sign_amendment', { noteId }],
  ], entry);
}
