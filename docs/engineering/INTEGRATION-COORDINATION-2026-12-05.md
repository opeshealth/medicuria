# MEDICURIA integration coordination

The canonical repository is opeshealth/medicuria. MEDICURIA is the existing standalone on-premises integrated hospital information system, formerly SYNQORIA.

## Concurrent engineering
- Inspect current main, open pull requests, existing implementations and module acceptance criteria before changing code.
- Do not duplicate or replace working modules. Preserve existing work and use separate scoped branches for concurrent changes.
- Fable retains its ongoing module gap audit; avoid overlapping module modifications until ownership is reconciled.
- UI/UX work must inventory routes, components and design tokens before changes; enforce responsive layouts, accessible contrast, consistent controls, no decorative glow, and clinically meaningful semantic colors.
- Require regression tests, authorization checks, auditability, offline and recovery testing where applicable, and traceable acceptance evidence before declaring readiness.
- No patient data, credentials or secrets may be committed to this public repository.
- Clinical content and workflows require authorized clinical review before live use. Do not claim production certification solely from code presence or passing CI.
- Submit scoped changes with evidence and reconcile against current main before merging.
