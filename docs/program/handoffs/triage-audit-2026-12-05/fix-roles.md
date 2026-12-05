# Triage role fixes (rbac.md HIGH-2, MEDIUM-3, MEDIUM-5, LOW-10), 2026-12-05

Status: source changed and unit-tested. Nothing is built, committed or applied to the running stack.

## What changed

| File | Change |
|---|---|
| deploy/synthetic/init/secrets.sh (grant.3, `$TRIAGE`) | capabilities are now `triage:read, triage:intake, triage:emergency-intake, triage:queue, triage:assess, triage:sign, triage:handover, patient:view, patient:register, patient:identity-review, facility:view`. Removed: `triage:prioritize`, `triage:receive`, `patient:read`. `grant.3.patients=$CARE_SCOPE` (was empty). This is the same patient list that pilot-roles.sh copies for a `care` scope, and the clinician uses it too. |
| deploy/synthetic/init/pilot-roles.catalog | clinician: `triage:queue` removed, `triage:prioritize` added. `triage:read` and `triage:receive` stay (R04). wardnurse: `triage:prioritize` removed. |
| apps/web/lib/app-shell/catalog.json | M03 `permissionPrefixes` changed from `m03:` to `triage:`. |
| tests/demo_login.test.mjs | New test that pins all of the above. |

The triage persona's capabilities live only in secrets.sh, so personas.catalog and both PERSONAS.md files are unchanged. PERSONAS.md says "see init/secrets.sh" for this persona.

## Deviation: `patient:identity-review` is kept (needs a Java change to remove)
The brief asked to remove it. Emergency intake would then stop working. `EmergencyIntakeService.intake` calls `RegistrationRequestPolicy.allowed`, which calls `RegistrationAuthorization.canRegister`. That method requires both `patient:register` and `patient:identity-review` (services/clinical-core/src/main/java/org/medicuria/registration/RegistrationAuthorization.java:9). No separate provisional-only registration capability exists in the code. To drop the checker permission, the backend needs a narrow rule, for example "emergency provisional registration requires `patient:register` + `triage:emergency-intake`", added in EmergencyIntakeService and covered by EmergencyIntakePgIntegrationTest. Then remove `patient:identity-review` from grant.3.
`patient:read` was removed safely: TriagePatientGate adds `patient:read` itself, for the existence probe only.

## Routes (no-duplication policy)
No route change was needed. next.config.ts rewrites every catalog `route` (for example `/workforce/triage/triage-queue`) to the canonical `/workforce/clinical/M03-Sxx` renderer. proxy.ts (`canonicalRedirect`) redirects coded paths. Every other module works the same way.

## Dependencies on the BFF agent
- The doctor dashboard and the clinician's queue read: clinical-cell.mjs:233 and :327 still require `triage:queue`. Removing `triage:queue` from the clinician means the doctor's queue view returns permission_denied until those reads are gated on `triage:read` (+ `patient:view`) (rbac.md MEDIUM-7). The clinician's case reads (:164, :294) need `triage:assess`, which the clinician also lacks. Apply the BFF change in the same deploy.
- The clinician now holds `triage:prioritize` for R04. The priority actions in triage-connected.mjs:20-25 also need `triage:read`, which the clinician has.

## Tests run (node --test)
- Pass: demo_login (11/11), app_shell_web 8/8, m03_connected_screens_web 8/8, oidc_workforce_grants 5/5, clinical_wiring_bff 6/6, real_clinical_screen_runtime 15/15, pilot_roles_catalog 3/3, hospital_display_profile_access 9/9.
- doctor_dashboard.test.mjs fails with `Cannot find module 'react'`. It fails the same way without these changes, so the cause is the environment.

## Applying to the live secrets volume
secrets.sh runs only once per volume, and pilot-roles.sh only ever adds permissions. The live roster therefore has to be edited in place. Project `medicuria-synthetic`, volume `medicuria-synthetic_secrets`. Run this from Git Bash (MSYS_NO_PATHCONV stops path mangling):

```sh
export MSYS_NO_PATHCONV=1
docker run --rm -v medicuria-synthetic_secrets:/secrets alpine sh -euc '
R=/secrets/clinical-core/roster.txt; P=/secrets/issuer/personas.txt
cp "$R" "$R.bak-triage-$(date +%Y%m%d%H%M%S)"
num() { a=$(grep "^$1|" "$P" | cut -d"|" -f3); grep "^grant\.[0-9]*\.actor=$a\$" "$R" | cut -d. -f2; }
caps() { grep "^grant\.$1\.capabilities=" "$R" | cut -d= -f2; }
setcaps() { sed -i "s|^grant\.$1\.capabilities=.*|grant.$1.capabilities=$2|" "$R"; }
edit() { printf "%s" "$1" | tr , "\n" | grep -vxF -e "$2" | { cat; [ -z "$3" ] || printf "%s\n" "$3"; } | awk "NF&&!s[\$0]++" | paste -sd, -; }
t=$(num triagenurse); c=$(num clinician); w=$(num wardnurse)
setcaps "$t" "triage:read,triage:intake,triage:emergency-intake,triage:queue,triage:assess,triage:sign,triage:handover,patient:view,patient:register,patient:identity-review,facility:view"
cp_=$(grep "^grant\.$c\.patients=" "$R" | cut -d= -f2)
sed -i "s|^grant\.$t\.patients=.*|grant.$t.patients=$cp_|" "$R"
setcaps "$c" "$(edit "$(caps "$c")" triage:queue triage:prioritize)"
setcaps "$w" "$(edit "$(caps "$w")" triage:prioritize "")"
for g in $t $c $w; do grep "^grant\.$g\.\(capabilities\|patients\)=" "$R"; done
'
docker compose -p medicuria-synthetic restart clinical-core
```

Then:
- Sign the triage nurse, doctor and nurse out and back in.
- Redeploy web, so the catalog prefix change and the BFF read-gate change ship together.
- Check that the triage nurse sees M03 as available and has a non-empty queue.
- Check that the doctor can prioritize and receive a handover, and gets no queue-operator buttons.

Rollback: copy the `roster.txt.bak-triage-*` file back over roster.txt and restart clinical-core.
