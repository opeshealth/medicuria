/**
 * Non-medication stores (M22) and procurement (M21) calls for the storekeeper screens.
 * - Ward requests: M22 STOCK_REQUEST items, steps APPROVE_REQUEST (m22:approve, two-person) and FULFIL_REQUEST (m22:issue, needs issueRef).
 * - Goods received: POST operations/M21/procurement/{itemId}/receipts {receiptRef, lines[{lineNo, quantityReceived, quantityAccepted,
 *   condition}], commandId} (ProcurementService.recordReceipt, m21:receive), lines from GET operations/M21/procurement/{itemId}.
 * - Stock count: POST operations/integrations/M22/stock-counts/{itemId} {lot, bin, countedOnHand, commandId} (m22:count),
 *   review POST .../stock-counts/{countId}/review {accept} (m22:adjust, never the counter: DB trigger), open counts GET operations/M22/stores/stock-counts.
 * - Requisition approvals: M21 REQUISITION step APPROVE / REJECT (m21:approve, maker-checker).
 */
import { mx, seg } from '../medicuria/gateway';
import type { OpsItem } from './ops';

const O = 'operations';

export type Balance = { lot: string; bin: string; onHand: number; reserved: number; held: number; available: number; version: number };
export const balances = (item: OpsItem) => mx.get<Balance[]>(O, `${O}/M22/items/${seg(item.id)}/balances`);

export type ProcLine = { lineNo: number; description: string; quantity: number; unitPriceMinor: number; stockItemId?: string | null };
export type ProcSummary = {
  itemId: string; status: string; aggregateVersion: number; lines: ProcLine[]; orderedMinor: string; acceptedMinor: string;
  receipts: { receipt_ref: string; received_at: string; line_no: number; quantity_received: number; quantity_accepted: number; condition_code: string }[];
};
export const procurement = (item: OpsItem) => mx.get<ProcSummary>(O, `${O}/M21/procurement/${seg(item.id)}`);

export const RECEIPT_CONDITIONS = ['GOOD', 'SHORT', 'DAMAGED', 'REJECTED'] as const;
export type ReceiptLine = { lineNo: number; quantityReceived: number; quantityAccepted: number; condition: string };
export const recordReceipt = (item: OpsItem, receiptRef: string, lines: ReceiptLine[], key: string) =>
  mx.command<Record<string, unknown>>(O, 'POST', `${O}/M21/procurement/${seg(item.id)}/receipts`, { receiptRef, lines, commandId: key }, key);

export type OpenCount = {
  countId: string; itemId: string; title: string | null; lot: string; bin: string; expectedOnHand: number; countedOnHand: number;
  variance: number; state: string; requestedAt: string;
};
export const openCounts = () => mx.get<OpenCount[]>(O, `${O}/M22/stores/stock-counts`, { limit: 100 });
export const captureCount = (item: OpsItem, lot: string, bin: string, countedOnHand: number, key: string) =>
  mx.command<Record<string, unknown>>(O, 'POST', `${O}/integrations/M22/stock-counts/${seg(item.id)}`, { lot, bin, countedOnHand, commandId: key }, key);
export const reviewCount = (countId: string, accept: boolean, key: string) =>
  mx.command<Record<string, unknown>>(O, 'POST', `${O}/integrations/M22/stock-counts/${seg(countId)}/review`, { accept }, key);
