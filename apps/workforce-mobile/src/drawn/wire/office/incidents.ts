/** The last step of an IT incident (reliability-core IncidentService.resolve, m40:incident_verify): never by the person who declared or repaired it. */
import type { Bi } from '../../spec';
import type { FormWire, WireRow } from '../types';
import { field, path, post, raw, sent, short, t } from './base';

export const fiveLetters = (v: Record<string, string>): Bi[] => ((v[0] ?? '').trim().length >= 5 ? short(v[0]) : ['Write at least five letters.|Écrivez au moins cinq lettres.']);
export const confirmRepair: FormWire & { when: (row: WireRow) => boolean } = {
  title: 'Confirm repair|Confirmer réparation', submitLabel: 'Confirm|Confirmer', when: (row) => t(raw(row).status) === 'MITIGATED', check: fiveLetters, fields: [field('How it was checked|Comment cela a été vérifié', 'textarea')],
  note: 'Say how you checked that it works again. The person who declared or handled the incident cannot confirm it.|Dites comment vous avez vérifié que tout fonctionne. La personne qui a déclaré ou traité l’incident ne peut pas le confirmer.',
  async submit({ values: v, row, key, ctx }) { await post(ctx, 'reliability', path('reliability/incidents', raw(row).id, 'resolution'), { expectedVersion: raw(row).version, verificationEvidence: v[0] }, key); return sent(); },
};
