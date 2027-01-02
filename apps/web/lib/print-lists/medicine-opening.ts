/**
 * One applied opening stock file of medicines on paper (pharmacy-core GET opening-stock/{id}/printed). Pure: the service's answer in, a sheet out.
 * Nothing is made up: a line without a cost prints a dash, and quantities of different units are never added together.
 */
import type {Cell,Lang,Sheet} from "../../components/print-lists/types";

type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v).trim();
const num=(v:unknown,l:Lang)=>s(v)===""||!Number.isFinite(Number(v))?null:new Intl.NumberFormat(l==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:4}).format(Number(v));
/** A date-only value as DD/MM/YYYY, never shifted by a time zone; a time stamp keeps its day as the service wrote it. */
const day=(v:unknown)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s(v));return m?m[3]+"/"+m[2]+"/"+m[1]:null;};
const JOB:Record<string,[string,string]>={UPLOADER:["the person who sent it in","la personne qui l’a envoyé"],HEAD_PHARMACIST:["Head pharmacist","Pharmacien responsable"],PHARMACIST:["Pharmacist","Pharmacien"],
 HOSPITAL_DIRECTOR:["Hospital director","Directeur de l’hôpital"],ADMINISTRATOR:["Administrator","Administrateur"]};
export const medicineOpeningReference=(id:unknown)=>"MED-"+s(id).replaceAll("-","").slice(0,8).toUpperCase();

export function medicineOpeningSheet(answer:{file?:Row|null;rows?:Row[]}|null,l:Lang):Sheet{
 const fr=l==="fr",t=(en:string,f:string)=>fr?f:en,file=answer?.file??null,rows=Array.isArray(answer?.rows)?answer.rows:[];
 const cols:Sheet["cols"]=[{label:["Line","Ligne"],width:"5%",align:"right"},{label:["Code","Code"],width:"12%",nowrap:true},{label:["Medicine","Médicament"],width:"27%"},{label:["Unit","Unité"],width:"7%"},{label:["Batch","Lot"],width:"11%"},
  {label:["Expiry","Péremption"],width:"9%",nowrap:true},{label:["Quantity","Quantité"],width:"8%",align:"right"},{label:["Location","Emplacement"],width:"9%"},{label:["Unit cost","Coût unitaire"],width:"7%",align:"right"},{label:["Controlled","Contrôlé"]}];
 if(!file||s(file.state)!=="APPLIED")return {cols,sections:[{rows:[]}],notes:[t("There is no applied opening stock file of medicines to print.","Aucun fichier de stock d’ouverture de médicaments appliqué à imprimer.")]};
 const controlled=Number(file.controlledLines)||0,unvalued=Number(file.unvaluedLines)||0;
 return {
  cols,
  sections:[{rows:rows.map((r):Cell[]=>[Number(r.line),s(r.code),s(r.name),s(r.unit),s(r.batch),day(r.expiryDate),num(r.quantity,l),s(r.location),num(r.unitCost,l),r.controlled===true?t("Yes","Oui"):null])}],
  facts:[[t("Reference","Référence"),s(file.reference)||medicineOpeningReference(file.importId)],[t("File","Fichier"),s(file.fileName)],[t("Sent in on","Envoyé le"),day(file.uploadedAt)??"—"],[t("Applied on","Appliqué le"),day(file.decidedAt)??"—"],
   [t("Applied by","Appliqué par"),(JOB[s(file.decidedAs)]??["—","—"])[fr?1:0]],[t("Lines","Lignes"),String(Number(file.rowCount)||rows.length)],[t("New batches","Nouveaux lots"),String(Number(file.newBatches)||0)],
   [t("Lines of controlled medicines","Lignes de médicaments contrôlés"),String(controlled)],...(s(file.totalValue)?[[t("Total cost (hospital’s currency)","Coût total (devise de l’hôpital)"),num(file.totalValue,l)??"—"] as [string,string]]:[])],
  notes:[t("Every line entered the pharmacy’s stock register as an approved receipt with the reason Opening stock, under the reference above.","Chaque ligne est entrée au registre de stock de la pharmacie comme réception approuvée, avec le motif Stock d’ouverture, sous la référence ci-dessus."),
   ...(controlled?[t("The lines of controlled medicines stand in the controlled medicines register with the person who sent the file in and the person who applied it.","Les lignes de médicaments contrôlés figurent au registre des médicaments contrôlés, avec la personne qui a envoyé le fichier et celle qui l’a appliqué.")]:[]),
   ...(unvalued?[t(unvalued+" line(s) without a unit cost: they are not counted in the total cost.",unvalued+" ligne(s) sans coût unitaire : elles ne sont pas comptées dans le coût total.")]:[]),
   t("File fingerprint (SHA-256): ","Empreinte du fichier (SHA-256) : ")+s(file.fileSha256)],
 };
}
