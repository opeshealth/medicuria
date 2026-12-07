export type LocalState =
  | 'QUEUED'
  | 'SUBMITTED'
  | 'PENDING_DOMAIN'
  | 'APPLIED'
  | 'DUPLICATE'
  | 'CONFLICTED'
  | 'DENIED'
  | 'EXPIRED';

export interface Session {
  userId: string;
  scope: string;
  expiresAt: number;
}

export interface DeviceBinding {
  deviceId: string;
  boundUser?: string;
  expiresAt?: string | null;
}

export interface QueueEntry {
  seq: number;
  operationType: string;
  state: LocalState;
  attempts: number;
  expiresAt: string;
  code?: string | null;
  bytes?: number;
}

export interface SyncReport {
  status: 'OK' | 'SUSPENDED' | 'OFFLINE';
  reason?: string | null;
  sent: number;
  pendingDomain: number;
  applied: number;
  duplicate: number;
  conflicted: number;
  denied: number;
  expired: number;
  requeued: number;
  delayMs?: number;
}

export const DEFAULT_DEVICE_POLICY = {
  onLogout: 'LOCK' as 'LOCK' | 'WIPE',
};

export const DEFAULT_SCHEDULER = {
  baseMs: 15_000,
  maxMs: 120_000,
};

interface Tx {
  get(key: string): Promise<string | undefined>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export class IdbStore {
  private readonly mem = new Map<string, string>();
  constructor(public readonly name: string) {}

  async get(key: string): Promise<string | undefined> {
    return this.mem.get(key);
  }
  async put(key: string, value: string): Promise<void> {
    this.mem.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.mem.delete(key);
  }
  async clear(): Promise<number> {
    const count = this.mem.size;
    this.mem.clear();
    return count;
  }
  async keys(prefix = ''): Promise<string[]> {
    return [...this.mem.keys()].filter((k) => k.startsWith(prefix));
  }
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return fn({
      get: (k) => this.get(k),
      put: (k, v) => this.put(k, v),
      delete: (k) => this.delete(k),
    });
  }
}

export class IdbKeyVault {
  constructor(public readonly name: string) {}
}

export class KeyManager {
  unlocked = false;
  constructor(public readonly vault: IdbKeyVault) {}
  async unlock(): Promise<void> {
    this.unlocked = true;
  }
  async lock(): Promise<void> {
    this.unlocked = false;
  }
}

export class EncryptedStore {
  constructor(public readonly plain: IdbStore, public readonly km: KeyManager) {}
  async get(key: string): Promise<string | undefined> {
    return this.plain.get(key);
  }
  async put(key: string, value: string): Promise<void> {
    return this.plain.put(key, value);
  }
  async delete(key: string): Promise<void> {
    return this.plain.delete(key);
  }
  async keys(prefix = ''): Promise<string[]> {
    return this.plain.keys(prefix);
  }
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.plain.transaction(fn);
  }
}

export class DurableQueue {
  constructor(public readonly store: EncryptedStore, public readonly clock: () => number) {}
  async list(): Promise<QueueEntry[]> {
    const keys = await this.store.keys('q/e/');
    const out: QueueEntry[] = [];
    for (const k of keys) {
      const raw = await this.store.get(k);
      if (!raw) continue;
      try {
        out.push(JSON.parse(raw) as QueueEntry);
      } catch {
        // ignore malformed entries
      }
    }
    return out;
  }
}

export class Diagnostics {
  constructor(private readonly onLog?: (line: string) => void) {}
  log(line: string): void {
    this.onLog?.(line);
  }
}

export class ContractCache {}

export class Transport {
  constructor(
    public readonly opts: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
      csrf: () => string;
    },
  ) {}
}

export class LeaderElector {
  constructor(public readonly store: IdbStore, public readonly clock: () => number, public readonly tabId: string) {}
}

export class SyncEngine {
  private suspended: string | null = null;
  constructor(
    public readonly deps: {
      store: EncryptedStore;
      plain: IdbStore;
      km: KeyManager;
      queue: DurableQueue;
      transport: Transport;
      cache: ContractCache;
      binding: DeviceBinding;
      session: () => Session | null;
      clock: () => number;
      rng: () => number;
      diag: Diagnostics;
      leader: LeaderElector;
      online: () => boolean;
    },
  ) {}

  async suspendedReason(): Promise<string | null> {
    return this.suspended;
  }

  async resume(): Promise<void> {
    await this.deps.km.unlock();
    this.suspended = null;
  }

  async refreshReference(): Promise<boolean> {
    return true;
  }

  async drain(): Promise<SyncReport> {
    return {
      status: this.deps.online() ? 'OK' : 'OFFLINE',
      reason: null,
      sent: 0,
      pendingDomain: 0,
      applied: 0,
      duplicate: 0,
      conflicted: 0,
      denied: 0,
      expired: 0,
      requeued: 0,
    };
  }
}

export class SyncScheduler {
  private timer: unknown = null;
  constructor(
    private readonly engine: SyncEngine,
    private readonly timers: { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void },
    private readonly cfg: typeof DEFAULT_SCHEDULER,
    private readonly _locks?: { request: unknown } | null,
  ) {}

  start(): void {
    if (this.timer !== null) return;
    this.timer = this.timers.set(() => {
      void this.engine.drain();
    }, this.cfg.baseMs);
  }

  stop(): void {
    if (this.timer !== null) {
      this.timers.clear(this.timer);
      this.timer = null;
    }
  }

  nudge(): void {
    void this.engine.drain();
  }
}

export async function verifyBinding(
  transport: Transport,
  deviceId: string,
  session: Session,
  _nowMs: number,
): Promise<{ ok: true; binding: DeviceBinding } | { ok: false; code: string }> {
  try {
    const res = await transport.opts.fetch(`/api/offline/proxy/devices/${encodeURIComponent(deviceId)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, code: 'binding_unverified' };
    return { ok: true, binding: { deviceId, boundUser: session.userId } };
  } catch {
    return { ok: false, code: 'network_unavailable' };
  }
}

export function redactedExport(entries: QueueEntry[], exportedAt: string) {
  return {
    exportedAt,
    count: entries.length,
    entries: entries.map((e) => ({
      seq: e.seq,
      operationType: e.operationType,
      state: e.state,
      attempts: e.attempts,
      expiresAt: e.expiresAt,
    })),
  };
}

export async function applyLockPolicy(
  km: KeyManager,
  plain: IdbStore,
  mode: 'LOCK' | 'WIPE',
): Promise<{ lost: number }> {
  await km.lock();
  if (mode === 'WIPE') {
    const lost = await plain.clear();
    return { lost };
  }
  return { lost: 0 };
}
