# Pages 9 and 10: sources

> **Before a reprint, check every claim again.** Written in December 2026. Some sources named here were removed since: the first specification (`docs/authority/`), `docs/program/STATUS.md`, `docs/certification/STANDARDS_MAP.md`, `docs/deployment-manager/USER_SPECIFICATION.md` and the old laboratory, theatre and blood bank workbenches. A count of screens from the first specification must not be used.

Folder is still `p07-08`. The pages were renumbered: getting started is now folio 9, the back cover is folio 10. Files: `index.en.html`, `index.fr.html` (two pages each). Facts are also cited in HTML comments next to the text. Paths are relative to the repository root.

## Page 9: Getting started

| Claim on the page | Source |
| --- | --- |
| Runs on the hospital's own servers; installs in approved steps | `README.md` (on-premises hospital information system); `docs/deployment-manager/README.md` ("one standalone hospital installation", approval section) |
| Deployment Manager is a local tool with a command line (`medicuriactl`) and a browser console | `docs/deployment-manager/README.md` |
| Console has twenty installation stages | `docs/deployment-manager/README.md`; `apps/deployment-manager/README.md` ("exposes all 20 requested stages") |
| Console is in English and French | `apps/deployment-manager/src/i18n.ts` (`en` and `fr` dictionaries) |
| Illustration stage names, "Production acceptance", "Production authorization pending", and their French forms ("Bienvenue", "Découverte matérielle", "Prérequis système", "Informations hospitalières", "Acceptation de production", "Autorisation de production en attente") | `apps/deployment-manager/src/i18n.ts` (keys `welcome`, `discovery`, `preflight`, `hospital`, `production`, `restricted`, `title`). The window layout and the highlighted current stage are invented and labelled "Illustration with synthetic data" |
| "Lab evaluation"; build and run in a lab | `README.md` "What can I run?" (Enterprise Deployment Manager row); `deploy/README.md` ("available for engineering evaluation") |
| Step Try it: demo with a synthetic role | `README.md`; `deploy/README.md` ("choose a synthetic role"); `deploy/synthetic/PERSONAS.md` |
| Step Check the site: inventory and preflight, hardware only read | `docs/deployment-manager/README.md` (`inventory`, `preflight`); `docs/deployment-manager/operations/HARDWARE.md` (GET only, no RAID/firmware action); `operations/PROVISIONING.md` |
| Step Plan: versioned specification, saved plan changes nothing | `docs/deployment-manager/README.md` ("`--dry-run` ... saved plan"); `apps/deployment-manager/src/i18n.ts` ("A plan does not authorize host changes"); `tools/deployment-manager/schemas/medicuria-deployment-schema.json` |
| Step Approve: second, named person signs for that exact plan | `docs/deployment-manager/README.md` "Approval and trust" (the earlier "expires within one hour" wording was removed for space; the fact is in the same section) |
| Step Install: fixed steps, checkpoints, explicit authorisation for server changes | `docs/deployment-manager/README.md` ("fixed Helm/kubectl installation steps", `--authorize-host-changes`, "chained checkpoint records") |
| Step Verify: services, synthetic workflow; modules awaiting clinical review stay off until authorised | `apps/deployment-manager/src/i18n.ts` (`health`, `synthetic`); `deploy/production/REQUIRED_INPUTS.md` (`gatedModules.<Mxx>`: enabled plus a written authorization reference from Issue #71 review); `AGENTS.md` |
| Signed offline package: the manager checks the signature and every file before unpacking | `docs/deployment-manager/README.md` "Offline packages" |
| A signature shows authenticity, not authorisation for hospital use | `docs/deployment-manager/README.md` ("Package signatures establish artifact authenticity and integrity. Hospital production authorization follows its separate acceptance process.") |
| The full payload is still being assembled | `docs/deployment-manager/README.md` ("complete approved OS/Kubernetes/image/provider payload remains pending"); `docs/deployment-manager/releases/README.md` "Incomplete distribution requirements" |
| Servers: Ubuntu Server 24.04 LTS x86-64 | `docs/deployment-manager/operations/PROVISIONING.md` (engineering candidate) |
| No minimum size published; an inventory does not prove capacity | Absence in `deploy/` and `docs/deployment-manager/`; `operations/HARDWARE.md` ("Inventory is separate from clinical workload capacity testing"); `apps/deployment-manager/src/i18n.ts` (`discoveryHelp`) |
| Kubernetes 1.29 or newer; PostgreSQL 18.6 over verified TLS | `deploy/production/REQUIRED_INPUTS.md` "Platform", "Database" |
| Sign-in: own OpenID Connect service over HTTPS | `deploy/production/REQUIRED_INPUTS.md` "Identity and governance" |
| Keys, TLS certificate, DNS names | `deploy/production/REQUIRED_INPUTS.md` ("Key custody", `web.host`, edge certificate secrets) |
| Backup destination and rehearsed restore | `deploy/production/BACKUP_RESTORE_RUNBOOK.md`; `docs/program/STATUS.md` (facility must demonstrate backup restoration) |
| People: facility settings, named installer, separate approver | `deploy/production/REQUIRED_INPUTS.md` (`cell.*`); `docs/deployment-manager/README.md` (independent approving actor) |
| Training: practise on the demo with synthetic roles; no fixed programme published | `deploy/synthetic/PERSONAS.md`. **No training programme is documented in the repository**, so the page says so |
| Support: status and diagnostics from the command line, a sanitised support file, written guides | `docs/deployment-manager/README.md` (`diagnostics`, `status`, `support bundle --output sanitized-support.json`; guides in adjacent subdirectories) |
| Footer line: hospital production use not yet released | `README.md` "What can I run?"; `registers/acceptance/platform.json` (`hospitalProductionRelease: DENIED`) |

## Page 10: Back cover

| Claim on the page | Source |
| --- | --- |
| Tagline "Africa medical intelligence synchronized" | `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md`; `README.md` |
| French tagline "L'intelligence médicale africaine synchronisée" | `apps/web/app/login/page.tsx` (`fr.tagline`) |
| Website `medicuria.com` only | `README.md`; `docs/brand/README.md` has no contact data |
| The demo: English and French workspaces, synthetic records, desktop computer; available to evaluate | `README.md` "What can I run?" row 1 |
| The installation manager: build and run in a lab to inventory a site, save an installation plan, verify signed offline packages; available to evaluate | `README.md` "What can I run?" row 2 |
| Hospital production: not released; independent engineering acceptance not complete for any of the 40 modules; each hospital finishes identity, installation, recovery and clinical acceptance | `README.md` row 3 ("Release denied ... 0 of 40 modules ... remain open"); `registers/acceptance/platform.json`; `docs/program/STATUS.md` |
| "Status as published in the project README, 29 November 2026" | `README.md` table header ("As of 29 November 2026"). The date is the README's; refresh before print if the table changes |
| 40 modules | `registers/canonical-modules.json`; `registers/acceptance/platform.json` |
| Seal is decorative (`alt=""`, `aria-hidden`) | `docs/brand/README.md` |

## Not verified or judgement calls

- Training and support: no programme, contact, service level or remote support is documented. The pages name only what exists. Remote support is a specification requirement in `docs/deployment-manager/USER_SPECIFICATION.md`, not a claim.
- Staged rollout: only staged installation and gated modules are documented. No ward-by-ward method is claimed.
- The Deployment Manager is lab evaluation only: `docs/deployment-manager/README.md` lists clean-server installation, the complete offline payload, administrator federation, failover and commissioning as open.
- The README status table is dated 29 November 2026 and may be older than the current repository state.
- The Deployment Manager illustration is a flat redraw, not a screenshot.
- Copy was trimmed for the larger type (11 pt body): the one-hour approval expiry, the "interrupted installation can resume" line, the OS/Kubernetes naming in the offline note, the clinical-rules and labour-rules detail, and the "refuses unsafe paths" sentence are no longer on the page. The facts remain true and sourced above.

## Checks run (headless Chrome, EN and FR)

- No overflow on either page in either language; text edges 10 mm from the trim; page 9 content ends at 267 mm (EN) and 272 mm (FR), the folio starts at 284 mm; PDF print gives 2 pages per file.
- Computed text sizes in use: 8 pt (eyebrow, illustration chrome, captions, source line), 9.5 pt (pills, page 9 footer line), 11 pt body, 14.25 pt lead and card titles, 20 pt, 30 pt. Nothing else.
- Text contrast ratios measured from computed styles: navy on white 15.54, muted `#4A5B6C` on white 6.99, blue on white 6.57, navy on mist 14.42, muted on mist 6.49, white on navy 15.54, `#B9C8D6` on navy 9.10. Icons: blue on mist 6.10 (minimum 3). No element has a shadow, filter, text-shadow or gradient. Teal appears only as a 1 mm rule on the back cover.
