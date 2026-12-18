/**
 * Where each drawn register screen lives. Plain words, never module or screen codes in the address. A screen that the staff catalogue already
 * registers keeps its catalogue address (the workbench on that address now draws the register); the others have an address of their own.
 */
export type Area="blood"|"mortuary"|"insurance"|"referrals"|"transport";
export const AREA_OF:Record<string,Area>={
 donors:"blood",intake:"blood",units:"blood",requests:"blood",compat:"blood",issue:"blood",verify:"blood",monitor:"blood",reactions:"blood",discards:"blood",
 register:"mortuary",mintake:"mortuary",storage:"mortuary",release:"mortuary",handover:"mortuary",
 payers:"insurance",eligibility:"insurance",preauth:"insurance",tracking:"insurance",claims:"insurance",submissions:"insurance",appeals:"insurance",
 rworklist:"referrals",rprep:"referrals",raccept:"referrals",rhandover:"referrals",rfollow:"referrals",
 board:"transport",trequest:"transport",assign:"transport",trips:"transport",tripcost:"transport",exceptions:"transport",fleet:"transport",checks:"transport",
};
const P:Record<string,string>={
 donors:"/workforce/blood-bank/donors-and-collection",intake:"/workforce/blood-bank/blood-unit-intake-and-screening",units:"/workforce/blood-bank/blood-unit-inventory",
 requests:"/workforce/blood-bank/blood-requests",compat:"/workforce/blood-bank/compatibility-and-reservation",issue:"/workforce/blood-bank/blood-unit-issue-and-return",
 verify:"/workforce/blood-bank/bedside-transfusion-verification",monitor:"/workforce/blood-bank/transfusion-monitoring-and-reaction",
 reactions:"/workforce/blood-bank/transfusion-reactions",discards:"/workforce/blood-bank/discard-register",
 register:"/workforce/mortuary/mortuary-register",mintake:"/workforce/mortuary/mortuary-intake",storage:"/workforce/mortuary/storage-and-custody-transfer",
 release:"/workforce/mortuary/decedent-release-review",handover:"/workforce/mortuary/decedent-handover-record",
 payers:"/workforce/insurance/desk/payers-and-plans",eligibility:"/workforce/insurance/desk/eligibility",preauth:"/workforce/insurance/desk/authorisation-requests",
 tracking:"/workforce/insurance/desk/authorisation-tracking",claims:"/workforce/insurance/desk/claim-preparation",submissions:"/workforce/insurance/desk/submission-and-answers",
 appeals:"/workforce/insurance/desk/appeals-and-settlement",
 rworklist:"/workforce/referrals/referral-worklist",rprep:"/workforce/referrals/referral-preparation",raccept:"/workforce/referrals/referral-acceptance-review",
 rhandover:"/workforce/referrals/transition-handover",rfollow:"/workforce/referrals/referral-follow-up-and-closure",
 board:"/workforce/transport/dispatch-board",trequest:"/workforce/transport/transport-requests",assign:"/workforce/transport/dispatch-assignment",
 trips:"/workforce/transport/trips-and-handover",tripcost:"/workforce/transport/trip-costs",exceptions:"/workforce/transport/delays-and-exceptions",
 fleet:"/workforce/transport/fleet",checks:"/workforce/transport/vehicle-checks",
};
export const screenHref=(id:string)=>P[id]??"/workforce";
/** The catalogue screen a drawn screen replaces on its old address, when there is one. */
export const CATALOGUE:Record<string,string>={
 units:"M15-S01",intake:"M15-S02",compat:"M15-S03",issue:"M15-S04",verify:"M15-S05",monitor:"M15-S06",
 register:"M27-S01",mintake:"M27-S02",storage:"M27-S03",release:"M27-S04",handover:"M27-S05",
 eligibility:"M20-S01",preauth:"M20-S02",tracking:"M20-S03",claims:"M20-S04",submissions:"M20-S05",appeals:"M20-S06",payers:"M20-S07",
 rworklist:"M16-S01",rprep:"M16-S02",raccept:"M16-S03",rhandover:"M16-S04",rfollow:"M16-S05",
};
const REVERSE=Object.fromEntries(Object.entries(CATALOGUE).map(([k,v])=>[v,k]));
export const drawnIdOfCatalogue=(catalogueId:string):string|null=>REVERSE[catalogueId]??null;

/** The slug after the area for the pages that have no catalogue address. */
export const SLUG_OF=(id:string):string=>{const p=P[id]??"";return p.slice(p.lastIndexOf("/")+1);};
export const idOfSlug=(area:Area,slug:string):string|null=>Object.keys(P).find(id=>AREA_OF[id]===area&&SLUG_OF(id)===slug)??null;

/** What each area's Reports page lists: the registers of that area, in the drawing's order. */
export const REPORT_SCOPE:Record<Area,string[]>={
 blood:["donors","intake","units","requests","compat","issue","reactions","discards","verify","monitor"],
 mortuary:["register","mintake","storage","release","handover"],
 insurance:["payers","eligibility","preauth","tracking","claims","submissions","appeals"],
 referrals:["rprep","rworklist","raccept","rfollow","rhandover","trequest"],
 transport:["trequest","board","assign","trips","tripcost","exceptions","fleet","checks"],
};
export const AREA_DW:Record<Area,16|17>={blood:16,mortuary:16,insurance:17,referrals:17,transport:17};
export const AREA_BASE:Record<Area,string>={
 blood:"/workforce/blood-bank",mortuary:"/workforce/mortuary",insurance:"/workforce/insurance/desk",referrals:"/workforce/referrals/desk",transport:"/workforce/transport",
};
