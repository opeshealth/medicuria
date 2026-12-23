/**
 * Operations-core work items, shared by the stores, maintenance and transport screens.
 * Matched to services/operations-core OperationsApi.java (/api/v1/operations/{module}/items...) and domain/ModuleCatalog.java.
 * Create: POST {module}/items {recordType, fields, commandId} (needs <module>:create). Step: POST {module}/items/{id}/transitions
 * {action, expectedVersion, fields, commandId}; the server checks the step's grant, two-person (maker-checker) rule and any trusted evidence.
 * The Idempotency-Key header and the body commandId are the same UUID, so a resend after a lost reply cannot duplicate the command.
 */
import { mx, seg } from '../medicuria/gateway';

export type OpsModule = 'M21' | 'M22' | 'M23' | 'M25';

/** OperationWorkflow.Item */
export type OpsItem = {
  id: string; cell: string; facility: string; module: string; recordType: string; status: string;
  version: number; createdBy: string; lastActor: string; fields: Record<string, unknown>;
};

const O = 'operations';
export const fieldText = (item: OpsItem, key: string): string => {
  const v = item.fields?.[key];
  return v === undefined || v === null ? '' : String(v);
};

export const listItems = (module: OpsModule, limit = 100) => mx.get<OpsItem[]>(O, `${O}/${module}/items`, { limit });

/** operations-core refuses line breaks in most of its texts, so what was typed on several lines travels on one. */
export const oneLine = (body: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\s*[\r\n\t]+\s*/g, ' ').trim() : v]));

export const createItem = (module: OpsModule, recordType: string, fields: Record<string, unknown>, key: string) =>
  mx.command<OpsItem>(O, 'POST', `${O}/${module}/items`, { recordType, fields: oneLine(fields), commandId: key }, key);

export const transitionItem = (module: OpsModule, item: OpsItem, action: string, fields: Record<string, unknown>, key: string) =>
  mx.command<OpsItem>(O, 'POST', `${O}/${module}/items/${seg(item.id)}/transitions`,
    { action, expectedVersion: item.version, fields: oneLine(fields), commandId: key }, key);

/** Reference codes accepted by the operations services (OperationsStore.code / ProcurementService.code). */
export const REF = /^[A-Za-z0-9_.:/-]{1,160}$/;
export const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** One hospital-configured code list (GET operations/{module}/facility-settings, FacilitySettings.view; needs <module>:read). */
export type CodeEntry = { code: string; en: string; fr: string };
export async function settingCodes(module: 'M22' | 'M23' | 'M25', key: string): Promise<CodeEntry[]> {
  const v = await mx.get<{ settings: { key: string; value: unknown }[] }>(O, `${O}/${module}/facility-settings`);
  const s = v.settings.find((x) => x.key === key);
  return Array.isArray(s?.value) ? (s.value as CodeEntry[]).filter((c) => c && typeof c.code === 'string') : [];
}
