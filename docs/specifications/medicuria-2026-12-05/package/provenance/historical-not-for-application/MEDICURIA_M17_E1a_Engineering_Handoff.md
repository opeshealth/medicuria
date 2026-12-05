# MEDICURIA M17 — E0/E1a engineering handoff

**Status:** Local review candidate. Not integrated, committed, deployed, clinically accepted or authorized for production.

Baseline: `5a454d1ac0ef5dc85980b9124b826138981d9a9a` ([source](https://github.com/opeshealth/medicuria/commit/5a454d1ac0ef5dc85980b9124b826138981d9a9a)). Use the existing `MEDICURIA_M17_Specialty_Framework_v1.0` and master design v2.4 as the design authority. This handoff adds the first engineering step; it does not replace the clinical specification.

## What this patch delivers

- One versioned build-time registry containing 20 package definitions: the eight installed legacy identities plus 12 reserved, not installed, candidates. Every package preserves its proposed stage IDs; the existing 261-screen canonical inventory is unchanged.
- Deterministic Java and TypeScript outputs containing only the eight currently supported codes. Existing `SpecialtyStore.PACKAGES` and BFF `PACKAGES` APIs are preserved. No behavioral change is intended.
- Strict JSON parser and compiler checks: no duplicate keys/codes, arbitrary properties, unreviewed code promotion, legacy ID reassignment or generated-source drift.
- Reusable generator tests; local Java registry smoke and exact-source BFF behavior parity checks.
- No database changes, new routes, production grant changes, module enablement, new processes, automatic clinical rules or unapproved specialty activation. The generator deliberately rejects a ninth installed definition. The release trust mechanism, clinical module gate and facility activation remain separate.

## Reproducible application

Extract the handoff outside the repository. These commands require a real, clean checkout and must not be forced on another commit. Reconcile newer work or overlapping files first. Start on a review branch, not main. Do not turn on GitHub Actions or deploy.

```bash
# From the extracted bundle directory, with a current local checkout:
python preflight.py /path/to/medicuria
# Only if preflight succeeds; run and record baseline regressions first.
cd /path/to/medicuria
git switch -c work/m17-e1a-registry
# Replace /path/to/handoff with the extracted directory.
git apply --check /path/to/handoff/MEDICURIA_M17_E1a_Registry.patch
git apply /path/to/handoff/MEDICURIA_M17_E1a_Registry.patch
python tools/m17_registry.py --check
python tests/test_m17_registry_e1a.py
git diff --check
```

Before accepting this change, read the pinned specialty-core `pom.xml`, repository test instructions and existing M17 test suites. Run the exact same baseline and post-change suites with the project's configured JDK 25, Maven dependencies, PostgreSQL 18.6, restrictive runtime role and synthetic environment. Verify original eight package identities, enrollment, follow-up, order/referral owner proofs, immutable assessments, write-fence guards, access denial and route parity. Check both languages and record exact commit, commands, environment, result and reviewer. Do not replace missing tests with success claims. If a test fails, fix or withdraw the patch; keep all existing clinical data and gates unchanged.

## Local test evidence

| Check | Result | Boundary |
|---|---:|---|
| Manifest/generator unit tests | 19/19 | Offline tests |
| Proxy policy equivalence | 221/221 assertions | Original TypeScript bytes verified to Git blob `3af68c1ceede9a5c5c5de853cbdd6c0a5644f99b`; compiled old and new policy locally |
| Java registry smoke | 14/14 assertions | Standalone generated class, JDK 21; not full Java 25 service |
| Patch fixture | Pass | Exact proxy source, Java hunk excerpt only, new files |

There is no full checkout or Maven/PostgreSQL runtime available in this environment; DNS prevents cloning. Exact full-checkout applicability and integration tests are open. The bundled `preflight.py` is a read-only precondition check, not a deploy tool. The Java modification is a context hunk checked on an excerpt fixture; the exact Git blob is pinned for the agent's full checkout. No repository write has occurred.

## E0/E1 completion gates

- **E0a source and overlap reconnaissance:** complete for inspected source and named M17 branches. Enumerated 542 branches and zero open PRs. Four M17-named branches are ancestors; one contains a unique historical docs-only commit. Arbitrary branch content still needs reconciliation if another agent identifies overlapping work.
- **E0b full baseline regression:** open. Snapshot only isolated synthetic data; preserve episode IDs, assessment content digests, pathways, approvals, follow-ups, order proofs, audit events and outbox before migration. Never dump patient data to a shared artifact.
- **E1a registry extraction:** candidate locally checked; full integration pending.
- **E1b signed package definitions and migration:** open. Verify installed package definitions and approved release digests using existing trust/commissioning paths. New additive migration after actual head; never edit V100–V103. Add definition foreign keys and revision pointers with bounded scope, owner proofs, immutable content, restricted roles, FORCE RLS and complete M39 fence coverage. Keep legacy constraints until equivalent safeguards and preservation evidence pass. Define safe rollback without erasing committed records. No candidate activation by changing a flag in the current manifest.
- **E1c API and record safety:** open. Versioned typed form envelopes, backend field validation, assignment- and record-level authorization, stable scoped idempotency keys retained for unknown command outcomes, reviewed package suspension, explicit revision migration, linked-record ownership and clinical sign-off. Reconcile Java, proxy, database, screen catalog and tests in one reviewed change; preserve all eight legacy routes and roles. No generic unchecked JSON writes or user-selected runtime scripts.
- **E2–E5:** implement new specialty UI and complex workflows after foundations pass, add the 36 proposed screen IDs only through approved scope change, verify performance and clinical acceptance. New specialties remain inactive; all 150 planned clinical/integration acceptance cases from v1.0 remain unexecuted here.

## Work assignment for the agent

Use the pinned registry patch as a starting point. Check latest main and ongoing assignments; do not reimplement existing specialty-core, routes or signed-owner correlations. Finish the exact-head E0 baseline first and verify E1a, then implement E1b and E1c against the approved framework. Report evidence for each requirement rather than mark the expansion complete from a successful compile. Stop at the clinical activation gate; keep real data and release gates disabled until independent approval.
