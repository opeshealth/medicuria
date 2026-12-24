/**
 * In-process RS256 synthetic OIDC issuer for local UI preview ONLY.
 * Strictly gated on demoLoginEnabled(process.env) && process.env.MEDICURIA_SYNTHETIC_IN_PROCESS === "true".
 * Signs genuine RS256 JWTs with PKCE S256 verification and RFC 8693 audience-scoped token exchange.
 */
import {createHash, createPublicKey, generateKeyPairSync, randomBytes, sign} from "node:crypto";
import {verifiedClaims} from "../app-shell/verified-claims.mjs";
import {DEMO_ROLES, SYNTHETIC_ISSUER, demoLoginEnabled, demoReviewersOnly} from "../demo-login.mjs";

export const SYNTHETIC_CELL_ID = "11111111-1111-4111-8111-111111111111";
export const SYNTHETIC_TENANT_ID = "22222222-2222-4222-8222-222222222222";
export const SYNTHETIC_FACILITY_ID = "33333333-3333-4333-8333-333333333333";

const KEY_ID = "synthetic-preview-rsa-1";

/** Never with "reviewers" only: this issuer knows no passwords, so it could not tell a reviewer from anybody else. */
export function syntheticInProcessEnabled(env = process.env) {
  return demoLoginEnabled(env) && !demoReviewersOnly(env) && env?.MEDICURIA_SYNTHETIC_IN_PROCESS === "true";
}

function getState() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticOidc) {
    const {privateKey, publicKey} = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: {type: "spki", format: "pem"},
      privateKeyEncoding: {type: "pkcs8", format: "pem"},
    });
    const pubObj = createPublicKey(publicKey).export({format: "jwk"});
    g.__medicuriaSyntheticOidc = {
      privateKey,
      publicKey,
      jwks: {keys: [{...pubObj, kid: KEY_ID, use: "sig", alg: "RS256"}]},
      codes: new Map(),
      sessions: new Map(),
    };
  }
  return g.__medicuriaSyntheticOidc;
}

// Per-persona clinical capabilities and service-level permission grants
const CLINICAL_DOCTOR = [
  "patient:read", "patient:view", "patient:search", "patient:register", "facility:view",
  "encounter.read", "encounter.write", "bed:read", "adt:read",
  "triage:read", "triage:assess", "triage:handover", "triage:prioritize", "triage:queue", "triage:receive",
  "note.read", "note.write", "note.sign", "diagnosis:read", "diagnosis:write",
  "observation.read", "observation.write", "observation:alert_read", "observation:alert_ack", "observation:alert_acknowledge", "observation:alert_act", "observation:alert_escalate",
  "observation:policy_read", "observation:policy_propose", "observation:policy_review", "observation:quarantine_read", "observation:quarantine_resolve", "observation:settings_manage",
  "allergy:read", "allergy:write",
  "medication:read", "medication:prescribe", "medication:review",
  "lab:read", "lab:order", "lab:critical_ack",
  "imaging:read", "imaging:order",
];
const CLINICAL_WARD_NURSE = [
  "patient:read", "patient:view", "patient:search", "facility:view",
  "encounter.read", "encounter.write", "bed:read", "adt:read",
  "triage:read", "triage:queue", "triage:prioritize",
  "note.read", "note.write",
  "observation.read", "observation.write", "observation:alert_read", "observation:alert_ack", "observation:alert_acknowledge", "observation:alert_act", "observation:alert_escalate",
  "allergy:read", "allergy:write",
  "medication:read", "medication:administer", "medication:check", "medication:witness", "medication:dose",
  "nursing_read", "nursing_write", "nursing_verify", "nursing_handover",
  "lab:read", "imaging:read",
];
const CLINICAL_WARD_MANAGER = [
  ...CLINICAL_WARD_NURSE,
  "bed:manage",
  "nursing_assignment:manage",
  "encounter.admission.approve",
  "encounter.transfer.accept",
  "encounter.discharge.authorize",
];
const CLINICAL_WARD_CLERK = [
  "patient:read", "patient:view", "patient:search", "patient:register", "patient:update", "facility:view",
  "encounter.read", "encounter.write", "bed:read", "adt:read", "adt:admit",
];
const CLINICAL_TRIAGE = [
  "patient:read", "patient:view", "patient:search", "patient:register", "facility:view",
  "encounter.read", "bed:read", "adt:read",
  "triage:read", "triage:intake", "triage:assess", "triage:reassess", "triage:handover", "triage:escalate", "triage:prioritize", "triage:queue", "triage:sign", "triage:receive",
  "observation.read", "observation.write", "observation:alert_read", "observation:alert_ack", "observation:alert_acknowledge", "observation:alert_act", "observation:alert_escalate",
  "allergy:read", "allergy:write",
];
const CLINICAL_LAB = [
  "patient:read", "patient:search",
  "lab:read", "lab:receive", "lab:result_enter", "lab:verify", "lab:critical_ack", "lab:config",
];
const CLINICAL_IMAGING = [
  "patient:read", "patient:search",
  "imaging:read", "imaging:schedule", "imaging:acquire", "imaging:report", "imaging:verify",
];
const CLINICAL_RECEPTION = [
  "patient:read", "patient:search", "patient:register", "patient:update", "patient:identity", "patient:merge",
  "encounter.read", "encounter.write", "bed:read", "adt:read", "adt:admit",
];
const CLINICAL_PHARMACY = [
  "patient:read", "patient:search", "allergy:read", "medication:read", "medication:review",
];

/** Demo only: the rights of an invented person, by service. */
function grantsForPersona(persona, roleId) {
  const baseOps = ["m29:display", "m37:inbox_read", "m37:acknowledge"];
  const baseHr = ["m24:attendance_self", "m24:roster_read"];

  const allServices = {
    clinical: [...CLINICAL_DOCTOR, "bed:manage"],
    scheduling: ["m02:read", "m02:write", "m02:checkin"],
    referrals: ["m16:read", "m16:write", "m16:handover"],
    pharmacy: ["pharmacy.read", "pharmacy.dispense", "pharmacy.verify", "pharmacy.stock", "medication:dispense"],
    operations: [
      ...baseOps,
      "m14:read", "m14:write", "m15:read", "m15:write", "m15:issue", "m15:screen",
      "m19:read", "m19:write", "m19:payment", "m19:refund", "m19:dispute",
      "m21:read", "m21:order", "m21:approve", "m21:match",
      "m22:read", "m22:write", "m22:adjust",
      "m23:read", "m23:write", "m23:return",
      "m25:read", "m25:write", "m27:read", "m27:intake", "m27:review",
      "m29:read", "m29:settings_manage", "m31:read", "m31:write",
      "m33:read", "m33:grant_review", "m36:read", "m37:queue_read",
      "m38:sync_read", "m38:sync_submit",
    ],
    insurance: ["m20:read", "m20:claim_submit", "m20:adjudicate", "m20:payer_manage"],
    hr: ["m24:read", "m24:write", "m24:leave_approve", "m24:roster_manage", "m24:attendance_review", "m24:comp_read", "m24:payroll_manage"],
    analytics: [
      "m28:read", "m28:dashboard", "m28:clinical_read", "m28:financial_read",
      "m28:report_run", "m28:export_request", "m28:export_approve", "m28:export_download",
      "m28:govern", "m28:source_manage", "m28:settings_manage", "m28:compute",
    ],
    reliability: ["m40:read", "m40:incident_manage", "m40:backup_verify"],
    fleet: ["m39:read", "m39:cell_manage"],
    audit: ["m34:read", "m34:export_request", "m34:hold_read", "m34:retention_request", "m34:activity_all"],
    specialty: ["m17:read", "m17:write"],
    nutrition: ["m26:read", "m26:delivery_read", "m26:order_prescribe"],
    portal: ["m18:read", "m18:support", "m18:patient_self"],
    privacy: ["m32:read", "m32:write"],
    content: ["m30:package", "m30:terminology", "m30:formulary_edit"],
    integrations: ["m35:read", "m35:write"],
    offline: ["m38:read", "m38:sync"],
    programmes: ["programmes:read", "programmes:write"],
  };

  if (persona === "patient") {
    return {
      clinical: [],
      portal: ["m18:patient_self", "m18:read"],
    };
  }

  if (persona === "clinician") {
    return {
      clinical: CLINICAL_DOCTOR,
      scheduling: ["m02:read", "m02:write"],
      referrals: ["m16:read", "m16:write", "m16:handover"],
      pharmacy: ["pharmacy.read"],
      operations: [...baseOps, "m14:read", "m14:write", "m15:read", "m31:read", "m37:queue_read"],
      content: ["m30:terminology"],
      specialty: ["m17:read", "m17:write"],
      hr: baseHr,
      analytics: ["m28:read"],
    };
  }

  if (persona === "triagenurse") {
    return {
      clinical: CLINICAL_TRIAGE,
      scheduling: ["m02:read", "m02:checkin"],
      operations: [...baseOps, "m25:read"],
      hr: baseHr,
    };
  }

  if (persona === "wardmanager") {
    return {
      clinical: CLINICAL_WARD_MANAGER,
      scheduling: ["m02:read"],
      referrals: ["m16:read"],
      operations: [...baseOps, "m15:read", "m15:issue", "m15:transfuse", "m25:read", "m31:read"],
      nutrition: ["m26:read", "m26:delivery_read"],
      hr: [...baseHr, "m24:roster_manage"],
    };
  }

  if (persona === "wardnurse" || persona === "marwitness" || persona === "transfusionnurse" || persona === "transfusionphysician") {
    return {
      clinical: CLINICAL_WARD_NURSE,
      scheduling: ["m02:read"],
      referrals: ["m16:read"],
      operations: [...baseOps, "m15:read", "m15:issue", "m15:transfuse", "m25:read", "m31:read"],
      nutrition: ["m26:read", "m26:delivery_read"],
      hr: baseHr,
    };
  }

  if (persona === "wardclerk") {
    return {
      clinical: CLINICAL_WARD_CLERK,
      scheduling: ["m02:read", "m02:write", "m02:checkin"],
      referrals: ["m16:read"],
      operations: [...baseOps, "m19:read", "m25:read", "m31:read"],
      insurance: ["m20:read"],
      hr: baseHr,
    };
  }

  if (persona === "pharmacist" || persona === "pharmtech" || persona === "pharmacychecker" || persona === "medauthorizer") {
    return {
      clinical: CLINICAL_PHARMACY,
      pharmacy: ["pharmacy.read", "pharmacy.dispense", "pharmacy.verify", "pharmacy.stock", "pharmacy.witness", "medication:dispense"],
      content: ["m30:package", "m30:terminology", "m30:formulary_edit"],
      operations: [...baseOps, "m22:read", "m22:write"],
      hr: baseHr,
    };
  }

  if (persona === "labtech" || persona === "labverifier" || persona === "labconfigmaker" || persona === "labconfigchecker") {
    return {
      clinical: CLINICAL_LAB,
      operations: [...baseOps],
      hr: baseHr,
    };
  }

  if (persona === "imagingtech" || persona === "imagingreporter" || persona === "imagingverifier") {
    return {
      clinical: CLINICAL_IMAGING,
      operations: [...baseOps],
      hr: baseHr,
    };
  }

  if (persona === "bloodtech" || persona === "bloodscreenreviewer") {
    return {
      clinical: ["patient:read", "patient:search", "lab:read"],
      operations: [...baseOps, "m15:read", "m15:write", "m15:screen", "m15:issue"],
      hr: baseHr,
    };
  }

  if (persona === "registrar" || persona === "identityadmin" || persona === "admissionapprover") {
    return {
      // The receptionist calls patients from Today's queue (4-reception.html): the queue commands need triage:queue on the server. The identity administrator and admission approver keep the plain reception set.
      clinical: persona === "registrar" ? [...CLINICAL_RECEPTION, "triage:read", "triage:queue"] : CLINICAL_RECEPTION,
      scheduling: ["m02:read", "m02:write", "m02:checkin"],
      operations: [...baseOps, "m19:read"],
      insurance: ["m20:read"],
      hr: baseHr,
    };
  }

  if (persona === "cashier") {
    return {
      clinical: ["patient:read", "patient:search"],
      operations: [...baseOps, "m19:read", "m19:payment", "m19:cashier_desk", "m19:shift_manage"],
      hr: baseHr,
    };
  }

  if (persona === "billing" || persona === "billingapprover") {
    return {
      clinical: ["patient:read", "patient:search"],
      operations: [
        ...baseOps,
        "m19:read", "m19:write", "m19:payment", "m19:refund", "m19:dispute",
        "m19:ledger", "m19:expense", "m19:reconcile",
        ...(persona === "billingapprover" ? ["m19:approve", "m19:config_approve"] : []),
        "m21:read", "m22:read",
      ],
      insurance: ["m20:read", "m20:claim_submit"],
      analytics: ["m28:read", "m28:financial_read", "m28:report_run"],
      hr: [...baseHr, "m24:read", "m24:comp_read"],
    };
  }

  if (persona === "payeradmin" || persona === "payeractivator" || persona === "claimsadjudicator" || persona === "adjudicationchecker") {
    return {
      clinical: ["patient:read", "patient:search"],
      operations: [...baseOps, "m19:read", "m19:write", "m19:dispute"],
      insurance: ["m20:read", "m20:claim_submit", "m20:adjudicate", "m20:payer_manage"],
      analytics: ["m28:read"],
      hr: baseHr,
    };
  }

  if (persona === "hrmanager" || persona === "hrofficer" || persona === "hrapprover" || persona === "rosterplanner" || persona === "rosterreviewer" || persona === "payrollofficer" || persona === "payrollapprover") {
    return {
      hr: ["m24:read", "m24:write", "m24:leave_approve", "m24:roster_manage", "m24:attendance_review", "m24:comp_read", "m24:payroll_manage"],
      operations: [...baseOps],
    };
  }

  if (persona === "procurement" || persona === "storekeeper" || persona === "facilities") {
    return {
      operations: [
        ...baseOps,
        "m21:read", "m21:order", "m21:approve", "m21:match",
        "m22:read", "m22:write", "m22:adjust",
        "m23:read", "m23:write", "m23:return",
      ],
      hr: baseHr,
    };
  }

  if (persona === "itadmin" || roleId === "hospital-director" || persona === "orgeditor" || persona === "orgreviewer" || persona === "reliabilityapprover") {
    return allServices;
  }

  // Fallback for specialised support/governance/programmes personas
  return {
    ...allServices,
    clinical: CLINICAL_RECEPTION,
  };
}

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

function signJwt(payload) {
  const {privateKey} = getState();
  const header = {alg: "RS256", typ: "JWT", kid: KEY_ID};
  const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = sign("RSA-SHA256", Buffer.from(body, "ascii"), privateKey).toString("base64url");
  return `${body}.${sig}`;
}

function actorUuidFor(roleId) {
  const hex = createHash("sha256").update(`medicuria-preview-actor:${roleId}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function getSyntheticDiscovery() {
  return {
    issuer: SYNTHETIC_ISSUER,
    authorization_endpoint: `${SYNTHETIC_ISSUER}/authorize`,
    token_endpoint: `${SYNTHETIC_ISSUER}/token`,
    jwks_uri: `${SYNTHETIC_ISSUER}/jwks`,
  };
}

export function getSyntheticJwks() {
  return getState().jwks;
}

export function issueSyntheticAuthCode({roleId, persona, clientId, redirectUri, codeChallenge}) {
  const state = getState();
  const code = randomBytes(24).toString("base64url");
  const entry = DEMO_ROLES.find((r) => r.id === roleId) ?? DEMO_ROLES.find((r) => r.persona === persona) ?? DEMO_ROLES[0];
  state.codes.set(code, {
    roleId: entry.id,
    persona: entry.persona,
    name: entry.en,
    clientId,
    redirectUri,
    codeChallenge,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return code;
}

function audienceToService(audience, env = process.env) {
  const map = {
    [env.MEDICURIA_ANALYTICS_OIDC_AUDIENCE || "medicuria-analytics"]: "analytics",
    [env.MEDICURIA_AUDIT_OIDC_AUDIENCE || "medicuria-audit"]: "audit",
    [env.MEDICURIA_CLINICAL_OIDC_AUDIENCE || "medicuria-clinical"]: "clinical",
    [env.MEDICURIA_CONTENT_OIDC_AUDIENCE || "medicuria-content"]: "content",
    [env.MEDICURIA_FLEET_OIDC_AUDIENCE || "medicuria-fleet"]: "fleet",
    [env.MEDICURIA_HR_OIDC_AUDIENCE || "medicuria-hr"]: "hr",
    [env.MEDICURIA_INSURANCE_OIDC_AUDIENCE || "medicuria-insurance"]: "insurance",
    [env.MEDICURIA_INTEGRATION_MANAGEMENT_OIDC_AUDIENCE || "medicuria-integrations"]: "integrations",
    [env.MEDICURIA_NUTRITION_OIDC_AUDIENCE || "medicuria-nutrition"]: "nutrition",
    [env.MEDICURIA_OFFLINE_OIDC_AUDIENCE || "medicuria-offline"]: "offline",
    [env.MEDICURIA_OPS_OIDC_AUDIENCE || "medicuria-operations"]: "operations",
    [env.MEDICURIA_PHARMACY_OIDC_AUDIENCE || "medicuria-pharmacy"]: "pharmacy",
    [env.MEDICURIA_PORTAL_OIDC_AUDIENCE || "medicuria-portal"]: "portal",
    [env.MEDICURIA_PRIVACY_OIDC_AUDIENCE || "medicuria-privacy"]: "privacy",
    [env.MEDICURIA_PROGRAMMES_OIDC_AUDIENCE || "medicuria-programmes"]: "programmes",
    [env.MEDICURIA_REFERRAL_OIDC_AUDIENCE || "medicuria-referrals"]: "referrals",
    [env.MEDICURIA_RELIABILITY_OIDC_AUDIENCE || "medicuria-reliability"]: "reliability",
    [env.MEDICURIA_SCHEDULING_OIDC_AUDIENCE || "medicuria-scheduling"]: "scheduling",
    [env.MEDICURIA_SPECIALTY_OIDC_AUDIENCE || "medicuria-specialty"]: "specialty",
  };
  return map[audience] ?? null;
}

export function decodeSyntheticToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/** Demo only: the token route of the invented sign-in service. */
export function handleSyntheticTokenPost(bodyText, env = process.env) {
  const params = new URLSearchParams(bodyText || "");
  const grantType = params.get("grant_type");
  const clientId = params.get("client_id");
  const clientSecret = params.get("client_secret");
  const expectedClientId = env.MEDICURIA_OPS_OIDC_CLIENT_ID;
  const expectedSecret = env.MEDICURIA_OPS_OIDC_CLIENT_SECRET;

  if (!clientId || clientId !== expectedClientId || (expectedSecret && clientSecret !== expectedSecret)) {
    return {status: 401, body: {error: "invalid_client"}};
  }

  const now = Math.floor(Date.now() / 1000);
  const lifetime = 900;
  const state = getState();

  if (grantType === "authorization_code") {
    const code = params.get("code") || "";
    const verifier = params.get("code_verifier") || "";
    const record = state.codes.get(code);
    state.codes.delete(code);
    if (!record || record.expiresAt < Date.now() || record.clientId !== clientId) {
      return {status: 400, body: {error: "invalid_grant"}};
    }
    const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
    if (challenge !== record.codeChallenge) {
      return {status: 400, body: {error: "invalid_grant"}};
    }
    const sub = actorUuidFor(record.roleId);
    const accessToken = signJwt({
      iss: SYNTHETIC_ISSUER,
      sub,
      aud: clientId,
      iat: now,
      exp: now + lifetime,
      auth_time: now,
      sid: randomBytes(16).toString("hex"),
      name: record.name,
      preferred_username: record.roleId,
      medicuria_persona: record.persona,
      medicuria_role: record.roleId,
      medicuria_cell: SYNTHETIC_CELL_ID,
      medicuria_tenant: SYNTHETIC_TENANT_ID,
      medicuria_facility: SYNTHETIC_FACILITY_ID,
      medicuria_grant_expires: now + lifetime,
    });
    return {
      status: 200,
      body: {
        token_type: "Bearer",
        access_token: accessToken,
        expires_in: lifetime,
      },
    };
  }

  // The next short token of a running session: same person, same sign-in, at most 12 hours after it (this preview has no hospital settings).
  if (grantType === "urn:medicuria:params:oauth:grant-type:session-renewal") {
    const token = params.get("subject_token") || "";
    const claims = verifiedClaims(token, {issuer: SYNTHETIC_ISSUER, audience: clientId, jwks: state.jwks});
    const end = Number(claims?.auth_time) + 12 * 3600;
    if (!claims || !(end > now)) {
      return {status: 400, body: {error: "invalid_grant"}};
    }
    const exp = Math.min(now + lifetime, end);
    return {status: 200, body: {token_type: "Bearer", expires_in: exp - now, access_token: signJwt({...claims, iat: now, exp, session_end: end, medicuria_grant_expires: exp})}};
  }

  if (grantType === "urn:ietf:params:oauth:grant-type:token-exchange") {
    const subjectToken = params.get("subject_token") || "";
    const audience = params.get("audience") || "";
    const claims = decodeSyntheticToken(subjectToken);
    if (!claims || claims.iss !== SYNTHETIC_ISSUER || !Number.isSafeInteger(claims.exp) || claims.exp <= now) {
      return {status: 401, body: {error: "invalid_token"}};
    }
    const service = audienceToService(audience, env);
    if (!service) {
      return {status: 400, body: {error: "invalid_target"}};
    }
    const personaGrants = grantsForPersona(claims.medicuria_persona, claims.medicuria_role);
    const perms = personaGrants[service];
    if (!Array.isArray(perms) || perms.length === 0) {
      return {status: 403, body: {error: "invalid_target"}};
    }
    const payload = {
      iss: SYNTHETIC_ISSUER,
      sub: claims.sub,
      aud: audience,
      iat: now,
      exp: now + lifetime,
      auth_time: claims.auth_time ?? now,
      name: claims.name,
      preferred_username: claims.preferred_username,
      medicuria_persona: claims.medicuria_persona,
      medicuria_role: claims.medicuria_role,
      medicuria_cell: SYNTHETIC_CELL_ID,
      medicuria_tenant: SYNTHETIC_TENANT_ID,
      medicuria_facility: SYNTHETIC_FACILITY_ID,
      medicuria_grant_expires: now + lifetime,
    };
    // Clinical-core resolves capabilities via /api/v1/security/session; other services carry medicuria_permissions in the token
    if (service !== "clinical") {
      payload.medicuria_permissions = perms;
    } else {
      payload.medicuria_clinical_caps = perms;
    }
    const token = signJwt(payload);
    return {
      status: 200,
      body: {
        token_type: "Bearer",
        issued_token_type: "urn:ietf:params:oauth:token-type:access_token",
        access_token: token,
        expires_in: lifetime,
      },
    };
  }

  return {status: 400, body: {error: "unsupported_grant_type"}};
}
