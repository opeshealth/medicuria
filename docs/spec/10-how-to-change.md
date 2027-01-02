# How to add a screen, an endpoint, a migration or a setting

For developers. Rules: [AGENTS.md](../../AGENTS.md). First tour of the code: [LEARN-THE-CODE.md](../handover/LEARN-THE-CODE.md).

## Before you start

1. Look whether it exists. Search the words on the screen, the table and the contract. Extend; do not build twice.
2. Order of work: **contract, migration, service, web proxy, screen, tests, module page.**
3. Every change to what a module does also corrects its feature in `registers/tracker.d/` and its page in `docs/spec/05-modules/`: the work, the gaps, the settings.

## A migration

1. Take a number higher than the highest one of that service on `main`. Numbers are unique within one service.
2. Write `services/<service>/db/migration/V<number>__<what_it_does>.sql`. Say in a comment at the top why it exists.
3. A new table needs: the hospital columns (tenant or cell, and facility), forced row-level security, `REVOKE ALL ... FROM PUBLIC`, and checks for its rules. Rights of the service's login go into `db/runtime-authority/R<number>__....sql`, where the service has that folder.
4. **Only add.** The earlier version of the service must still work after the migration ran, because going back returns the programs, not the database. Rename or remove only in a later release.
5. When the service would fail between the V file and its R file, write `-- Apply R<number> straight after this file` in the V file.
6. Never edit a merged migration. Add a new one.
7. For clinical-core, add the checksum to `registers/migration-sha256-lock.json`.
8. Write the list of release files again: `bash deploy/release/release-files.sh write`.

```sh
python tools/check_migration_order.py --working-tree
python tools/check_duplicate_migration_versions.py
python tools/check_module_boundaries.py
```

## An endpoint

1. **Contract first:** add the address to the right file in `contracts/openapi/`, with fields, right, answers and errors.
2. Write it in the service, in the module's own package. A module uses another only through its `api` package or an event.
   - Most services: a Spring `@RestController`.
   - clinical-core: a `@Controller` as described in [the decision record](../architecture/decisions/ADR-clinical-core-spring-mvc-2026-12-19.md). Connect it in **both** `ProductionCompositionRoot` and `SyntheticTestCompositionRoot`. Forget the second and the installed system answers 404.
3. In one transaction: check the right, check the rule, change, audit record, outbox event if another service must know.
4. A write takes an `Idempotency-Key`. The same key with the same content returns the first result.
5. A new right goes into the job catalogues ([jobs and rights](07-jobs-and-rights.md)) and must reach existing installations.
6. **Web proxy:** add the address to the list of the module, for example `apps/web/lib/lab/proxy-policy.ts`. An address that is not listed is refused.
7. Test: the right person succeeds, the wrong job and the wrong hospital are refused, a second try makes no copy.

## A screen

1. Is there a drawing in `docs/drawings/`? Then the screen follows it exactly. Otherwise use the shared parts in `apps/web/components/dashboards/kit` and the rules in [03-ui.md](03-ui.md).
2. The page goes in `apps/web/app/workforce/<area>/`, its parts in `apps/web/components/<area>/`. The address is plain words, without codes or long numbers.
3. A screen of the menu is also in `registers/canonical-screens.json`. The menu catalogue is generated from it:

   ```sh
   python tools/generate_app_shell_catalog.py
   python tools/sync_canonical_screen_paths.py --check
   ```

4. **Menu:** add the line to `apps/web/lib/app-shell/role-nav.json`, with an icon, then `node tools/build_job_menus.mjs`.
5. Each text in English and French, side by side in the screen file.
6. Show four states: loading, empty, failed with "Try again", not permitted. Never show a zero for a list that failed.
7. No business rule and no SQL in the web app.
8. Look at it in a browser, signed in as the job that uses it: English, French, wide screen, 375 px.

## A setting

1. Choose a default that lets a small hospital work at once.
2. Let the service that uses the value store it, with every version, the person and the reason.
3. When the value changes a rule that the database checks, stamp the value on the row, and let the check read the stamp.
4. Add an entry to a file in `registers/facility-settings.d/`: key, both names, default, reason (`basis`), addresses to read and write, right, screen, state.
5. Say how it is changed, in `registers/facility-settings-forms.json`, unless the module's own settings form shows it: a form, the page that owns it, or "at installation". The build fails without one. A setting that switches off a safety check goes in its `safety` list.
6. Build and check:

   ```sh
   python tools/build_facility_settings.py
   python tools/check_hardcoded_settings.py
   ```

7. Test both values, not only the default.
8. Add it to the module page.

Not everything may be a setting: see the fixed rules in [04-configuration.md](04-configuration.md).

## A test

Put it in `tests/` or in the service's test folder, and name it in a workflow: the one of its module, or `unwired-tests.yml`. `python tests/test_every_test_wired.py` fails when you forget.

## Before the pull request

- [ ] The tests of the change pass, and fail without the change
- [ ] `python tools/check.py` and `python tools/tracker.py verify` pass
- [ ] The module page in [05-modules](05-modules/README.md) and the workflow page still tell the truth
- [ ] No name, key, address or patient data
