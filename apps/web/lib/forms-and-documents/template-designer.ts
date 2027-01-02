// The shape of a form template (sections, fields, English and French labels) and the checks made while it is edited.
// Used by the template designer and the document screens. The operations service repeats every check when the template is saved.
export type Locale="en"|"fr";
export type Bilingual={en:string;fr:string};
export type FieldType="text"|"textarea"|"number"|"date"|"datetime"|"select"|"checkbox";
export const FIELD_TYPES:FieldType[]=["text","textarea","number","date","datetime","select","checkbox"];
export type Option={value:string;label:Bilingual};
export type TemplateField={key:string;type:FieldType;label:Bilingual;required?:boolean;binding?:string;validation?:{pattern?:string;min?:number;max?:number};options?:Option[]};
export type Section={key:string;title:Bilingual;fields:TemplateField[]};
export type Definition={schemaVersion:string;layout?:{columns:1|2};sections:Section[];strings?:{en:Record<string,string>;fr:Record<string,string>}};
export type StoredDefinition={itemId:string;definitionVersion:number;definition:Definition;contentDigest:string;fieldSchemaDigest:string;renderVersion:string;storageRef:string};
export type Item={id:string;recordType:string;status:string;version:number;fields:Record<string,string|number>};
export const blankField=(n:number):TemplateField=>({key:"field"+n,type:"text",label:{en:"",fr:""},required:false});
export const blankSection=(n:number):Section=>({key:"section"+n,title:{en:"",fr:""},fields:[blankField(1)]});
export const blankDefinition=():Definition=>({schemaVersion:"1",layout:{columns:1},sections:[blankSection(1)]});
const KEY=/^[a-z][a-zA-Z0-9_]{0,63}$/;
const BINDING=/^[A-Za-z][A-Za-z0-9_.]{0,127}$/;
const bilingualOk=(b:Bilingual)=>b.en.trim().length>0&&b.en.length<=200&&b.fr.trim().length>0&&b.fr.length<=200;
/** Same rules as the server, so problems surface while editing; the server remains authoritative. */
export function problems(d:Definition):string[]{
 const out:string[]=[];
 if(!/^[A-Za-z0-9_.:-]{1,64}$/.test(d.schemaVersion))out.push("schema");
 if(d.sections.length===0)out.push("no_sections");
 const sections=new Set<string>(),fields=new Set<string>();
 d.sections.forEach((s,i)=>{
  const at="§"+(i+1);
  if(!KEY.test(s.key)||sections.has(s.key))out.push(at+":key");
  sections.add(s.key);
  if(!bilingualOk(s.title))out.push(at+":title");
  if(s.fields.length===0)out.push(at+":no_fields");
  s.fields.forEach((f,j)=>{
   const fieldAt=at+"."+(j+1);
   if(!KEY.test(f.key)||fields.has(f.key))out.push(fieldAt+":key");
   fields.add(f.key);
   if(!bilingualOk(f.label))out.push(fieldAt+":label");
   if(f.binding&&!BINDING.test(f.binding))out.push(fieldAt+":binding");
   if(f.type==="select"&&(!f.options||f.options.length===0||f.options.some(o=>!o.value.trim()||!bilingualOk(o.label))))out.push(fieldAt+":options");
  });
 });
 return out;
}
/** Removes empty optional keys that the server schema would reject or treat as different content. */
export function normalise(d:Definition):Definition{
 return {schemaVersion:d.schemaVersion,...(d.layout?{layout:d.layout}:{}),...(d.strings?{strings:d.strings}:{}),
  sections:d.sections.map(s=>({key:s.key,title:s.title,fields:s.fields.map(f=>{
   const v=f.validation||{};
   const validation={...(v.pattern?{pattern:v.pattern}:{}),...(v.min!==undefined?{min:v.min}:{}),...(v.max!==undefined?{max:v.max}:{})};
   return {key:f.key,type:f.type,label:f.label,required:!!f.required,...(f.binding?{binding:f.binding}:{}),
    ...(Object.keys(validation).length?{validation}:{}),...(f.type==="select"?{options:f.options||[]}:{})};
  })}))};
}
export type Check={id:string;ok:boolean};
export function accessibilityChecks(d:Definition):Check[]{
 const fields=d.sections.flatMap(s=>s.fields);
 return [
  {id:"bilingual_titles",ok:d.sections.every(s=>bilingualOk(s.title))},
  {id:"bilingual_labels",ok:fields.every(f=>bilingualOk(f.label))},
  {id:"unique_keys",ok:new Set(fields.map(f=>f.key)).size===fields.length},
  {id:"select_options",ok:fields.every(f=>f.type!=="select"||(f.options||[]).length>0)}
 ];
}
export const PREVIEW_MODES=["desktop","mobile","print"] as const;
export type PreviewMode=typeof PREVIEW_MODES[number];
export const previewWidth:Record<PreviewMode,string>={desktop:"100%",mobile:"375px",print:"794px"};
export function nextAction(status:string):string|null{return ({DRAFT:"APPROVE",APPROVED:"PUBLISH",PUBLISHED:"RETIRE"} as Record<string,string>)[status]||null;}
/** Approval needs a saved definition, passing checks and every preview mode to have been opened. */
export function canApprove(stored:StoredDefinition|null,seen:ReadonlySet<PreviewMode>){
 return !!stored&&PREVIEW_MODES.every(m=>seen.has(m))&&accessibilityChecks(stored.definition).every(c=>c.ok);
}
export const STRINGS={
 en:{refresh:"Refresh",loading:"Loading authorized templates…",signin:"Verified staff sign-in required",signinLink:"Sign in with hospital identity",forbidden:"You do not have access to this information.",unavailable:"Hospital operations temporarily unavailable",
  templates:"Templates",none:"No templates are available.",newTemplate:"New template title",create:"Create draft",schema:"Version of the form layout",columns:"Layout columns",sections:"Sections",sectionKey:"Short name of the section",titleEn:"Title (English)",titleFr:"Title (French)",addSection:"Add section",removeSection:"Remove section",fields:"Fields",fieldKey:"Short name of the field",type:"Type",labelEn:"Label (English)",labelFr:"Label (French)",required:"Required",binding:"Filled in from the record",pattern:"Expected form of the answer",min:"Minimum",max:"Maximum",options:"Options (value=English|French, one per line)",addField:"Add field",removeField:"Remove field",strings:"Words of the form (name=text, one per line)",stringsEn:"English",stringsFr:"French",fix:"Fix before saving:",save:"Save template draft",saving:"Saving…",saved:"Draft saved. Digests and storage reference were recorded by the server.",failed:"Not completed: ",digest:"Content digest",renderVersion:"Render version",storageRef:"Storage reference",notDraft:"Only draft templates can be edited.",select:"Select a template.",
  preview:"Preview",desktop:"Desktop",mobile:"Mobile",print:"Print",printNow:"Print preview",sample:"Sample data (not saved)",checks:"Accessibility and language checks",check_bilingual_titles:"Every section has English and French titles",check_bilingual_labels:"Every field has English and French labels",check_unique_keys:"Field keys are unique",check_select_options:"Every list has options",noDefinition:"This template has no saved definition yet.",viewAll:"Open desktop, mobile and print before approving.",action_APPROVE:"Approve template version",action_PUBLISH:"Publish template",action_RETIRE:"Retire template",confirmTitle:"Confirm template decision",confirmBody:"This records an audited decision for version {version}. Approved content can no longer change.",confirm:"Confirm",cancel:"Cancel",busy:"Processing…",done:"Decision recorded."},
 fr:{refresh:"Actualiser",loading:"Chargement des modèles autorisés…",signin:"Connexion du personnel vérifiée requise",signinLink:"Se connecter avec l'identité hospitalière",forbidden:"Vous n'avez pas accès à ces informations.",unavailable:"Opérations hospitalières temporairement indisponibles",
  templates:"Modèles",none:"Aucun modèle disponible.",newTemplate:"Titre du nouveau modèle",create:"Créer un brouillon",schema:"Version de la présentation du formulaire",columns:"Colonnes de mise en page",sections:"Sections",sectionKey:"Nom court de la section",titleEn:"Titre (anglais)",titleFr:"Titre (français)",addSection:"Ajouter une section",removeSection:"Supprimer la section",fields:"Champs",fieldKey:"Nom court du champ",type:"Type",labelEn:"Libellé (anglais)",labelFr:"Libellé (français)",required:"Obligatoire",binding:"Rempli à partir du dossier",pattern:"Forme attendue de la réponse",min:"Minimum",max:"Maximum",options:"Options (valeur=anglais|français, une par ligne)",addField:"Ajouter un champ",removeField:"Supprimer le champ",strings:"Mots du formulaire (nom=texte, un par ligne)",stringsEn:"Anglais",stringsFr:"Français",fix:"À corriger avant d'enregistrer :",save:"Enregistrer le brouillon",saving:"Enregistrement…",saved:"Brouillon enregistré. Les empreintes et la référence de stockage ont été calculées par le serveur.",failed:"Non effectué : ",digest:"Empreinte du contenu",renderVersion:"Version de rendu",storageRef:"Référence de stockage",notDraft:"Seuls les brouillons peuvent être modifiés.",select:"Sélectionnez un modèle.",
  preview:"Aperçu",desktop:"Ordinateur",mobile:"Mobile",print:"Impression",printNow:"Imprimer l'aperçu",sample:"Données d'exemple (non enregistrées)",checks:"Contrôles d'accessibilité et de langue",check_bilingual_titles:"Chaque section a un titre en anglais et en français",check_bilingual_labels:"Chaque champ a un libellé en anglais et en français",check_unique_keys:"Les clés de champ sont uniques",check_select_options:"Chaque liste a des options",noDefinition:"Ce modèle n'a pas encore de définition enregistrée.",viewAll:"Ouvrez les aperçus ordinateur, mobile et impression avant d'approuver.",action_APPROVE:"Approuver la version du modèle",action_PUBLISH:"Publier le modèle",action_RETIRE:"Retirer le modèle",confirmTitle:"Confirmer la décision",confirmBody:"Ceci enregistre une décision auditée pour la version {version}. Le contenu approuvé ne peut plus être modifié.",confirm:"Confirmer",cancel:"Annuler",busy:"Traitement…",done:"Décision enregistrée."}
} as const;
export type Strings=Record<keyof typeof STRINGS.en,string>;
export function parseLines(text:string){const out:Record<string,string>={};text.split("\n").forEach(l=>{const i=l.indexOf("=");if(i>0)out[l.slice(0,i).trim()]=l.slice(i+1).trim();});return out;}
export function linesOf(map:Record<string,string>|undefined){return Object.entries(map||{}).map(([k,v])=>k+"="+v).join("\n");}
export function parseOptions(text:string):Option[]{return text.split("\n").map(l=>l.trim()).filter(Boolean).map(l=>{const i=l.indexOf("=");const [en,fr=""]=(i>0?l.slice(i+1):"").split("|");return {value:i>0?l.slice(0,i).trim():l,label:{en:(en||"").trim(),fr:fr.trim()}};});}
export function optionLines(options:Option[]|undefined){return (options||[]).map(o=>o.value+"="+o.label.en+"|"+o.label.fr).join("\n");}
