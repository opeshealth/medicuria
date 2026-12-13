# Key-box check (drawing to CSS)

The owner's later order ("copy the styling from the HTML") replaced measure-then-restyle: the drawings' own `<style>` CSS is copied into
CSS modules, so the numbers come from the drawing itself. Measuring is now only a check of a few key boxes.

Drawing measurements: `drawing-metrics-pharmacy.json` and `drawing-metrics-lab.json`, taken with Chrome (playwright-core) at 1672x941 and 390x844 on the
second sidebar page of each drawing. The drawings scale one fixed canvas to the window: pharmacy 1672x941 is native size, laboratory 1461x921 is
scaled x1.144 at 1672 wide. Neither drawing has a phone layout (at 390 wide the whole canvas shrinks), so phone sizes follow AGENTS.md section 6.

| Box | Drawing (native canvas px) | Copied CSS | Result |
|---|---|---|---|
| Pharmacy sidebar width | 258 | `.shell[data-drawn-role="pharmacy"]{--side-width:258px}` (app-shell.module.css block) | match |
| Pharmacy page box | left 276, top 104, 1378 x 822, radius 10, padding 20px 24px | `.page{position:absolute;left:18px;top:15px;width:1378px;height:822px;...}` (18 = 276-258, 15 = 104-89, inside the shell content area) | match |
| Pharmacy page title | 22px / 700 | `.page h1` copied | match |
| Pharmacy table row | 1328 wide, 34 high, 14px | `.tbl th/td` copied | match (row buttons 32px: section 6) |
| Pharmacy toolbar button | 36 high, 13px / 600 | `.b{height:36px...}`, then `.app .bar .b{height:44px}` | **44px**: section 6 control height (CONFLICT 1) |
| Pharmacy search | 240 x 36, 13px | `.q{...width:240px}` | 44px high, section 6 |
| Lab sidebar | 185 wide, nav rows 177 x 56, 14px / 500 | `.shell[data-drawn-role="laboratory"]` block: 185px, rows 177 x 56 | match |
| Lab page title | 22px / 700, line under it 13px #526174 | `.root h2{font-size:22px}`, `.sub{font-size:13px;color:#526174}` (lab-flow.module.css) | match |
| Lab list row | 1248 wide (canvas), padding 10px 14px, radius 9, 13px | `lab-pages.module.css .row` (copied before), drawn column widths per row (`250px 1fr 100px 120px 190px`) | match |
| Lab chip | 32 high, 12.5px / 600 | `lab-pages.module.css .chip` | match on rows; 44px in panels (section 6) |
| Lab side panel | 580 wide, padding 20px 26px | `.box{width:580px;padding:20px 26px}` | match |

Rendered screens were not measured in a browser: this task forbids building or running the app, so a signed-in render with mocked data was not possible here.
That check (and screenshots) is listed as not proven in FILES.md.
