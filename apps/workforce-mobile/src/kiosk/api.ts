/** Calls of the self-service kiosk. The hospital has no kiosk service yet, so each one answers "not available yet". */
import { notYet } from '../medicuria/gateway';
import { readKey, writeKey } from '../shell/storage';

/**
 * Kiosk device functions. Medicuria has no kiosk device service (device config,
 * patient lookup, ticket issue). Its public QR self check-in is a different flow
 * that does not fit these functions, so each one rejects with "not available yet".
 * The device token stays a local setting only.
 */
export const KIOSK_DEVICE_KEY = 'opes.kiosk.device';

export type KioskVisitType = { code: string; name: string; description?: string | null; departments: { id: string; name: string }[] };
export type KioskConfig = {
  device: { id: string; name: string; locale?: string | null };
  visit_types: KioskVisitType[];
  red_flags: string[];
  idle_seconds: number;
  ticket_seconds: number;
};
export type KioskLookup = { ref: string; greeting: string };
export type KioskTicket = { ticket: string; queue_code: string; emergency?: boolean; visit_type?: string; department?: string };
export type KioskTicketBody = {
  visit_type: string; department_id?: string; red_flags?: string[]; patient_ref?: string;
  full_name?: string; gender?: 'male' | 'female'; age?: number; phone?: string;
};

export const getDeviceToken = (): Promise<string | null> => readKey(KIOSK_DEVICE_KEY);
export const setDeviceToken = (token: string | null): Promise<void> => writeKey(KIOSK_DEVICE_KEY, token);

export const getKioskConfig = async (): Promise<KioskConfig> => notYet('kiosk device configuration');
export const kioskLookup = async (_identifier: string, _birthYear: number): Promise<KioskLookup> => notYet('kiosk patient lookup');
export const kioskTicket = async (_body: KioskTicketBody): Promise<KioskTicket> => notYet('kiosk queue tickets');
