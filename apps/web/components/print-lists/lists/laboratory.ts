/** The laboratory's printable lists: tests, ranges, critical limits, prices, controls, stock and samples sent out. Each list reads every page
   of the live data, so no line is left out. */
import {Activity,ClipboardCheck,Coins,FlaskConical,Layers,Microscope,Package,Ruler,Send,Siren,TestTube,Building2} from "lucide-react";
import type {PrintGroup} from "../types";
import {readAll,readExtra,readJson} from "../read";
import {facilityCurrencyCode,facilityToday,showTime} from "../../../lib/facility-profile";
import {analyserList,controlPlan,controlRuns,criticalLimits,labPrices,labStockList,outsideLabs,panels,sampleGuide,sentOut,testCatalogue,testRanges,type Fmt,type Row} from "../../../lib/print-lists/laboratory";

const LAB="/api/lab/proxy/",STORES="/api/operations/proxy/M22/stores/",PRICES="/api/billing-and-cashier/proxy/lab-test-prices";
/** The stores give at most 200 rows a page. */
const PAGE=200;
/** The laboratory gives every version of a kind in one answer, or refuses; the sheets keep the ones in use. */
const config=async(kind:"TEST"|"REFERENCE_INTERVAL"|"CRITICAL_LIMIT",signal?:AbortSignal)=>(await readJson<{versions:Row[]}>(LAB+"config/"+kind,signal)).versions;
const stores=(path:string,signal?:AbortSignal)=>{const at=(offset:number)=>STORES+path+(path.includes("?")?"&":"?")+"limit="+PAGE+"&offset="+offset;let last=0;
 return readAll<Row[],Row>(at(0),p=>{last=p.length;return p;},(_,read)=>last<PAGE?null:at(read),signal);};
// Noon, so that a plain date stays the same day in the hospital's time zone.
const fmt=():Fmt=>({day:v=>showTime(v+"T12:00:00Z",{part:"date"}),time:v=>showTime(v,{zone:true}),today:facilityToday()});

/** Not a warning period: ten years, so that the report returns every batch that has an expiry date. */
const EVERY_BATCH=3650;
export const LABORATORY:PrintGroup={id:"laboratory",title:["Laboratory","Laboratoire"],icon:FlaskConical,lists:[
 {id:"lab-ranges",ref:"RNG",module:"M11",icon:Ruler,landscape:true,title:["Laboratory tests and their normal ranges","Analyses et valeurs normales"],say:["Low, normal, high and critical values of every test, with LOINC code, specimen and time to result","Valeurs basses, normales, hautes et critiques de chaque analyse, avec code LOINC, échantillon et délai"],
  load:async({lang,signal})=>{const [tests,refs,crits]=await Promise.all([config("TEST",signal),config("REFERENCE_INTERVAL",signal),config("CRITICAL_LIMIT",signal)]);return testRanges({tests,refs,crits,lang});}},
 {id:"lab-tests",ref:"LAB",module:"M11",icon:FlaskConical,landscape:true,title:["Laboratory test catalogue","Catalogue des analyses"],say:["Every test with its sample, tube, unit and time","Chaque analyse avec son échantillon, tube, unité et délai"],
  load:async({lang,signal})=>{const [tests,refs,crits]=await Promise.all([config("TEST",signal),config("REFERENCE_INTERVAL",signal),config("CRITICAL_LIMIT",signal)]);return testCatalogue({tests,refs,crits,lang});}},
 {id:"lab-critical",ref:"CRIT",module:"M11",icon:Siren,title:["Critical limits","Limites critiques"],say:["The values that must be told to the doctor at once","Les valeurs à signaler aussitôt au médecin"],
  load:async({lang,signal})=>{const [tests,crits]=await Promise.all([config("TEST",signal),config("CRITICAL_LIMIT",signal)]);return criticalLimits({tests,crits,lang});}},
 {id:"lab-samples",ref:"TUBE",module:"M11",icon:TestTube,title:["Tubes and samples guide","Guide des tubes et échantillons"],say:["Which tube to take for each test, and how","Quel tube prélever pour chaque analyse, et comment"],
  load:async({lang,signal})=>sampleGuide({tests:await config("TEST",signal),lang})},
 {id:"lab-prices",ref:"LPR",module:"M11",icon:Coins,title:["Laboratory price list","Tarif des analyses"],say:["The price in force of every test","Le prix en vigueur de chaque analyse"],
  load:async({lang,signal})=>{const [tests,prices]=await Promise.all([config("TEST",signal),readJson<Row[]>(PRICES,signal)]);return labPrices({tests,prices,lang});}},
 {id:"lab-panels",ref:"PAN",module:"M11",icon:Layers,title:["Test panels and what they report","Bilans et leurs résultats"],say:["The tests that give several results, line by line","Les analyses à plusieurs résultats, ligne par ligne"],
  load:async({lang,signal})=>{const [tests,refs]=await Promise.all([config("TEST",signal),config("REFERENCE_INTERVAL",signal)]);return panels({tests,refs,lang});}},
 {id:"lab-stock",ref:"RGT",module:"M22",icon:Package,landscape:true,signs:true,title:["Reagents and laboratory stock","Réactifs et stock du laboratoire"],say:["Every laboratory item with its lots and expiry dates","Chaque article du laboratoire avec ses lots et dates de péremption"],
  load:async({lang,signal})=>{const [items,lots,warned,reorder,settings]=await Promise.all([stores("office/items-overview",signal),stores("reports/expiry?withinDays="+EVERY_BATCH,signal),stores("reports/expiry",signal),stores("reports/reorder",signal),readExtra<Row>(LAB+"lab-settings",signal)]);
   return labStockList({items,lots,warned,reorder,words:settings?.reagentStoreCategories,lang,fmt:fmt()});}},
 {id:"lab-analysers",ref:"ANA",module:"M11",icon:Microscope,title:["Analysers and their state","Automates et leur état"],say:["Every analyser, its last control and its next service","Chaque automate, son dernier contrôle et son prochain entretien"],
  load:async({lang,signal})=>analyserList({analyzers:(await readJson<{analyzers:Row[]}>(LAB+"analyzers",signal)).analyzers,lang,fmt:fmt()})},
 {id:"lab-controls",ref:"QC",module:"M11",icon:Activity,landscape:true,signs:true,title:["Quality controls","Contrôles de qualité"],say:["The last controls of each analyser with their outcome","Les derniers contrôles de chaque automate et leur résultat"],
  load:async({lang,signal})=>{const [runs,machines]=await Promise.all([readJson<{runs:Row[]}>(LAB+"qc-runs",signal),readExtra<{analyzers:Row[]}>(LAB+"analyzers",signal)]);return controlRuns({runs:runs.runs,analyzers:machines?.analyzers,lang,fmt:fmt()});}},
 {id:"lab-control-plan",ref:"QCP",module:"M11",icon:ClipboardCheck,title:["Quality control plan","Plan des contrôles de qualité"],say:["The controls to run on each analyser, with today’s state","Les contrôles à faire sur chaque automate, avec l’état du jour"],
  load:async({lang,signal})=>controlPlan({summary:await readJson<Row>(LAB+"qc-summary",signal),lang})},
 {id:"lab-outside",ref:"OUT",module:"M11",icon:Building2,title:["Outside laboratories","Laboratoires extérieurs"],say:["The laboratories that receive tests, and what they do","Les laboratoires qui reçoivent des analyses, et ce qu’ils réalisent"],
  load:async({lang,signal})=>outsideLabs({labs:(await readJson<{outsideLabs:Row[]}>(LAB+"outside-labs",signal)).outsideLabs,lang})},
 {id:"lab-sent-out",ref:"SND",module:"M11",icon:Send,landscape:true,title:["Tests sent to outside laboratories","Analyses envoyées à l’extérieur"],say:["Every send-out by laboratory, without patient names","Chaque envoi par laboratoire, sans nom de patient"],
  load:async({lang,signal})=>sentOut({sendouts:(await readJson<{sendouts:Row[]}>(LAB+"sendouts",signal)).sendouts,lang,fmt:fmt(),currency:facilityCurrencyCode()})},
]};
