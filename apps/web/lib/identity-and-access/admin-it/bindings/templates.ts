/**
 * Register: templates (Forms and document templates). Steps go to the document templates of the operations service.
 */
import {call as operations} from "../../../facility-configuration/api";
import {screenPath} from "../../../app-shell/workforce-routes.mjs";
import {stateWord as word} from "../../../../components/reliability/state-words";
import {drawnWord} from "./facility-reads";
import {SPEC} from "../spec.ts";
import {fromThrown,versions,s,plain,row,stateOf,type R,type Binding} from "./shared";
import {opsTransition,opsCreate} from "./operations-calls";

const tplFields=new Map<string,R>();
/** The languages as chosen in the form ("French and English|Français et anglais"), in the reader's language; the older form's codes keep their words. */
const LANGS=SPEC.screens.templates.f.find(f=>f.k==="lang")?.opts??"";
const TPL_STATE:Record<string,string>={DRAFT:"DRAFT",APPROVED:"SUBMITTED",PUBLISHED:"PUBLISHED",RETIRED:"RETIRED"};

export const TEMPLATES:Binding={makeAt:screenPath("M31-S02")+"?forms=open",
 read:async()=>{try{const items=await operations<{id:string;recordType:string}[]>("M31/items?limit=100");
   return {ok:true,items:items.filter(i=>i.recordType==="TEMPLATE")};}catch(e){return fromThrown(e);}},
 map:(r,ctx)=>{const f=(r.fields as R)||{};versions.set("o:"+s(r.id),Number(r.version));tplFields.set(s(r.id),f);
  const name=plain(f.title)||plain(f.templateRef);
  return row(s(r.id),TPL_STATE[s(r.status)]??stateOf(r.status),
   {name,module:plain(f.description),lang:drawnWord(LANGS,s(f.language),ctx.lang)===s(f.language)?word(ctx.lang,f.language):drawnWord(LANGS,s(f.language),ctx.lang),sections:"",rules:"",
    keep:s(f.retentionPeriodMonths)?String(Math.round(Number(f.retentionPeriodMonths)/12)):""},{title:name,links:[{label:ctx.lang==="fr"?"Ouvrir l’outil de conception":"Open the designer",href:screenPath("M31-S02")},
     {label:ctx.lang==="fr"?"Aperçu":"Preview",href:screenPath("M31-S03")}]});},
 why:["Templates are designed (sections, fields, both languages) on the template designer screen; the drawn create form is not sent from here. Approve records the approval by a second person (or the author, where the hospital settings allow it), Publish puts the approved template in use, Refuse (the same rule) keeps it as refused, New version starts a draft naming the one it replaces, and Withdraw retires it.",
  "Les modèles se conçoivent (sections, champs, deux langues) sur l’écran de conception des modèles ; le formulaire de création dessiné n’est pas envoyé d’ici. Approuver enregistre l’approbation par une seconde personne (ou l’auteur, si les paramètres de l’hôpital le permettent), Publier met le modèle approuvé en service, Refuser (même règle) le garde comme refusé, Nouvelle version ouvre un brouillon qui le remplace et Retirer le retire."],
 acts:{send:{about:["This step is the approval itself, not a request for one: the template is approved when you confirm. The drawing calls it “Send for approval”.","Cette étape est l’approbation elle-même, pas une demande : le modèle est approuvé dès que vous confirmez. Le dessin l’appelle « Envoyer »."],run:async row=>opsTransition("M31",row,"APPROVE")},ok:{about:["This puts the approved template in use (the drawing calls it “Approve”).","Ceci met le modèle approuvé en service (le dessin l’appelle « Approuver »)."],run:async row=>opsTransition("M31",row,"PUBLISH")},
  retire:{noReason:true,run:async row=>opsTransition("M31",row,"RETIRE")},
  /* Refuse: second person unless the hospital allows the author (the service decides), status only; the refused template stays as evidence. */
  no:{noReason:true,run:async row=>opsTransition("M31",row,"REJECT")},
  /* New version: a new DRAFT template naming the one it supersedes, with the reason as amendment reason. */
  new:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const f=tplFields.get(row.key);if(!f)return {ok:false,code:"not_found"};
   const keep=["title","templateRef","schemaVersion","description","retentionCode","language","fieldSchemaDigest","retentionPeriodMonths","reviewBasisRef",
    "renderVersion"];
   const fields:R={};for(const k of keep)if(f[k]!=null&&f[k]!=="")fields[k]=f[k];
   fields.supersedesTemplateRef=row.key;fields.amendmentReason=s(v.why).trim().slice(0,300);
   return opsCreate("M31","TEMPLATE",fields,"new|"+row.key);}}}
};
