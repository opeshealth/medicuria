/**
 * M08 order lifecycle on the phone (clinical-core org.medicuria.medication.MedicationHttpHandler / MedicationJdbc.transition).
 *   GET  medication/patients/{id}/orders            medication:read      {items:[{orderId,status,version,medication,priority,...}]}
 *   POST medication/orders/{id}/transition          medication:lifecycle {commandId,ifVersion,action,reasonCode,effectiveAt}
 * Actions: HOLD (AUTHORIZED only), CANCEL (DRAFT/AUTHORIZED/HELD), DISCONTINUE (AUTHORIZED/HELD). The service has no resume action:
 * a held order is replaced by a new prescription. A stale ifVersion is refused (stale_version) and the list is reloaded.
 */
import { withIntent } from '../api/intents';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export interface MedOrder { orderId: string; patientId: string; status: string; version: number; medication: string | null; priority: string | null; updatedAt: string; reviewRequired: boolean; openStop: boolean }
export type Action = 'HOLD' | 'CANCEL' | 'DISCONTINUE';
export const REASONS = ['CLINICAL_DECISION', 'ADVERSE_REACTION', 'PATIENT_REFUSED', 'PROCEDURE_PLANNED', 'PRESCRIBING_ERROR', 'DUPLICATE_ORDER'] as const;

export async function patientOrders(patientId: string): Promise<MedOrder[]> {
  const r = await mx.get<{ items?: MedOrder[] }>('clinical', `medication/patients/${seg(patientId)}/orders`);
  return (r.items ?? []).filter((o) => ['DRAFT', 'AUTHORIZED', 'HELD'].includes(o.status));
}
export const allowed = (o: MedOrder): Action[] =>
  o.status === 'AUTHORIZED' ? ['HOLD', 'DISCONTINUE', 'CANCEL'] : o.status === 'HELD' ? ['DISCONTINUE', 'CANCEL'] : o.status === 'DRAFT' ? ['CANCEL'] : [];

/** While a change has no answer, pressing again sends the same id, version and time: the service refuses the same id with anything else. */
export function transition(o: MedOrder, action: Action, reasonCode: string) {
  return withIntent(`medicine|${o.orderId}|${action}|${reasonCode}`, () => {
    const id = idempotencyKey();
    return { id, body: { commandId: id, ifVersion: o.version, action, reasonCode, effectiveAt: new Date().toISOString() } };
  }, (id, body) => mx.command<{ orderId: string; version: number; status: string }>('clinical', 'POST', `medication/orders/${seg(o.orderId)}/transition`, body, id));
}
