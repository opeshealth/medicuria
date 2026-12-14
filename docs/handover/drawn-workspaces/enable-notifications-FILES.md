# Drawn notifications layer (owner order 14 Dec 2026), base origin/claude/drawn-dashboards at 2a61ecc10

Copy-in order:
1. Append `apps/web/app/globals-notifications-block.css` (marked `<drawn-notifications>`) to the end of `apps/web/app/globals.css`; do not copy the file itself.
2. `apps/web/components/app-shell/drawn-notifications.module.css` (new, the drawing's #nt-css on tokens, z-index on --layer-modal / --layer-tooltip)
3. `apps/web/components/app-shell/DrawnNotifications.tsx` (new)
4. `apps/web/components/app-shell/AppShell.tsx` (drawn-dashboards version + marked `<drawn-notifications>` import line and block at the bell)

What it is: for every role with a drawn sidebar (`drawn` in AppShell) the bell is the drawn bell with an unread badge; NotificationBell renders
only for undrawn roles. Bell preview (5 latest, Mark read, Mark all read, See all notifications); list page over the workspace (tabs All /
Unread / Action needed / Urgent / Read with counts, search, type and date filters, 8 a page, side preview with Full details / Open record);
detail (What happened, Linked record, Action required + note + Acknowledge, History, Back to list, Print, Close); print preview
(Fiche de notification / Notification record, hospital name and city from the facility profile); Notification settings (Urgent and
critical always on, one switch per type). EN + FR.
Real: reads the M37 inbox (`/inbox`, then `/queue`), Mark read / Mark all read / Acknowledge send the real acknowledge with one
Idempotency-Key per item; an item shows as acknowledged only after the service confirms. Open record follows the server's deep link.
Not connected (shows the notice): the acknowledgement note, the per-type settings switches. Read/unread = acknowledged (M37 has no read
state yet). Drawing notes about the prototype ("In the app today...", "SAMPLE · made-up data") are not shown.
Tests (overlay drawn-dashboards + these + enable-reception + enable-cashier): tsc clean; kit_accessibility 27/27; in_front_dialog_contract
9/9; cx_pages 6/6; m20 6/6. Failures that happen on the base without these files too: unified_workspace_navigation 3 (icons register, sidebars,
pharmacy bar), office_dashboards 1 (JOB-STOREKEEPER home, stock branch), saves_are_real 1 (mobile queues), finance_homes 2.
Not proven: no browser run, no screenshots.
