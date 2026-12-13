# METRICS: drawn triage against the built screen

- Drawing: 3-nurse.html in Chrome at 1672x941 and 390x844 (`_inv/drawing-metrics-triage.json`). Boxes are relative to the drawing's `.page` (1381px wide on a desktop, 370px on a phone).
- App: NurseTriage rendered by tests/m03_sign_and_send_harness.mjs (the real component, its real style sheets and globals.css, synthetic API) in a box as wide as the drawing's page (`tests/_tn_measure.mjs` in the overlay; `_app-shots/app-metrics-triage.json`; screenshots `_app-shots/triage-{queue,form}-{desk,phone}.png`). The shell (top bar and sidebar) is shared and not measured here.
- The synthetic data differ from the drawing's sample: one patient, no allergy, a temperature of 39.2 and a pulse of 110 typed in the card (so the "Outside normal range" pill shows). Widths of table columns follow the text in them, so column widths are not comparable.

## Triage queue (1672x941)

| Element | Drawing x,y,w,h | App x,y,w,h | Difference | Drawing font / colour / background / border / radius | App |
|---|---|---|---|---|---|
| Head card | 0,0,1381,74 | 0,0,1381,74 | 0,0,0,0 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px |
| Head title | 75,13,147,28 | 75,13,1289,28 | 0,0,1142,0 | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Head sub-line | 75,41,1289,20 | 75,41,1289,20 | 0,0,0,0 | 16px 400 / rgb(82, 97, 116) / rgba(0, 0, 0, 0) / 0px rgb(82, 97, 116) / 0px | 16px 400 / rgb(82, 97, 116) / rgba(0, 0, 0, 0) / 0px rgb(82, 97, 116) / 0px |
| List card | 0,86,1381,606 | 0,86,1381,212 | 0,0,0,-394 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px |
| Column head (Patient) | 27,155,268,40 | 27,163,213,40 | 0,8,-55,0 | 16px 600 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 16px 600 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| First cell | 27,195,268,56 | 27,203,213,56 | 0,8,-55,0 | 16px 400 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 16px 400 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Patient name | 27,205,268,19 | 27,222,213,19 | 0,17,-55,0 | 14.5px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 14.5px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Triage button | 1149,199,102,48 | 1140,215,97,32 | -9,16,-5,-16 | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px |
| State pill | 781,207,119,32 | 722,215,118,32 | -59,8,-1,0 | 13.5px 700 / rgb(133, 77, 14) / rgb(255, 244, 214) / 0px rgb(133, 77, 14) / 6px | 13.5px 700 / rgb(133, 77, 14) / rgb(255, 244, 214) / 0px rgb(133, 77, 14) / 6px |

## Triage card (1672x941)

| Element | Drawing x,y,w,h | App x,y,w,h | Difference | Drawing font / colour / background / border / radius | App |
|---|---|---|---|---|---|
| Head card | 0,0,1381,74 | 0,0,1381,74 | 0,0,0,0 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px |
| Head title | 75,13,71,28 | 75,13,1289,28 | 0,0,1218,0 | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Patient card | 0,86,1381,122 | 0,86,1381,86 | 0,0,0,-36 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px |
| First label (Arrived) | 19,239,1343,17 | 19,203,1343,17 | 0,-36,0,0 | 13px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 13px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Arrived select | 19,261,1343,40 | 19,225,1343,44 | 0,-36,0,4 | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px |
| Main complaint input | 19,333,667,40 | 19,301,667,44 | 0,-32,0,4 | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px |
| Cancel | 1111,675,106,48 | 1121,705,101,48 | 10,30,-5,0 | 15px 600 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(203, 210, 213) / 5px | 15px 600 / rgb(7, 54, 86) / rgb(255, 255, 255) / 1px rgb(100, 116, 139) / 5px |
| Sign triage | 1228,675,134,48 | 1232,705,130,48 | 4,30,-4,0 | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px |

## Triage queue (390x844)

| Element | Drawing x,y,w,h | App x,y,w,h | Difference | Drawing font / colour / background / border / radius | App |
|---|---|---|---|---|---|
| Head card | 0,0,370,74 | 0,0,370,74 | 0,0,0,0 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px |
| Head title | 75,13,147,28 | 75,13,278,28 | 0,0,131,0 | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 20px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Head sub-line | 75,41,278,20 | 75,41,278,20 | 0,0,0,0 | 16px 400 / rgb(82, 97, 116) / rgba(0, 0, 0, 0) / 0px rgb(82, 97, 116) / 0px | 16px 400 / rgb(82, 97, 116) / rgba(0, 0, 0, 0) / 0px rgb(82, 97, 116) / 0px |
| List card | 0,86,370,2942 | 0,86,370,336 | 0,0,0,-2606 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px |
| Column head (Patient) | -10,-62,0,0 | 22,170,29,315 | 32,232,29,315 | 16px 600 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 16px 600 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| First cell | 27,163,316,56 | 22,170,326,27 | -5,7,10,-29 | 16px 400 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 16px 400 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Patient name | 27,166,316,19 | 161,174,175,19 | 134,8,-141,0 | 14.5px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 14.5px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Triage button | 27,446,102,48 | 161,328,175,48 | 134,-118,73,0 | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px |
| State pill | 27,334,119,32 | 161,259,175,32 | 134,-75,56,0 | 13.5px 700 / rgb(133, 77, 14) / rgb(255, 244, 214) / 0px rgb(133, 77, 14) / 6px | 13.5px 700 / rgb(133, 77, 14) / rgb(255, 244, 214) / 0px rgb(133, 77, 14) / 6px |

## Triage card (390x844)

| Element | Drawing x,y,w,h | App x,y,w,h | Difference | Drawing font / colour / background / border / radius | App |
|---|---|---|---|---|---|
| Head card | 0,0,370,74 | 0,0,370,74 | 0,0,0,0 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 10px |
| Head title | 75,13,71,28 | 75,13,278,28 | 0,0,207,0 | 23px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 20px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Patient card | 0,86,370,142 | 0,86,370,86 | 0,0,0,-56 | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px | 16px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(217, 224, 231) / 9px |
| First label (Arrived) | 19,259,332,17 | 19,203,332,17 | 0,-56,0,0 | 13px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px | 13px 700 / rgb(23, 43, 77) / rgba(0, 0, 0, 0) / 0px rgb(23, 43, 77) / 0px |
| Arrived select | 19,281,332,40 | 19,225,332,48 | 0,-56,0,8 | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px |
| Main complaint input | 19,353,332,40 | 19,305,332,48 | 0,-48,0,8 | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px | 14px 400 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(195, 204, 216) / 6px |
| Cancel | 100,1487,106,48 | 110,1689,101,48 | 10,202,-5,0 | 15px 600 / rgb(23, 43, 77) / rgb(255, 255, 255) / 1px rgb(203, 210, 213) / 5px | 15px 600 / rgb(7, 54, 86) / rgb(255, 255, 255) / 1px rgb(100, 116, 139) / 5px |
| Sign triage | 217,1487,134,48 | 221,1689,130,48 | 4,202,-4,0 | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px | 15px 600 / rgb(255, 255, 255) / rgb(7, 54, 86) / 1px rgb(7, 54, 86) / 5px |

## Every remaining difference, with its reason
- Head title and sub-line width: the app's title box is the full row (a block h1); the drawing's is an inline `b`. The text starts at the same x and y.
- Triage card, Sign triage at y+30 on a desktop: -36px because the synthetic patient has no allergy pill; +24px because six rows of fields are 4px taller (44px controls, AGENTS.md section 6, drawing 40px); +42px because the app render shows the "Outside normal range" pill (32px + 10px), which the drawing render did not. 0px otherwise.
- Inputs, selects and the list search box are 44px high on a desktop and 48px on a phone (drawing 40px and 38px): AGENTS.md section 6. Everything below the list tools moves down 8px on the queue for this reason.
- The row's Triage button is 32px high on a desktop (drawing 48px): AGENTS.md section 6, row controls 32px on a desktop (the shared list-rows rule). On a phone it is 48px, as drawn.
- Cancel uses the shared secondary button colours (navy text, #64748B border; drawing #172B4D text, #CBD2D5 border): AGENTS.md section 6, button colours from shared tokens only.
- "SpO₂ taken on" (room air or oxygen) is a control the drawing lacks, in the Notes row, so Notes is half as wide: patient safety, see CONFLICTS in FILES.md.
- The patient line under the name shows sex, age and the triage station; the drawing's MRN is not sent by the triage list (FILES.md, backends missing).
