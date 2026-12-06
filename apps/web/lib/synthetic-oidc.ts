import crypto from "node:crypto";
import catalog from "./app-shell/catalog.json";
import { DEMO_ROLES, SYNTHETIC_ISSUER, demoLoginEnabled } from "./demo-login.mjs";

type SyntheticKeyState = {
  kid: string;
  privateKey: crypto.KeyObject;
  publicJwk: Record<string, unknown>;
  codes: Map<string, { persona: string; expiresAt: number }>;
};

const GLOBAL_KEY = "__medicuriaSyntheticOidcState";

function getState(): SyntheticKeyState {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = publicKey.export({ format: "jwk" }) as Record<string, unknown>;
    const kid = "medicuria-synthetic-rs256-1";
    g[GLOBAL_KEY] = {
      kid,
      privateKey,
      publicJwk: { ...jwk, kid, use: "sig", alg: "RS256" },
      codes: new Map(),
    } satisfies SyntheticKeyState;
  }
  return g[GLOBAL_KEY] as SyntheticKeyState;
}

export function syntheticEnabled(): boolean {
  return demoLoginEnabled(process.env);
}

export function syntheticJwks() {
  const { publicJwk } = getState();
  return { keys: [publicJwk] };
}

const ALL_MODULES = catalog.groups.flatMap((g) => g.modules);
const MOD_MAP = new Map(ALL_MODULES.map((m) => [m.id, m]));

const PERSONA_MODULES: Record<string, string[]> = {
  clinician: ["M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M11", "M12", "M14", "M16", "M17", "M31", "M37"],
  wardnurse: ["M01", "M04", "M06", "M07", "M09", "M10", "M15", "M26", "M37"],
  triagenurse: ["M01", "M03", "M06", "M07", "M37"],
  patient: ["M18"],
  pharmacist: ["M01", "M07", "M08", "M13", "M22", "M37"],
  pharmtech: ["M13", "M22"],
  pharmacychecker: ["M13", "M22"],
  labtech: ["M01", "M11", "M37"],
  labverifier: ["M01", "M11", "M37"],
  labconfigmaker: ["M11"],
  labconfigchecker: ["M11"],
  imagingtech: ["M01", "M12", "M37"],
  imagingreporter: ["M01", "M12", "M37"],
  imagingverifier: ["M01", "M12", "M37"],
  registrar: ["M01", "M02", "M16", "M19"],
  identityadmin: ["M01", "M32"],
  wardmanager: ["M01", "M04", "M10", "M16", "M26"],
  admissionapprover: ["M01", "M04"],
  wardclerk: ["M01", "M02", "M04"],
  billing: ["M01", "M19", "M20"],
  cashier: ["M01", "M19"],
  billingapprover: ["M19", "M20"],
  medauthorizer: ["M08", "M13"],
  marwitness: ["M09", "M10"],
  hrmanager: ["M24", "M33"],
  hrofficer: ["M24"],
  hrapprover: ["M24"],
  rosterplanner: ["M24"],
  rosterreviewer: ["M24"],
  payrollofficer: ["M24"],
  payrollapprover: ["M24"],
  procurement: ["M21", "M22"],
  storekeeper: ["M22", "M21"],
  facilities: ["M23"],
  driver: ["M25"],
  dietitian: ["M01", "M26"],
  bloodtech: ["M01", "M15"],
  bloodscreenreviewer: ["M15"],
  transfusionnurse: ["M01", "M10", "M15"],
  transfusionphysician: ["M01", "M05", "M15"],
  mortuary: ["M27"],
  orgeditor: ["M29", "M30", "M31"],
  orgreviewer: ["M29", "M30", "M31"],
  evidencerequester: ["M29", "M34"],
  evidenceissuer: ["M29", "M34"],
  itadmin: ["M28", "M29", "M30", "M31", "M32", "M33", "M34", "M35", "M36", "M37", "M38", "M39", "M40"],
  reliabilityapprover: ["M39", "M40"],
  auditor: ["M32", "M34"],
  auditreviewer: ["M34"],
  coveragemaker: ["M20"],
  financemaker: ["M19", "M20"],
  surveillancemaker: ["M28"],
  portalsupport: ["M01", "M18"],
  portalverifier: ["M01", "M18"],
  portalactivator: ["M01", "M18"],
  payeradmin: ["M20"],
  payeractivator: ["M20"],
  claimsadjudicator: ["M19", "M20"],
  adjudicationchecker: ["M19", "M20"],
};

const EXTRA_FEATURES: Record<string, string[]> = {
  procurement: ["m21:approve", "m21:order", "m21:match"],
  facilities: ["m23:return"],
  hrmanager: ["m24:attendance_review", "m24:comp_read"],
  payrollofficer: ["m24:comp_read"],
  dietitian: ["m26:delivery_read", "m26:order_prescribe"],
  mortuary: ["m27:intake", "m27:review", "m27:authorize"],
  auditor: ["m34:export_request", "m34:export_review", "m34:hold_read", "m34:retention_request", "m34:retention_review"],
  auditreviewer: ["m34:export_review", "m34:retention_review"],
  coveragemaker: ["programmes:read", "programmes:uhc"],
  financemaker: ["programmes:read", "programmes:fin"],
  surveillancemaker: ["programmes:read", "programmes:sur"],
};

const PERSONA_NAMES: Record<string, string> = {
  clinician: "Dr. Amina Diallo",
  wardnurse: "Mariam Koné (Nurse)",
  triagenurse: "Kwame Mensah (Triage)",
  patient: "Fatou Traoré",
  pharmacist: "Dr. Jean-Luc Ndiaye (Pharmacy)",
  labtech: "Chidi Okafor (Lab)",
  imagingreporter: "Dr. Nadia Benali (Radiology)",
  registrar: "Awa Sow (Reception)",
  wardmanager: "Benoît Kamga (Ward Manager)",
  billing: "Samuel Mensah (Billing)",
  hrmanager: "Clarisse Kouassi (HR)",
  itadmin: "Ibrahim Touré (IT Admin)",
  auditor: "Hélène Zongo (Auditor)",
};

export function permissionsForPersona(persona: string, service?: string): string[] {
  const mods = PERSONA_MODULES[persona] ?? ["M01", "M05"];
  const perms = new Set<string>();
  for (const modId of mods) {
    const mod = MOD_MAP.get(modId);
    if (!mod) continue;
    if (service && mod.service !== service) continue;
    for (const prefix of mod.permissionPrefixes ?? []) {
      perms.add(prefix.endsWith(":") || prefix.endsWith(".") ? `${prefix}read` : prefix);
      if (prefix.endsWith(":") || prefix.endsWith(".")) perms.add(`${prefix}write`);
    }
  }
  for (const extra of EXTRA_FEATURES[persona] ?? []) {
    if (!service || extra.startsWith("programmes:") === (service === "programmes")) {
      perms.add(extra);
    }
  }
  return [...perms];
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

export function signSyntheticToken(persona: string, audience: string, service?: string): string {
  const { kid, privateKey } = getState();
  const roleMeta = DEMO_ROLES.find((r) => r.persona === persona);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const payload = b64url(
    JSON.stringify({
      iss: SYNTHETIC_ISSUER,
      sub: `synthetic:${persona}`,
      aud: audience,
      iat: now,
      nbf: now - 5,
      exp: now + 3600,
      name: PERSONA_NAMES[persona] ?? roleMeta?.en ?? persona,
      preferred_username: persona,
      medicuria_facility: "FAC01-MAIN",
      facility_id: "FAC01-MAIN",
      medicuria_persona: persona,
      medicuria_permissions: permissionsForPersona(persona, service),
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign("RSA-SHA256", Buffer.from(signingInput, "ascii"), privateKey);
  return `${signingInput}.${b64url(sig)}`;
}

export function issueSyntheticCode(persona: string): string {
  const state = getState();
  const code = crypto.randomBytes(24).toString("base64url");
  state.codes.set(code, { persona, expiresAt: Date.now() + 120_000 });
  return code;
}

export function exchangeSyntheticCode(code: string): string | null {
  const state = getState();
  const entry = state.codes.get(code);
  state.codes.delete(code);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.persona;
}
