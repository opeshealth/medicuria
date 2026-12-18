# What each colour means (17 December 2026)

| Colour | Meaning | Examples | Text / background |
|---|---|---|---|
| Red, solid | Critical: a life may be at risk, act now | Critical result, emergency, resuscitation | white on #B42318 |
| Red, outlined | Urgent: see or do before anything routine | Urgent, STAT, very urgent; the patient row gets a thin, even red edge; no thick side strip | #B42318 on #FDECEC |
| Amber | Waiting, late or needs attention | Pending, due, overdue, missed, low stock | #854D0E on #FFF4D6 |
| Green | Finished or in order | Completed, normal, paid, approved, available | #166534 on #E8F5EC |
| Blue | Information, routine, under way | Routine, in progress, scheduled, admitted | #174EA6 on #EAF2FF |
| Grey | Not live | Draft, cancelled, closed, inactive, not recorded | #526174 on #F1F3F5 |
| Sidebar navy | Actions, selection, headings, patient list edge | Buttons, selected tab | #073656 |

Rules:
- Red is never used for decoration, delete buttons excepted (they keep their danger style).
- Colour never stands alone: the word, and where possible an icon, says the same thing.
- "No critical" or "Not urgent" is not red.
- In the drawings the block `mc-colors` picks the colour from the word. **The app must not do this**: it takes the colour from the stored status or priority value, using the tokens in `apps/web/app/globals.css` (`--danger`, `--warning`, `--success`, `--info`).
