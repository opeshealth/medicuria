# M38 offline/devices, M39 fleet, M40 reliability against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing built, committed, pushed or deployed. Presentation and wording only: no request, permission check, state rule or data sent was changed.

## Checked (source read, not on screen)
- Screen codes: `M38-S0x`/`M39-S0x`/`M40-S0x` appear only in `data-screen-id` attributes, not as visible text.
- Dates: all shown dates go through `fmtTime` -> hospital `showTime` format. The `toISOString` calls in `Recovery.tsx`/`Telemetry.tsx` build request bodies (not displayed; left alone).
- Refusals: generic refusal text no longer shows the server code (earlier pass); states and enums use plain EN/FR labels.
- Buttons: `.btn` primary uses the navy button fill, secondary is white/outlined; confirm panels show the primary action first, then Cancel. Controls are min 44px (48px below 767px).
- Radius: panels and state cards 12px, banners/inputs/buttons 8px, matching the spec values (8px inline, 12px panels).

## Changed
- M40 backup posture (`components/reliability/Posture.tsx`, `lib/reliability/i18n.ts`): overall `UNKNOWN` now reads "Not yet known" / "Pas encore connue" with a neutral (not warning) badge, and the explanation says plainly that no approved backup policy and no verified full backup are on record, and what to do next. "No evidence recorded." became "None on record yet." (EN/FR).
- Tables at 375px: below 720px the stylesheet hides `.tableWrap` and shows card lists, but three tables had no card version, so their content disappeared on phones: `offline/OfflineAdmin.tsx` (device list), `reliability/Posture.tsx` (policies), `reliability/Health.tsx` (first table). They now keep the table visible with sideways scroll (new `.tableKeep` class in `offline.module.css` and `reliability.module.css`).
- `tests/m40_reliability_frontend.test.mjs`: French label expectation updated to the new wording.

## Tests
`node --test` on m38_offline_frontend, m38_queue_enrollment_web, m38_native_adapters_wiring, m39_fleet_frontend, m40_reliability_frontend: 40 pass, 0 fail.

## Open items
- Several screens show 8-character user/record ID fragments in monospace (conflict author and decider, device session user/scope, transfer from/to, history reviewer, telemetry accessor) and a full incident UUID on Posture alarms. Plain names need a person-lookup API; not a presentation-only change.
- Technical identifiers (cell keys, LSNs, correlation/trace IDs, artifact digests, config hashes) remain in monospace; acceptable for IT users but not plain language.
- The three tables above scroll sideways on phones rather than having card layouts.
- Dashboard "Backup posture" card in `lib/dashboards/office.mjs` is outside this scope (see platform-screens.md).

## Not verified
No web build, type check or browser run; widths 1440/1024/375 not looked at on screen; no comparison against WP02 screenshots.
