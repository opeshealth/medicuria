# M17 E1b2 — signed package review staging (candidate)

This batch is **review-only**. The 20 drafts are not installed schema definitions; their 381 fields are not approved for clinical capture. The eight legacy codes and V104 revision-one compatibility contract remain unchanged. There are no additional services, routes, new database tables, credentials, automatic migrations or activation privileges in E1b2. The proposed twelve specialties stay outside the Java/TypeScript installed allowlists and the original DB constraints.

## Exact artifact contract

- `registers/m17-package-drafts-v1/index.json` enumerates 20 immutable review draft artifacts. Eight existing packages have proposed revision 2 with exact V104 predecessor SHA-256; the twelve reserved packages have proposed revision 1 and empty predecessor. These are **design revision proposals**, not live upgrade instructions. The first release generation pins the master M17 v1.0 JSON and E1a registry hashes.
- Each file contains the package and three stage IDs, bilingual labels, stable field groups, control types, multiplicities and proposed owner modules. There is no executable script, clinical rule, clinical default, value-entry authority, key or patient data. Three `unbound` fields remain unavailable. Authority for clinical content, unit, requiredness, validation and action binding is not supplied by the draft.
- The offline distribution uses the existing SEDM `deployment.medicuria.io/release-v1` envelope. The only artifact is `m17-package-definition.json`, copied byte-for-byte from one indexed draft, with `executable:false`. The release label is the index's `release`. The manifest signature is detached base64 Ed25519 over the exact manifest UTF-8 bytes, using the already-authorized release distribution key, not a key supplied by the package. The verifier authenticates the manifest and pins the entire artifact digest; a newly signed but modified draft is rejected. This is an intentionally fixed first reviewed-artifact set, not yet the general schema compiler.
- The verifier's `--trust-key` must reference the operator's separately provisioned SEDM release trust public key (PKIX PEM); `--trust-sha256` is the separately approved SHA-256 of the PKIX DER bytes. Do not compute the trusted fingerprint from an untrusted bundle or trust a key because a receipt claims it. The SEDM trust custody, key rotation and revocation authority is external to this command. An operator-supplied test key establishes only synthetic signature verification. No implicit trust roots or private-key handling are provided.

## Execution, isolated review only

First apply the cumulative patch on a review branch after exact-head preflight and perform E0/E1a/E1b verification. For this batch:

```bash
python tools/m17_commissioning.py --check --spec /approved/MEDICURIA_M17_Specialty_Framework_v1.0.json
MEDICURIA_M17_DESIGN_SPEC=/approved/MEDICURIA_M17_Specialty_Framework_v1.0.json python tests/test_m17_commissioning_e1b2.py
cd tools/deployment-manager
# Use the repository-approved Go toolchain and existing dependency controls.
go test -race ./cmd/m17-package-review
go build -trimpath -o /approved/bin/m17-package-review ./cmd/m17-package-review
```

Use the existing release authority and SEDM offline package build/import workflow in `docs/deployment-manager/README.md`. Prepare a directory containing only the selected non-executable definition under the fixed artifact name; the signing authority builds a bundle with the exact index release label. SEDM imports it to a fresh restricted directory. The resulting directory must contain exactly the two standard manifest files and the one draft definition. The new command re-verifies these exact file snapshots; it does not extract archives itself.

```bash
/approved/bin/m17-package-review --input /approved/review-import \
  --trust-key /approved/sedm-state/release-trust.pub \
  --trust-sha256 "$APPROVED_RELEASE_KEY_DER_SHA256"
```

Optional local staging adds `--stage /approved/private-m17-review`. The stage directory must already exist, be operator-owned, mode 0700, on a qualified local Linux filesystem, with trusted parent directories, disjoint from input and trust files. Do not allow untrusted local writers. The command refuses symlink paths, extra input files, unrecognized manifest properties, duplicate keys, non-regular/oversize files, invalid signatures or pins, wrong release identity and changed draft bytes. It never follows a path supplied inside the manifest. Linux staging writes a 0600 deterministic evidence file using temporary write, fsync, atomic no-overwrite hard link and directory fsync. Same exact bytes yield `REPLAY`; conflicts refuse. If durability is unknown after link publication, retry with the same bytes and reverify. A crash can leave a private temporary file; do not confuse it with a committed `.review.json` receipt. The command does not clean unrecognized files, certify NFS/SMB behavior or replace SEDM operation state. Staging is not supported on Windows in this batch; read-only Windows verification needs platform qualification. No patient records are read or written.

All receipts state `SIGNATURE_VERIFIED_REVIEW_ONLY`, `clinicalApproval=NOT_GRANTED`, `activation=DENIED`. They preserve the exact signed envelope, signature file and artifact bytes (base64) for later verification. The receipt status is not itself trusted as proof: the eventual installer must re-verify those bytes against current independently authorized trust. Receipt replay protection applies only to the local review directory; it is not a distributed commissioning ledger or rollback defense for installed packages.

## Real installation remains blocked — explicit next contract

1. **E0/E1b PostgreSQL evidence:** verify V104 on populated disposable PostgreSQL 18.6; qualify restore and M39 fences; rerun actual Java25/Maven suite. Capture actual migrations/checksums and exact-head evidence. No destructive downgrade of committed clinical records.
2. **M30 approval:** submit the exact future executable definition digest, schema/owner bindings, validation fixtures, clinical risks, dependencies and version. Use the existing M30 governance submission, independent reviewer/competency, current digest-bound approval, expiry/revocation and activation policy. A release signature, an old legacy approval, or a local receipt cannot substitute for clinical and policy acceptance. Existing Issue #71 gate stays closed until authorized. A design-only draft is never eligible for installation even with a signature.
3. **Authoritative installation operation:** implement the installer as a reviewed M17 service/SEDM integration, not ad-hoc SQL from the UI. Use approved authenticated installation scope, independent operation-bound approval, exact current trust/key status, fixed target cell/facility, current release/version and predecessor digest, immutable manifest, exact schema hash and approved evidence references. Enforce per-facility eligible roles and check freshness before commit; fail closed on M30/source outage, stale reviewer competency or revoked signature authority. No public API yet proposed as existing.
4. **Database version evolution:** a future additive migration must replace only the explicit legacy-only constraints after approved installed registry design; preserve V100–V104 unchanged, existing episode pins and append-only data. Use scoped immutable versioned definitions and facility activation, atomic compare-and-set on predecessor, monotonic sequence, idempotent command result, audited rejection/activation, M39 write fence and backup/restore inclusion. Ensure activation is independent of staging/install and cannot be granted by simply changing an allowlist. No implicit replay of older definition revision. Previous narrative records remain narrative; new structured records reference their exact approved schema. Separate retirement/suspension from historical rendering. No silent clinical conversion or rollback by deletion.
5. **E1c typed engine and package contracts:** add field-level type/owner validation, record- and package-level authorization, stable retry keys, patient/episode context, result-link evidence, conflict/unknown outcomes, lifecycle guard and negative tests. Provide only approved, declarative widgets; prohibited embedded code. Resolve general immunization and infectious-disease reporting owner decisions. Maintain lazy loading and no new always-on specialty process.
6. **Commissioning acceptance:** signed bundle tamper, untrusted/expired/revoked authority, duplicate/replay, rollback, concurrent version install, wrong scope, stale policy, partial failure, interrupted backup/restore, old-client compatibility, cross-cell access, no unauthorized activation, and independent clinical review. Until evidence passes, keep all twelve new specialties uninstalled and new revision-two schemas unavailable.

E1b2 is an engineering candidate for authenticated review staging; production commissioning and clinical activation are deliberately not implemented by this command.
