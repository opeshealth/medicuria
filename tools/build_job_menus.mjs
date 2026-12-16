#!/usr/bin/env node
// Builds the menu, home and sign-in card of every hospital job (docs/specs/SPEC-job-roles.md) from the accounts the job replaces:
// deploy/synthetic/init/job-accounts.catalog names the members, apps/web/lib/demo-login.mjs their sign-in cards and
// apps/web/lib/app-shell/role-nav.json their menus. A job's menu is every group, screen and link of its members' menus, once.
// Writes apps/web/lib/app-shell/job-nav.json (roles JOB-*, personas, homes, like) and apps/web/lib/job-cards.json; role-nav.json is only read. --check fails when they are out of date.
// A menu grants nothing: the shell still hides what the session cannot open and every page re-authorises.
import fs from "node:fs";
const NAV="apps/web/lib/app-shell/role-nav.json",JOBNAV="apps/web/lib/app-shell/job-nav.json",CARDS="apps/web/lib/job-cards.json",CATALOG="deploy/synthetic/init/job-accounts.catalog";
// French name, and the member card the job takes its home, dashboard, icon and sign-in tab from (default: the first member card).
const JOBS={
 jobaccessadministrator:["Administrateur des accès"],jobanaesthetist:["Anesthésiste"],jobbillingandinsuranceofficer:["Agent de facturation"],jobinsuranceofficer:["Agent d’assurance","insurance-clerk"],
 jobbiomedicalandfacilitiestechnician:["Technicien biomédical et des installations"],jobbloodbankscientist:["Technicien de la banque de sang"],jobcashier:["Caissier ou caissière"],
 jobdietitian:["Diététicien ou diététicienne"],jobdoctor:["Médecin","doctor"],jobdriverambulancecrew:["Chauffeur ou ambulancier"],jobfinancemanager:["Responsable financier","billing-approver"],
 jobgateattendant:["Agent de portail"],jobhrofficer:["Agent des ressources humaines","hr-officer"],jobhospitaldirector:["Directeur de l’hôpital","hospital-director"],
 jobitadministrator:["Administrateur informatique","it-admin"],jobkitchenstaff:["Personnel de cuisine"],joblaboratorymanager:["Responsable du laboratoire"],
 joblaboratoryscientist:["Technicien de laboratoire","lab-technician"],jobmedicaldirector:["Directeur médical"],jobmedicalrecordsofficer:["Agent des dossiers médicaux","identity-verifier"],
 jobmortuaryattendant:["Agent de la morgue"],jobnurse:["Infirmier ou infirmière","nurse"],jobpayrollofficer:["Agent de la paie"],jobpharmacist:["Pharmacien ou pharmacienne","pharmacist"],
 jobpharmacytechnician:["Préparateur en pharmacie"],jobprivacyandauditofficer:["Responsable de la confidentialité et de l’audit"],jobprocurementofficer:["Agent des achats"],
 jobradiographer:["Manipulateur en radiologie"],jobradiologist:["Radiologue"],jobreceptionist:["Réceptionniste","receptionist"],jobspecialistdoctor:["Médecin spécialiste"],
 jobstatistician:["Statisticien ou statisticienne","statistician"],jobstorekeeper:["Magasinier"],jobsurgeon:["Chirurgien","surgeon"],jobtheatrenurse:["Infirmier ou infirmière de bloc opératoire","theatre-nurse"],
 jobtransportofficer:["Responsable du transport"],jobtriagenurse:["Infirmier ou infirmière de triage"],jobwardmanager:["Responsable de service","ward-manager"],
};
if(!fs.existsSync(CARDS))fs.writeFileSync(CARDS,"[]");
if(!fs.existsSync(JOBNAV))fs.writeFileSync(JOBNAV,"{}");
const {homeArea}=await import(new URL("../apps/web/lib/app-shell/workforce-routes.mjs",import.meta.url));
const {DEMO_ROLES}=await import(new URL("../apps/web/lib/demo-login.mjs",import.meta.url));
const nav=JSON.parse(fs.readFileSync(NAV,"utf8"));
const oldCards=DEMO_ROLES;
const rows=fs.readFileSync(CATALOG,"utf8").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>{const [key,label,m]=l.split("|");const [own,head]=m.split(";");return {key,label,own:own.split(",").filter(Boolean),head:head.split(",").filter(Boolean)};});
const job={roles:{},personas:{},homes:{},like:{}};
/** The menus of these members, the preferred one first. */
const menusOf=(members,first)=>{
 const out=first?[first]:[];
 for(const member of members){
  for(const card of oldCards)if(card.persona===member&&!out.includes(card.menu))out.push(card.menu);
  const own=nav.personas[member];if(own&&!out.includes(own))out.push(own);
 }
 return out.filter(menu=>nav.roles[menu]);
};
/** Every group of these menus once (by its English name), every screen and link once. */
const merge=menus=>{
 const groups=[],byName=new Map(),ids=new Set(),links=new Set();
 for(const menu of menus)for(const group of nav.roles[menu].groups){
  let target=byName.get(group.en);
  if(!target){target={en:group.en,fr:group.fr,ids:[]};byName.set(group.en,target);groups.push(target);}
  for(const id of group.ids)if(!ids.has(id)){ids.add(id);target.ids.push(id);}
  for(const link of group.links??[])if(!links.has(link.href)){links.add(link.href);(target.links??=[]).push(link);}
 }
 return groups.filter(group=>group.ids.length||group.links?.length);
};
const homeAreaOf=homeArea;
const cards=[];
for(const row of rows){
 const spec=JOBS[row.key];if(!spec)throw new Error(`no French name for ${row.key}`);
 const mine=oldCards.filter(card=>row.own.includes(card.persona));
 const main=(spec[1]?mine.find(card=>card.id===spec[1]):mine[0]);if(!main)throw new Error(`${row.key}: no member sign-in card to take the home from`);
 const slug=row.key.slice(3),profile=`JOB-${slug.toUpperCase()}`;
 const base=merge(menusOf(row.own,main.menu)),second=merge(menusOf([...row.own,...row.head],main.menu));
 const differs=JSON.stringify(base)!==JSON.stringify(second);
 job.roles[profile]={name:row.label,groups:base};job.personas[row.key]=profile;job.like[profile]=main.menu;
 if(differs){job.roles[`${profile}-2`]={name:`${row.label}, department head`,groups:second};job.like[`${profile}-2`]=main.menu;}
 job.personas[`${row.key}2`]=differs?`${profile}-2`:profile;
 const homeArea=homeAreaOf(main.home);
 if(!homeArea)throw new Error(`${row.key}: home ${main.home} is not a work area`);
 job.homes[profile]=homeArea;if(differs)job.homes[`${profile}-2`]=homeArea;
 const headed=row.head.length>0;
 cards.push({id:`job-${slug}`,persona:row.key,area:homeArea,menu:profile,en:row.label,fr:spec[0],like:main.id,second:false});
 cards.push({id:`job-${slug}-2`,persona:`${row.key}2`,area:homeArea,menu:job.personas[`${row.key}2`],en:`${row.label}, ${headed?"department head":"colleague"}`,fr:`${spec[0]}, ${headed?"chef de service":"collègue"}`,like:main.id,second:true});
}
const text=value=>JSON.stringify(value,null,1)+"\n";
const out=[[JOBNAV,text(job)],[CARDS,text(cards)]];
if(process.argv.includes("--check")){
 const stale=out.filter(([file,body])=>fs.readFileSync(file,"utf8").replace(/\r\n/g,"\n")!==body).map(([file])=>file);
 if(stale.length){console.error(`out of date: ${stale.join(", ")}; run node tools/build_job_menus.mjs`);process.exit(1);}
}else{
 for(const [file,body] of out)fs.writeFileSync(file,body);
 console.log(`${rows.length} jobs, ${cards.length} sign-in cards, ${Object.keys(job.roles).length} menus`);
}
