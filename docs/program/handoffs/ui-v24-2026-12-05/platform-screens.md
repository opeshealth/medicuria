# Platform and administration screens against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. Presentation and wording only: no request, permission check, state rule, validation rule or data sent was changed. This is a partial pass (raw codes, dates, refusal wording); the layout items listed under "Left" were not done.

## Changed

- New `apps/web/components/reliability/state-words.ts`: plain EN/FR words for server state codes (display only); unknown codes become ordinary words, never `SOME_CODE`.
- M40 `reliability/Health.tsx` (failover member state), `reliability/Incidents.tsx` (timeline entry kind, was monospace raw code).
- M39 `fleet/Fleet.tsx` (tenant summary status badge).
- M35 `integrations/IntegrationWorkbench.tsx` (record and quarantined-message status), `integrations/RegistryPanel.tsx` (event-type direction/status, schedule status, attempt outcome, dead-letter status/resolution, direction options now show "Incoming/Outgoing"; values sent unchanged).
- M33 `m33/GrantAdminWorkbench.tsx`: request status and audit entry kind in plain words; shift start/end and audit time in hospital date format (were raw ISO strings).
- M37 `notifications/NotificationWorkbench.tsx` (state filter, state, channel, error class/code), `notifications/PersonalInbox.tsx` (severity, state, refusal and load-failure text).
- M38/M39/M40 `lib/offline|fleet|reliability/i18n.ts`: generic refusal no longer shows the server code; says reload and try again, then contact IT support (EN/FR).

## Tests run (node --test, all pass)
m33_grant_admin_frontend, m33_screens_frontend, m35_integrations_web, m37_notifications_web, m38_offline_frontend, m38_queue_enrollment_web, m39_fleet_frontend, m40_reliability_frontend.

## Not verified
No web build, type check or browser run; widths 1440/1024/375 not checked on screen.

## Left (gaps)
- "Backup posture: Unknown — Check backups" card is in `apps/web/lib/dashboards/office.mjs:357-358` (dashboards, other worker). Unknown overall should show "Not yet known" with the hint "No approved backup policy or verified full backup on record. Open Backups and recovery posture to approve a policy." and a neutral (not urgent) tone; `statusText` falls back to the raw code (`office.mjs:82`). The M40 posture screen itself already explains it (`reliability/Posture.tsx:47`, `po.noPolicyReason`).
- `notifications/RoleRoutes.tsx:48` shows raw `roleKey`, `resourceIds`, `escalationRef` (file has another worker's uncommitted edit; not touched).
- M35/M33/M37 buttons are unstyled native buttons in places (approve/reject/revoke, registry actions): no primary/secondary ordering; M33 shows full actor UUIDs and hash fragments; M35 detail list dumps raw field keys (`IntegrationWorkbench.tsx` "more" details).
- Reliability/fleet/offline stylesheets: `.card` and `.state` use 12px corners (fine for panels) and `.tab` 48px; labels above fields already. Not re-audited: offline screens, fleet sub-screens, `/platform` home (rendered by app-shell, not touched).
- `reliability/Health.tsx:26` shows server name in monospace (host name, acceptable to IT).
