# M04 production wiring: what is built, and the exact remaining blocker (Round 2)

Worker 4, base origin/main ca59e1e. Engineering evidence only.

## Built (this PR)
`PersistenceStateLoader` (clinical-core, facility package) is the production `EncounterAdmissionGateway.StateLoader` for issue #224 item 2. It reads through `ClinicalCaseCore.Persistence` (`LongitudinalJdbcPersistence`, restricted role, FORCE RLS), so the exact scope, AES-GCM envelope binding, digest and audit/receipt/outbox chain verification are the existing, unchanged checks. No row -> empty; key, integrity or DB failure -> exception -> guard refuses `unavailable`. Tests: `PersistenceStateLoaderPgIntegrationTest` (3) on real PostgreSQL: real aggregate projects to AdmissionFacts, cross tenant/facility/patient/encounter scope is empty, wrong key fails, tampered audit evidence fails.

## Not built: the composition root (#224 item 1, #183, #217) - exact blockers
A root cannot be assembled without inventing security-critical inputs that do not exist in the repo:
1. `TrustedSessionAdmission.IdentityVerifier`: the repo has OIDC primitives (`OidcRs256Primitive`, `OidcPinnedKeyset`, fences) but no verifier that fetches/pins the deployer IdP JWKS and returns `VerifiedIdentity`; issuer, audience and key pins are deployment secrets/configuration.
2. `LongitudinalEnvelopeCrypto.KeyResolver`: needs tenant key custody (KMS/HSM). An environment-variable key would weaken the design; none is provided.
3. `PrivilegeSource` (roster/shift/capabilities incl. `adt:outcome:confirm-death` as a separate grant): no roster store exists in clinical-core.
4. `ClinicalEvidenceSource` (consent / purpose of use, M32): no implementation.
5. Queryable encounter index (#224 item 4) is a design decision (plaintext metadata next to an encrypted aggregate, written in the same transaction); not added without that approval, so M04-S01 stays unconnected.
Once 1-4 are supplied by the integration lead, the remaining wiring is: `new GatedPlacementGuard(new CaseStateGateway(new PersistenceStateLoader(persistence)), clock)` into the 4-arg `BedOccupancyHttpHandler` and the same gateway into `AdtWorkflowHttpHandler`.
