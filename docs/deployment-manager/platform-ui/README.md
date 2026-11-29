# Platform UI and persistent-save source audit

This audit is preparation for the user-requested platform cleanup after SEDM implementation. It changes no application or domain source. The inspected baseline is `215ba422aeb5a4d447d33738c3e06004d33f5bfd`.

`source-inventory.json` inventories 662 tracked JavaScript/TypeScript source files under `apps/web` and `packages`. TypeScript parsed them with zero diagnostics. The scan found 169 HTML forms, 120 source files containing editable controls, 53 browser-storage operations and 10 CSS review signals. Components that use editable fields and action buttons without an HTML form are included in `editableComponents`.

Run the audit from the repository root with the existing TypeScript dependency installed.

```sh
node docs/deployment-manager/platform-ui/audit-source.cjs
```

The inventory records exact source lines, submit handlers, same-file named function resolution, literal HTTP methods, candidate client calls/routes and draft/unsaved signals. It excludes test files and the separately owned SEDM application. It supports review prioritization and does not prove runtime persistence. Backend calls may depend on imported helpers, dynamic route construction and authorization that require further inspection.

`FINDINGS.json` records five prioritized findings with source evidence and required regression checks. The highest-impact findings concern note edits being replaced by a partial save or same-page context action. Existing record saving must be retained. Personnel/registration forms already have final saves, while their reviewed UI lacks interrupted unfinished-draft recovery.

The visual audit identifies a shared clinical workstation's second sidebar inside the outer persistent workforce shell, plus selected-marker and palette drift. No broad missing-screen claim follows from the canonical dispatcher's safe fallback. Its actual reachable routes and permissions must be resolved before implementation changes.

No browser, API, PostgreSQL, accessibility or clinical acceptance execution was performed in this audit. Preserving submitted data and recovering unfinished drafts are distinct requirements. Clinical or employee drafts require an approved server-side scoped lifecycle. Browser storage must remain restricted to explicitly approved nonclinical preferences or bounded handoff identifiers.

Executed validation consisted of the source scanner, JSON parsing and `git diff --check` for the audit files. Application fixes and their runtime verification remain assigned to the next coordinated implementation pass.
