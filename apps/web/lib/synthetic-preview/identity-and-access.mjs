/**
 * Stateful in-process M33 (Access & Identity Administration) service for synthetic preview ONLY.
 * Invoked exclusively when syntheticInProcessEnabled() is true and no admin Postgres pool is configured.
 * Production routes remain strictly fail-closed (503) without MEDICURIA_IDENTITY_ADMIN_DATABASE_URL.
 */

function nowIso(offsetMin = 0) {
  return new Date(Date.now() + offsetMin * 60_000).toISOString();
}

function getM33State() {
  const g = globalThis;
  if (!g.__medicuriaSyntheticM33) {
    g.__medicuriaSyntheticM33 = {
      requests: [
        {
          requestId: "33000001-3300-4300-8300-000000000001",
          actorId: "99999999-9999-4999-8999-999999999912",
          actorName: "Dr. Jean-Paul Kamga",
          permissions: ["m14:read", "m14:write", "medication:prescribe"],
          status: "PENDING",
          shiftFrom: nowIso(-60),
          shiftUntil: nowIso(480),
          validUntil: nowIso(1440 * 30),
          requestedBy: "99999999-9999-4999-8999-999999999905",
          requestedAt: nowIso(-45),
        },
        {
          requestId: "33000002-3300-4300-8300-000000000001",
          actorId: "99999999-9999-4999-8999-999999999915",
          actorName: "Claire Ngo-Bikoi, RN",
          permissions: ["m09:administer", "m10:write", "bed:manage"],
          status: "APPROVED",
          shiftFrom: nowIso(-240),
          shiftUntil: nowIso(240),
          validUntil: nowIso(1440 * 90),
          requestedBy: "99999999-9999-4999-8999-999999999905",
          requestedAt: nowIso(-300),
          decidedBy: "99999999-9999-4999-8999-999999999901",
          decidedAt: nowIso(-250),
        },
      ],
      grants: [
        {
          grantId: "33100001-3300-4300-8300-000000000001",
          actorId: "99999999-9999-4999-8999-999999999901",
          actorName: "Dr. M. Ndiaye",
          permissions: ["patient:read", "encounter.write", "medication:prescribe", "note.sign"],
          status: "ACTIVE",
          validUntil: nowIso(1440 * 180),
        },
        {
          grantId: "33100002-3300-4300-8300-000000000001",
          actorId: "99999999-9999-4999-8999-999999999915",
          actorName: "Claire Ngo-Bikoi, RN",
          permissions: ["patient:read", "nursing_write", "medication:administer", "bed:manage"],
          status: "ACTIVE",
          validUntil: nowIso(1440 * 90),
        },
      ],
      profiles: [
        {
          code: "ATTENDING_PHYSICIAN",
          version: 2,
          category: "CLINICAL",
          nameEn: "Attending Physician",
          nameFr: "Médecin titulaire",
          audiences: ["clinical", "pharmacy"],
          permissions: ["patient:read", "encounter.write", "note.sign", "medication:prescribe", "lab:order", "imaging:order"],
          active: true,
        },
        {
          code: "WARD_NURSE",
          version: 1,
          category: "CLINICAL",
          nameEn: "Ward Nurse",
          nameFr: "Infirmier(ère) de service",
          audiences: ["clinical"],
          permissions: ["patient:read", "observation.write", "nursing_write", "medication:administer"],
          active: true,
        },
        {
          code: "HOSPITAL_BILLING_OFFICER",
          version: 1,
          category: "OPERATIONS",
          nameEn: "Hospital Billing Officer",
          nameFr: "Agent de facturation",
          audiences: ["operations"],
          permissions: ["m19:read", "m19:write", "m19:payment"],
          active: true,
        },
      ],
      accounts: [
        {
          accountId: "33200001-3300-4300-8300-000000000001",
          subjectId: "99999999-9999-4999-8999-999999999901",
          organization: "Medicuria Teaching Hospital — Douala",
          evidenceRef: "ONMC-4421-2026",
          contactRef: "m.ndiaye@medicuria.test",
          employmentRef: "HR-EMP-2021-014",
          roles: ["attending_physician"],
          status: "ACTIVE",
          expiresAt: nowIso(1440 * 365),
        },
        {
          accountId: "33200002-3300-4300-8300-000000000001",
          subjectId: "99999999-9999-4999-8999-999999999919",
          organization: "Medicuria Teaching Hospital — Douala",
          evidenceRef: "ONMC-7782-2026",
          contactRef: "s.fotso@medicuria.test",
          employmentRef: "HR-EMP-2026-108",
          roles: ["locum_clinician"],
          status: "PENDING_VERIFICATION",
          expiresAt: nowIso(1440 * 180),
        },
      ],
      privileges: [
        {
          privilegeId: "33300001-3300-4300-8300-000000000001",
          subjectId: "99999999-9999-4999-8999-999999999901",
          procedureCode: "general_surgery.laparoscopy",
          credentialRef: "BOARD-SURG-2024-88",
          evidenceRef: "CRED-COMMITTEE-2026-04",
          status: "APPROVED",
          validFrom: nowIso(-1440 * 30),
          validUntil: nowIso(1440 * 335),
        },
      ],
      sessions: [
        {
          sessionId: "33400001-3300-4300-8300-000000000001",
          subjectId: "99999999-9999-4999-8999-999999999901",
          workstation: "WARD-3A-TERM-02",
          startedAt: nowIso(-90),
          lastActiveAt: nowIso(-2),
          status: "ACTIVE",
        },
      ],
      breakGlass: [
        {
          grantId: "33500001-3300-4300-8300-000000000001",
          actorId: "99999999-9999-4999-8999-999999999912",
          permissions: ["patient:read", "note.read", "allergy:read"],
          reason: "Unconscious emergency trauma transfer requiring immediate allergy and anticoagulation check.",
          resourceRef: "PAT-2026-00412",
          status: "REVIEW_PENDING",
          requestedAt: nowIso(-35),
          expiresAt: nowIso(85),
        },
      ],
      audit: [
        {
          eventId: "33600001-3300-4300-8300-000000000001",
          action: "GRANT_APPROVED",
          actorId: "99999999-9999-4999-8999-999999999901",
          targetRef: "33000002-3300-4300-8300-000000000001",
          at: nowIso(-250),
        },
        {
          eventId: "33600002-3300-4300-8300-000000000001",
          action: "BREAK_GLASS_INVOKED",
          actorId: "99999999-9999-4999-8999-999999999912",
          targetRef: "33500001-3300-4300-8300-000000000001",
          at: nowIso(-35),
        },
      ],
    };
  }
  return g.__medicuriaSyntheticM33;
}

export function syntheticGrantAdminService() {
  const st = getM33State();
  return {
    // Preview only (never on a live system): this in-memory service has no authority table,
    // and already lets the preview user do every write below.
    async canRead() { return true; },
    async listRequests(_id, {status} = {}) {
      return status ? st.requests.filter((r) => r.status === status) : st.requests;
    },
    async listGrants() { return st.grants; },
    async listProfiles() { return st.profiles; },
    async listRights() { return [...new Set(st.profiles.flatMap((p) => p.permissions))].sort(); },
    async listAudit() { return st.audit; },
    async submit(identity, req) {
      const created = {
        ...req,
        status: "PENDING",
        requestedBy: identity.adminId,
        requestedAt: nowIso(0),
      };
      st.requests.unshift(created);
      return created;
    },
    async decide(identity, requestId, approve) {
      const found = st.requests.find((r) => r.requestId === requestId);
      if (found) {
        found.status = approve ? "APPROVED" : "REJECTED";
        found.decidedBy = identity.adminId;
        found.decidedAt = nowIso(0);
      }
      return found || {requestId, status: approve ? "APPROVED" : "REJECTED"};
    },
    async saveProfile(_id, profile) {
      const idx = st.profiles.findIndex((p) => p.code === profile.code);
      const saved = {...profile, version: (profile.expectedVersion || 0) + 1};
      if (idx >= 0) st.profiles[idx] = saved; else st.profiles.unshift(saved);
      return saved;
    },
    async installProfiles() { return {installed: st.profiles.length, items: st.profiles}; },
    async revoke(_id, actorId, reason) {
      for (const g of st.grants) if (g.actorId === actorId) g.status = "REVOKED";
      return {actorId, revoked: true, reason};
    },
  };
}

export function syntheticScreensService() {
  const st = getM33State();
  return {
    // Preview only (never on a live system): this in-memory service has no authority tables,
    // and already lets the preview user do every action below.
    async screensAuthority() { return ["ONBOARD", "VERIFY", "PRIV_REQUEST", "PRIV_APPROVE", "SESSION_REVOKE"]; },
    async breakGlassAuthority() { return ["REQUEST", "REVIEW"]; },
    async listAccounts() { return st.accounts; },
    async listPrivileges() { return st.privileges; },
    async listSessions() { return st.sessions; },
    async listAudit() { return st.audit; },
    async listBreakGlass() { return st.breakGlass; },
    async listBgEligible() { return ["patient:read", "note.read", "allergy:read", "medication:read", "lab:read"]; },
    async listProcedures() {
      return [
        {code: "general_surgery.laparoscopy", nameEn: "Laparoscopic Surgery", nameFr: "Chirurgie laparoscopique"},
        {code: "anesthesia.general", nameEn: "General Anesthesia", nameFr: "Anesthésie générale"},
        {code: "obstetrics.cesarean", nameEn: "Cesarean Section", nameFr: "Césarienne"},
      ];
    },
    async listRoles() { return st.profiles.map((p) => ({code: p.code.toLowerCase(), nameEn: p.nameEn, nameFr: p.nameFr})); },
    async readBreakGlassAudit() { return {items: st.audit.filter((a) => a.action.includes("BREAK_GLASS")), total: st.breakGlass.length}; },
    async submitAccount(_id, acct) {
      const created = {...acct, status: "PENDING_VERIFICATION"};
      st.accounts.unshift(created);
      return created;
    },
    async verifyAccount(_id, accountId, approve) {
      const found = st.accounts.find((a) => a.accountId === accountId);
      if (found) found.status = approve ? "ACTIVE" : "REJECTED";
      return found || {accountId, status: approve ? "ACTIVE" : "REJECTED"};
    },
    async requestPrivilege(_id, priv) {
      const created = {...priv, status: "PENDING"};
      st.privileges.unshift(created);
      return created;
    },
    async decidePrivilege(_id, privilegeId, approve, note) {
      const found = st.privileges.find((p) => p.privilegeId === privilegeId);
      if (found) { found.status = approve ? "APPROVED" : "REJECTED"; found.note = note; }
      return found || {privilegeId, status: approve ? "APPROVED" : "REJECTED"};
    },
    async requestBreakGlass(identity, bg) {
      const created = {...bg, actorId: identity.adminId, status: "REVIEW_PENDING", requestedAt: nowIso(0), expiresAt: nowIso(120)};
      st.breakGlass.unshift(created);
      return created;
    },
    async reviewBreakGlass(_id, grantId, decision, note) {
      const found = st.breakGlass.find((b) => b.grantId === grantId);
      if (found) { found.status = decision || "REVIEWED"; found.reviewNote = note; }
      return found || {grantId, status: decision || "REVIEWED"};
    },
    async revokeSession(_id, sessionId) {
      const found = st.sessions.find((s) => s.sessionId === sessionId);
      if (found) found.status = "REVOKED";
      return found || {sessionId, status: "REVOKED"};
    },
  };
}
