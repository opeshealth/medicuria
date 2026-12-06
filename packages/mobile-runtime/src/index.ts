import type { MobileIdentitySeam, MobileOfflineDevice } from '../../offline-device-sdk/src/index';
import type { ApiClient } from './enrollment';

export type Locale = 'en' | 'fr';
export type AppKind = 'staff' | 'patient';
export type HttpLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface MobileRuntimeConfig {
  app: AppKind;
  oidcIssuer: string;
  clientId: string;
  offlineApi: string;
  offlineAudience: string;
  hrApi: string;
  hrAudience: string;
  portalApi: string;
  portalAudience: string;
}

export interface MobileSnapshot {
  app: AppKind;
  status: 'LOCKED' | 'SIGNING_IN' | 'NOT_ENROLLED' | 'READY' | 'EXPIRED' | 'ERROR';
  userId: string | null;
  displayName: string | null;
  role: string | null;
  scope: string | null;
  facilityName: string | null;
  deviceId: string | null;
  expiresAt: number | null;
  error: string | null;
  configured: boolean;
}

export interface AttendanceSession {
  api: ApiClient;
  permissions: string[];
  expiresAt: number | null;
}

interface ControllerOptions {
  config: MobileRuntimeConfig;
  http: HttpLike;
  crypto: {
    randomBytes: (n: number) => Uint8Array;
    sha256: (data: Uint8Array) => Promise<Uint8Array>;
  };
  secure: unknown;
  uuid: () => string;
  clock: () => number;
  openAuth: (url: string, redirectUri: string) => Promise<string | null>;
  createDevice: (identity: MobileIdentitySeam) => Promise<{ ok: true; device: MobileOfflineDevice } | { ok: false; code: string }>;
  attachRuntime: (device: MobileOfflineDevice | null) => void;
}

export function readConfig(env: Record<string, string | undefined>, app: AppKind): MobileRuntimeConfig {
  return {
    app,
    oidcIssuer: (env.EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER ?? '').trim(),
    clientId: (
      app === 'staff'
        ? env.EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID
        : env.EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID
    )?.trim() ?? '',
    offlineApi: (env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API ?? '').trim(),
    offlineAudience: (env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE ?? '').trim(),
    hrApi: (env.EXPO_PUBLIC_MEDICURIA_HR_API ?? '').trim(),
    hrAudience: (env.EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE ?? '').trim(),
    portalApi: (env.EXPO_PUBLIC_MEDICURIA_PORTAL_API ?? '').trim(),
    portalAudience: (env.EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE ?? '').trim()
  };
}

export class MobileController {
  private readonly opts: ControllerOptions;
  private readonly listeners = new Set<() => void>();
  private accessToken: string | null = null;
  private permissions: string[] = [];
  private state: MobileSnapshot;

  constructor(opts: ControllerOptions) {
    this.opts = opts;
    const configured = Boolean(opts.config.oidcIssuer && opts.config.clientId);
    this.state = {
      app: opts.config.app,
      status: 'LOCKED',
      userId: null,
      displayName: null,
      role: null,
      scope: null,
      facilityName: null,
      deviceId: null,
      expiresAt: null,
      error: null,
      configured
    };
  }

  snapshot(): MobileSnapshot {
    return this.state;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<MobileSnapshot>) {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }

  async signIn(): Promise<void> {
    if (!this.state.configured) {
      this.emit({
        status: 'ERROR',
        error: 'oidc_not_configured'
      });
      return;
    }
    this.emit({ status: 'SIGNING_IN', error: null });
    try {
      const redirectUri = `medicuria-${this.opts.config.app}://auth/callback`;
      const stateParam = this.opts.uuid();
      const authUrl = `${this.opts.config.oidcIssuer.replace(/\/+$/, '')}/authorize?client_id=${encodeURIComponent(
        this.opts.config.clientId
      )}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(stateParam)}`;
      const callbackUrl = await this.opts.openAuth(authUrl, redirectUri);
      if (!callbackUrl) {
        this.emit({ status: 'LOCKED', error: 'sign_in_cancelled' });
        return;
      }
      this.emit({ status: 'LOCKED', error: 'token_exchange_requires_backend' });
    } catch {
      this.emit({ status: 'ERROR', error: 'auth_unavailable' });
    }
  }

  async signOut(): Promise<void> {
    this.accessToken = null;
    this.permissions = [];
    this.opts.attachRuntime(null);
    this.emit({
      status: 'LOCKED',
      userId: null,
      displayName: null,
      role: null,
      scope: null,
      facilityName: null,
      deviceId: null,
      expiresAt: null,
      error: null
    });
  }

  async foreground(): Promise<void> {
    if (this.state.expiresAt && this.opts.clock() >= this.state.expiresAt) {
      await this.expire();
    }
  }

  async background(): Promise<void> {
    // Privacy curtain covers UI while backgrounded; session remains guarded by expiry check.
  }

  async expire(): Promise<void> {
    this.accessToken = null;
    this.permissions = [];
    this.opts.attachRuntime(null);
    this.emit({
      status: 'EXPIRED',
      userId: null,
      displayName: null,
      role: null,
      scope: null,
      facilityName: null,
      deviceId: null,
      expiresAt: null
    });
  }

  attendance(): AttendanceSession | null {
    if (this.state.status !== 'READY' || !this.accessToken || !this.opts.config.hrApi) {
      return null;
    }
    return {
      api: {
        baseUrl: this.opts.config.hrApi,
        token: () => this.accessToken,
        uuid: this.opts.uuid,
        http: this.opts.http
      },
      permissions: this.permissions,
      expiresAt: this.state.expiresAt
    };
  }

  portalApi(): ApiClient | null {
    if (!this.accessToken || !this.opts.config.portalApi) return null;
    return {
      baseUrl: this.opts.config.portalApi,
      token: () => this.accessToken,
      uuid: this.opts.uuid,
      http: this.opts.http
    };
  }
}
