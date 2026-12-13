/**
 * Which drawn page a canonical screen is for the laboratory role (R15), from its drawn sidebar (role-nav.json drawn.R15, 6-laboratory.html).
 * Pure, so it is unit tested. The nine laboratory steps (M11-S01 to M11-S09) are the drawn Samples, Worklist and Results pages, whose
 * panels hold each step; a screen the drawn sidebar names for another drawn page goes to that page's plain-words address; anything else
 * is not reachable for this role (null). No older laboratory screen is rendered for the laboratory (owner, 13 Dec 2026: "a total swap").
 */
export type LabFlowPage="samples"|"worklist"|"results";
const STEP:Record<string,LabFlowPage>={"M11-S01":"samples","M11-S02":"samples","M11-S03":"samples","M11-S04":"samples","M11-S05":"worklist","M11-S06":"worklist","M11-S07":"results","M11-S08":"results","M11-S09":"results"};
const PAGE:Record<string,string>={"M01-S01":"/workforce/laboratory/patients","M01-S03":"/workforce/laboratory/patients","M30-S01":"/workforce/laboratory/test-catalog","M29-S03":"/workforce/laboratory/test-catalog",
 "M23-S01":"/workforce/laboratory/equipment","M36-S01":"/workforce/laboratory/equipment","M22-S01":"/workforce/laboratory/reagents-and-inventory","M22-S03":"/workforce/laboratory/stock-requests",
 "M28-S04":"/workforce/laboratory/reports","M28-S05":"/workforce/laboratory/reports","M24-S03":"/workforce/laboratory/team-and-tasks","M24-S01":"/workforce/laboratory/team-and-tasks"};
export function labRoute(screenId:string):LabFlowPage|string|null{
 return STEP[screenId]??PAGE[screenId]??null;
}
