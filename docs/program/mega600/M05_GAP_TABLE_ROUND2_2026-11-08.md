# M05 clinical documentation - requirements-to-implementation gap table (Round 2)

Worker 5, main `ca59e1e`. Source of requirements: `registers/mega600/M05.json` (30 checkpoints), canonical screens M05-S01..S05 (`registers/canonical-screens.json`), Issue #183. Engineering evidence only; no clinical, security or operational acceptance is claimed.

Denominator: 13 verified_new / 15 partial / 2 unverified of 30 checkpoints, unchanged. This PR adds evidence to M05-24, M05-26 and M05-29 but does not honestly move any of them to verified because the production wiring they need does not exist.

## Screens (5)

| Screen | Requirement | Source | Test | Status |
|---|---|---|---|---|
| M05-S01 Clinical workspace | read summary | `LongitudinalReadWorkspace.tsx`, `longitudinal-cell.mjs` | `tests/longitudinal_read_integration.test.mjs` | read-only subset (merged); diagnoses/allergies/orders panels absent |
| M05-S02 Note editor | draft save, request review | `components/notes/NoteWorkbench.tsx`, `lib/longitudinal-note-commands.mjs`, `.../commands/route.ts` | `tests/m05_note_commands_web.test.mjs` (7) | NEW, fail-closed, not connected to a live cell |
| M05-S03 Diagnoses | add/correct/error | `DiagnosisWorkbench.tsx`, `DiagnosisHttpHandler` | `m05_diagnoses_web.test.mjs`, `DiagnosisHttpPgIntegrationTest` | merged (#170, #156) |
| M05-S04 Note signing review | ready/return/sign | `NoteWorkbench.tsx` | same | NEW, fail-closed |
| M05-S05 Signed note and amendments | linked amendment, co-sign, entered-in-error | `NoteWorkbench.tsx` | same | NEW, fail-closed |

## Backend and register checkpoints (what was audited)

| Req | Finding | Status |
|---|---|---|
| M05-05/12/15/16/20 note state machine, addenda, co-sign, closure | `NoteActions`, PG test `NoteDocumentationPgIntegrationTest` | verified (existing) |
| M05-14 diagnoses provenance | V025/R005 + `DiagnosisHttpHandler` | verified (existing) |
| M05-19 attachments | V045/R045 + `AttachmentAuthorityHttpHandler` (#186, #209) | partial: external scanner, object store, consent |
| M05-13 signing authority | V046 + `ProfessionalAuthorityJdbc`; gate not called by `NoteActions` | partial: needs hospital privilege codes and handler wiring |
| M05-24/29 HTTP boundary tests in CI | The 8 `LongitudinalHttpBoundaryTest` batches already run in `tools/check_longitudinal.sh` (added by M04), so Issue #183 blocker 2 is partly stale. No note-level negative tests existed. NEW `LongitudinalNoteHttpTest`: 5 scenarios, 42 checks (lifecycle and amendment lineage; wrong role, self-review, missing capability; forged scope headers and inputs; IDOR across patient and encounter; replay and same-revision race), run by the same script | evidence added; still synthetic OIDC and in-memory store |
| M05-25 OpenAPI parity | `medicuria-m040506-restricted-v1.json`, `test_m040506_route_parity.py` | existing |
| M05-26 screen wiring | S02/S04/S05 routed (above) | partial: no live cell |
| M05-04/06 production OIDC to TrustedAccessContext, DB role, evidence producer (Issue #183 blocker 1) | No composition root exists on main or in any open PR (zero open PRs at start); `LongitudinalClinicalWiring.jdbcHandler` still takes caller-supplied admission, evidence and keys | BLOCKED on owner, P03 identity and KMS decision; not invented here |
| M05-10/21 consent, redaction, privacy-safe search | note text is envelope-encrypted inside the aggregate; search over it is a design decision | blocked, decision needed |
| M05-11 note types, M05-17 validated observation refs, M05-23 cursor note list | note-index is already cursor-paged; note types and observation refs need aggregate changes behind the unwired adapter | deferred |
| M05-18/22/27/30 template XSS review, printables, mobile/a11y browser check, CI matrix | not run (no browser run of the new screen; `tests/real_clinical_screen_browser.mjs` labels kept compatible but not executed) | unverified |

## Decisions needed (not code)
1. Owner for the LongitudinalHttpHandler production composition root (OIDC to TrustedAccessContext, restricted-role DataSource, key resolver, evidence source). Until then the new BFF returns 503 `cell_not_integrated`.
2. Hospital-supplied signing-privilege vocabulary and credentialing feed before `SigningAuthorityGate` is called from `NoteActions`.
3. Search/redaction design for encrypted note text and the M32 consent semantics.
