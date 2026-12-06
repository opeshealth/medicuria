export interface DeviceBinding {
  deviceId: string;
  facilityId?: string;
  boundAt?: string;
  label?: string;
}
export interface Session {
  userId?: string;
  facilityId?: string;
  expiresAt?: string;
}
export interface QueueEntry {
  id: string;
  kind?: string;
  status: string;
  createdAt?: string;
  attempts?: number;
  lastError?: string;
  payload?: unknown;
}
export interface SyncReport {
  synced: number;
  failed: number;
  at?: string;
}
