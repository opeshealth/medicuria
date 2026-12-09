// Sign-in -> per-service tokens -> device enrolment -> offline runtime. Every step fails closed and is reported as a state; nothing is shown as ready unless the server said so.
import { authorizeUrl, createPkce, discover, endSessionUrl, exchangeFor, logoutRedirect, parseCallback, readClaims, redeemCode, revokeToken } from "./oidc.ts";
import type { Claims, Endpoints, HttpLike, OidcConfig, Primitives } from "./oidc.ts";
import { deviceLogout, findDevice, registerDevice, renewDeviceSession } from "./enrollment.ts";
import type { Api } from "./enrollment.ts";
import type { Portal } from "./portal.ts";
import type { MobileIdentitySeam, MobileOfflineDevice, SecureStorage } from "../../offline-device-sdk/src/index.ts";

/** offlineApi/offlineAudience are null only in a patient build without offline use (audit PM-06). synthetic is true unless the
 * build says EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK=false, so a build that forgets the flag still warns (audit PM-02). */
export type AppConfig = { oidc: OidcConfig; offlineApi: string | null; offlineAudience: string | null; portalApi: string | null; portalAudience: string | null; hrApi: string | null; hrAudience: string | null; deviceLabel: string; synthetic: boolean };
export type Status = "NOT_CONFIGURED" | "SIGNED_OUT" | "SIGNING_IN" | "ENROLLING" | "AWAITING_VERIFICATION" | "NOT_ENROLLED" | "READY" | "DEVICE_REVOKED";
export type Snapshot = { status: Status; error: string | null; userId: string | null; scope: string | null; expiresAt: number | null; verificationCode: string | null; codeExpiresAt: string | null; deviceId: string | null; permissions: string[] };
type Stored = { userId: string; deviceKey: string; deviceId: string | null; registerKey: string };
const SLOT = "device_enrollment_v1";

/** Builds the configuration from EXPO_PUBLIC_* values. Any missing required value => null, and the app stays locked.
 * Staff: issuer, client and the offline service are required. Patient: issuer, client and at least one complete service
 * (the portal, or offline); offline settings are not required for the portal (audit PM-06). */
export function readConfig(env: Record<string, string | undefined>, app: "staff" | "patient"): AppConfig | null {
 const p = app === "staff" ? "STAFF" : "PATIENT";
 const issuer = env.EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER, clientId = env[`EXPO_PUBLIC_MEDICURIA_${p}_CLIENT_ID`];
 const offline = env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API && env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE ? { api: env.EXPO_PUBLIC_MEDICURIA_OFFLINE_API, audience: env.EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE } : null;
 const portalApi = env.EXPO_PUBLIC_MEDICURIA_PORTAL_API || null, portalAudience = env.EXPO_PUBLIC_MEDICURIA_PORTAL_AUDIENCE || null;
 if (!issuer || !clientId) return null;
 if (app === "staff" ? !offline : !offline && !(portalApi && portalAudience)) return null;
 let hrApi: string | null = null;
 if (app === "staff" && env.EXPO_PUBLIC_MEDICURIA_HR_API) {
  try {
   const u = new URL(env.EXPO_PUBLIC_MEDICURIA_HR_API);
   if (u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && u.pathname.replace(/\/$/, "") === "/api/v1/hr") hrApi = u.origin + "/api/v1/hr";
  } catch { /* Incomplete optional configuration disables attendance. */ }
 }
 return { oidc: { issuer, clientId, redirectUri: `com.medicuria.${app}://oauth/callback` }, offlineApi: offline?.api ?? null, offlineAudience: offline?.audience ?? null, portalApi, portalAudience, hrApi, hrAudience: hrApi ? env.EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE ?? null : null, deviceLabel: `Medicuria ${app} mobile`, synthetic: env.EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK !== "false" };
}

export type Deps = {
 config: AppConfig | null; http: HttpLike; crypto: Primitives; secure: SecureStorage; uuid: () => string; clock: () => number;
 /** Opens the system browser and resolves with the redirect URL, or null when the user cancelled. */
 openAuth(url: string, redirectUri: string): Promise<string | null>;
 /** Optional: opens the issuer's end-session page in an ephemeral browser session and resolves when it returns or is closed (audit PM-03). */
 openLogout?(url: string, redirectUri: string): Promise<void>;
 createDevice(identity: MobileIdentitySeam): Promise<{ ok: true; device: MobileOfflineDevice } | { ok: false; code: string }>;
 attachRuntime(device: MobileOfflineDevice | null): void;
};

const hex = (u: Uint8Array) => [...u].map(b => b.toString(16).padStart(2, "0")).join("");

export class MobileController {
 private d: Deps;
 private snap: Snapshot;
 private listeners = new Set<() => void>();
 private offlineToken: string | null = null;
 private portalToken: string | null = null;
 private hrSession: { token: string; claims: Claims } | null = null;
 /** What sign-out needs to end the issuer session: the endpoints and the sign-in token (never persisted). */
 private issuerSession: { endpoints: Endpoints; token: string; idToken: string | null } | null = null;
 private claims: Claims | null = null;
 private deviceId: string | null = null;
 private device: MobileOfflineDevice | null = null;
 readonly identity: MobileIdentitySeam;
 constructor(d: Deps) {
  this.d = d;
  this.snap = { status: d.config ? "SIGNED_OUT" : "NOT_CONFIGURED", error: null, userId: null, scope: null, expiresAt: null, verificationCode: null, codeExpiresAt: null, deviceId: null, permissions: [] };
  this.identity = {
   session: () => { const c = this.live(); return c && c.cell && c.facility ? { userId: c.sub, scope: c.cell + "/" + c.facility, expiresAt: c.exp } : null; },
   deviceId: () => this.deviceId,
   authHeaders: () => this.live() && this.offlineToken ? { Authorization: "Bearer " + this.offlineToken } : null,
   apiBase: () => this.d.config?.offlineApi ?? null
  };
 }
 subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
 snapshot() { return this.snap; }
 offlineDevice() { return this.device; }
 /** True when the synthetic-stack warning must be shown: no configuration, or not explicitly marked as a live stack. */
 synthetic() { return this.d.config?.synthetic ?? true; }
 private set(p: Partial<Snapshot>) { this.snap = { ...this.snap, ...p }; for (const l of [...this.listeners]) l(); }
 private live(): Claims | null { return this.claims && this.claims.exp > this.d.clock() ? this.claims : null; }
 /** A failed sign-in also revokes whatever the issuer already gave (no browser page is opened for a failure). */
 private fail(code: string) { const ended = this.issuerSession, tokens = this.heldTokens(); this.clearSession(); this.set({ status: "SIGNED_OUT", error: code }); void this.endIssuerSession(ended, tokens, false); }
 private heldTokens() { return [this.offlineToken, this.portalToken, this.hrSession?.token ?? null]; }
 private clearSession() { this.offlineToken = this.portalToken = null; this.hrSession = null; this.issuerSession = null; this.claims = null; this.deviceId = null; this.snap = { ...this.snap, userId: null, scope: null, expiresAt: null, verificationCode: null, codeExpiresAt: null, deviceId: null, permissions: [] }; }
 private api(): Api { return { base: this.d.config!.offlineApi!, token: () => this.live() ? this.offlineToken : null, http: this.d.http, uuid: this.d.uuid }; }
 portal(): Portal | null {
  const c = this.d.config;
  return c?.portalApi ? { base: c.portalApi, token: () => this.live() ? this.portalToken : null, http: this.d.http, uuid: this.d.uuid } : null;
 }
 /** Read client for offline screens the SDK has no view of (conflicts, transfers, history, heads). */
 offlineApi(): Api | null { return this.d.config?.offlineApi && this.live() && this.offlineToken ? this.api() : null; }

 attendance(): { api: Api; permissions: string[]; expiresAt: number } | null {
  const session = this.hrSession, base = this.d.config?.hrApi;
  const usable = () => this.hrSession === session && !!this.live() && this.snap.status === "READY" && !!session && session.claims.exp > this.d.clock();
  return base && session && usable() ? { api: { base, token: () => usable() ? session.token : null, http: this.d.http, uuid: this.d.uuid }, permissions: session.claims.permissions, expiresAt: session.claims.exp } : null;
 }

 async signIn(): Promise<void> {
  const c = this.d.config;
  if (!c || this.snap.status === "SIGNING_IN") return;
  this.set({ status: "SIGNING_IN", error: null });
  const ep = await discover(this.d.http, c.oidc.issuer);
  if (!ep.ok) return this.fail(ep.code);
  const p = await createPkce(this.d.crypto);
  let back: string | null;
  try { back = await this.d.openAuth(authorizeUrl(c.oidc, ep.value, p), c.oidc.redirectUri); } catch { return this.fail("browser_unavailable"); }
  if (!back) return this.fail("signin_cancelled");
  const code = parseCallback(back, c.oidc.redirectUri, p.state);
  if (!code.ok) return this.fail(code.code);
  const session = await redeemCode(this.d.http, ep.value, c.oidc, code.value, p.verifier);
  if (!session.ok) return this.fail(session.code);
  this.issuerSession = { endpoints: ep.value, token: session.value, idToken: session.idToken ?? null };
  // Each service gets its own token. A persona with no entitlement for a service simply has no token for it.
  const offline = c.offlineAudience ? await exchangeFor(this.d.http, ep.value, c.oidc, session.value, c.offlineAudience) : { ok: false as const, code: "offline_not_used" };
  if (c.portalApi && c.portalAudience) { const pt = await exchangeFor(this.d.http, ep.value, c.oidc, session.value, c.portalAudience); this.portalToken = pt.ok ? pt.value : null; }
  if (!offline.ok) {
   if (!this.portalToken) return this.fail(offline.code === "offline_not_used" ? "token_unavailable" : offline.code);
   const portalClaims = readClaims(this.portalToken, c.oidc.issuer, c.portalAudience!, this.d.clock());
   if (!portalClaims.ok) return this.fail(portalClaims.code);
   this.claims = portalClaims.value;
   return this.set({ status: "NOT_ENROLLED", error: offline.code === "offline_not_used" ? "offline_not_used" : "offline_not_entitled", userId: portalClaims.value.sub, expiresAt: portalClaims.value.exp, permissions: portalClaims.value.permissions });
  }
  const claims = readClaims(offline.value, c.oidc.issuer, c.offlineAudience!, this.d.clock());
  if (!claims.ok) return this.fail(claims.code);
  this.hrSession = null;
  if (c.hrApi && c.hrAudience && claims.value.cell && claims.value.facility) {
   const token = await exchangeFor(this.d.http, ep.value, c.oidc, session.value, c.hrAudience);
   const hr = token.ok && readClaims(token.value, c.oidc.issuer, c.hrAudience, this.d.clock());
   if (token.ok && hr && hr.ok && hr.value.sub === claims.value.sub && hr.value.cell === claims.value.cell && hr.value.facility === claims.value.facility) {
    this.hrSession = { token: token.value, claims: hr.value };
   }
  }
  this.offlineToken = offline.value; this.claims = claims.value;
  this.set({ userId: claims.value.sub, scope: (claims.value.cell ?? "?") + "/" + (claims.value.facility ?? "?"), expiresAt: claims.value.exp, permissions: claims.value.permissions });
  await this.enroll();
 }

 private async stored(userId: string): Promise<Stored> {
  const raw = await this.d.secure.get(SLOT).catch(() => null);
  if (raw) { try { const s = JSON.parse(raw) as Stored; if (s.userId === userId && s.deviceKey) return s; if (s.userId) throw new Error("device_bound_to_other_user"); } catch (e) { if ((e as Error).message === "device_bound_to_other_user") throw e; /* unreadable: regenerate */ } }
  const s: Stored = { userId, deviceKey: "synq-" + hex(this.d.crypto.randomBytes(16)), deviceId: null, registerKey: this.d.uuid() };
  await this.d.secure.set(SLOT, JSON.stringify(s));
  return s;
 }

 /** Registers on first use, then checks the server's view of this device. Also the "check activation" action. */
 async enroll(): Promise<void> {
  const c = this.d.config, claims = this.live();
  if (!c || !claims) return this.fail("no_session");
  if (!c.offlineApi) return this.set({ status: "NOT_ENROLLED", error: "offline_not_used" });
  if (!this.offlineToken) return this.set({ status: "NOT_ENROLLED", error: "offline_not_entitled" });
  this.set({ status: "ENROLLING", error: null });
  let s: Stored;
  // The sealed queue belongs to the user it was enrolled for: a second user must not inherit or transmit it, so the phone refuses rather than re-enrolling.
  try { s = await this.stored(claims.sub); } catch (e) { return this.set({ status: "NOT_ENROLLED", error: (e as Error).message === "device_bound_to_other_user" ? "device_bound_to_other_user" : "secure_storage_unavailable" }); }
  if (!s.deviceId) {
   const r = await registerDevice(this.api(), s.deviceKey, c.deviceLabel, claims.sub, s.registerKey);
   if (!r.ok) return this.set({ status: "NOT_ENROLLED", error: r.status === 403 ? "device_registration_not_permitted" : r.code });
   s = { ...s, deviceId: r.value.id };
   await this.d.secure.set(SLOT, JSON.stringify(s));
   this.deviceId = r.value.id;
   return this.set({ status: "AWAITING_VERIFICATION", deviceId: r.value.id, verificationCode: r.value.verificationCode, codeExpiresAt: r.value.expiresAt });
  }
  this.deviceId = s.deviceId;
  const f = await findDevice(this.api(), s.deviceId);
  if (!f.ok) return this.set({ status: "NOT_ENROLLED", error: f.status === 403 ? "device_read_not_permitted" : f.code, deviceId: s.deviceId });
  if (!f.value || f.value.status === "REVOKED") return this.revoked(f.value ? "device_revoked" : "device_not_found", s.deviceId);
  if (f.value.boundUser !== claims.sub) return this.set({ status: "NOT_ENROLLED", error: "device_user_mismatch", deviceId: s.deviceId });
  if (f.value.status === "PENDING") return this.set({ status: "AWAITING_VERIFICATION", deviceId: s.deviceId });
  if (f.value.status !== "ACTIVE") return this.set({ status: "NOT_ENROLLED", error: "device_not_active", deviceId: s.deviceId });
  if (Date.parse(f.value.sessionExpiresAt) <= this.d.clock()) {
   const renew = await renewDeviceSession(this.api(), f.value);
   if (!renew.ok) return this.set({ status: "NOT_ENROLLED", error: renew.status === 403 ? "device_renewal_not_permitted" : renew.code, deviceId: s.deviceId });
  }
  const device = await this.startRuntime();
  if (!device) return;
  const u = await device.unlock();
  if (!u.ok) return this.set({ status: "NOT_ENROLLED", error: u.code, deviceId: s.deviceId });
  this.set({ status: "READY", error: null, deviceId: s.deviceId, verificationCode: null, codeExpiresAt: null });
 }

 /** The server no longer recognises this device: destroy the sealed local queue through the SDK's single erase path. */
 private async revoked(reason: string, deviceId: string) {
  const device = await this.startRuntime();
  if (!device) return;
  try { await device.eraseDevice("device_revoked"); } catch { return this.set({ status: "DEVICE_REVOKED", error: "erase_incomplete", deviceId }); }
  // Only after a complete erase: forget the enrolment so the phone can be enrolled again (audit OS-01). An incomplete erase
  // keeps the record, so nothing re-enrols over data that may still be on the phone.
  try { await this.d.secure.delete(SLOT); } catch { return this.set({ status: "DEVICE_REVOKED", error: "erase_incomplete", deviceId }); }
  this.device = null; this.deviceId = null; this.d.attachRuntime(null);
  this.set({ status: "DEVICE_REVOKED", error: reason, deviceId });
 }

 private async startRuntime(): Promise<MobileOfflineDevice | null> {
  if (this.device) return this.device;
  const r = await this.d.createDevice(this.identity).catch(() => ({ ok: false as const, code: "offline_runtime_unavailable" }));
  if (!r.ok) { this.set({ status: "NOT_ENROLLED", error: r.code }); return null; }
  this.device = r.device;
  await r.device.init();
  this.d.attachRuntime(r.device);
  return r.device;
 }

 /** Background: the data key leaves memory and queued data stays sealed. */
 async background() { await this.device?.lock("background"); }
 /** Foreground: re-unlock only with a still-valid session; otherwise sign in again. */
 async foreground() {
  if (this.snap.status !== "READY" || !this.device) return;
  if (!this.live()) return this.expire();
  const u = await this.device.unlock();
  if (u.ok) this.device.nudge(); else this.set({ status: "NOT_ENROLLED", error: u.code });
 }
 async expire() { await this.device?.identityChanged(); this.clearSession(); this.set({ status: "SIGNED_OUT", error: "session_expired" }); }
 /** Sign-out ends the session everywhere it can (audit PM-03): device logout, then the local lock and memory wipe, then the
  * issuer: every token this sign-in produced is revoked (RFC 7009) and the issuer's end-session page is opened in an
  * ephemeral browser session, so the next person on a shared phone cannot reuse it. Issuer steps are best effort and
  * never delay the local wipe. */
 async signOut() {
  if (this.deviceId && this.live() && this.snap.status === "READY") await deviceLogout(this.api(), this.deviceId);    // best effort; the local lock below does not depend on it
  await this.device?.lock("signed_out");
  const ended = this.issuerSession, tokens = this.heldTokens();
  this.clearSession();
  this.set({ status: this.d.config ? "SIGNED_OUT" : "NOT_CONFIGURED", error: null });
  await this.endIssuerSession(ended, tokens);
 }
 private async endIssuerSession(ended: { endpoints: Endpoints; token: string; idToken: string | null } | null, extra: (string | null)[] = [], browser = true) {
  const c = this.d.config;
  if (!c || !ended) return;
  for (const t of [...extra, ended.token]) if (t) await revokeToken(this.d.http, ended.endpoints, c.oidc, t);
  const url = endSessionUrl(c.oidc, ended.endpoints, ended.idToken);
  if (browser && url && this.d.openLogout) { try { await this.d.openLogout(url, logoutRedirect(c.oidc)); } catch { /* the local session is already gone */ } }
 }
}
