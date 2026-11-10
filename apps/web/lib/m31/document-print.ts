/** M31 document print: bilingual strings and pure helpers (no I/O). Authorisation is always decided server-side (m31:print). */
export type Locale="en"|"fr";
export type VersionRow={document_version:number|string;disposition:string;content_digest:string;occurred_at:string;
 language:string|null;retention_code:string|null;render_version:string|null;field_schema_digest:string|null;
 signature_ref:string|null;previous_ref:string|null};
export type PrintRow={print_sequence:number|string;document_version:number|string;language:string;purpose:string;
 render_version:string|null;field_schema_digest:string|null;actor_id:string;printed_at:string;content_digest:string};
export type PrintDetails={itemId:string;rows:VersionRow[];printEvents?:PrintRow[]};

export const STRINGS:Record<Locale,Record<string,string>>={
 en:{
  heading:"Print this document",
  intro:"Printing records an immutable, audited print event for the latest signed version. Unsigned or unbound documents cannot be printed.",
  lineage:"Version lineage",prior:"Prior prints",none:"No prints recorded yet.",loading:"Loading authorised details…",
  noLineage:"No signed version exists, so this document cannot be printed.",
  version:"Version",disposition:"Disposition",digest:"Content digest",signedAt:"Recorded",language:"Language",
  render:"Render version",schema:"Field-schema digest",retention:"Retention code",purpose:"Print purpose (required)",
  sequence:"Print #",printedAt:"Printed",by:"By",
  review:"Review print",confirmTitle:"Confirm print",
  confirmBody:"This will record a permanent print event for version {v} ({lang}, render {r}). It cannot be undone or edited.",
  confirm:"Confirm and record print",cancel:"Cancel",busy:"Recording…",
  done:"Print event recorded. Reference the print number below.",
  forbidden:"You do not have permission to print documents (m31:print).",
  unavailable:"Details are unavailable right now. Try again.",failed:"Print was not recorded: ",
  notPrintable:"This document version has no render binding and cannot be printed.",
  retry:"Retry"},
 fr:{
  heading:"Imprimer ce document",
  intro:"L'impression enregistre un événement d'impression immuable et audité pour la dernière version signée. Un document non signé ou sans liaison de rendu ne peut pas être imprimé.",
  lineage:"Historique des versions",prior:"Impressions précédentes",none:"Aucune impression enregistrée.",loading:"Chargement des détails autorisés…",
  noLineage:"Aucune version signée n'existe : ce document ne peut pas être imprimé.",
  version:"Version",disposition:"Disposition",digest:"Empreinte du contenu",signedAt:"Enregistré",language:"Langue",
  render:"Version de rendu",schema:"Empreinte du schéma de champs",retention:"Code de conservation",purpose:"Motif d'impression (obligatoire)",
  sequence:"Impression n°",printedAt:"Imprimé",by:"Par",
  review:"Vérifier l'impression",confirmTitle:"Confirmer l'impression",
  confirmBody:"Un événement d'impression permanent sera enregistré pour la version {v} ({lang}, rendu {r}). Il ne peut ni être annulé ni modifié.",
  confirm:"Confirmer et enregistrer",cancel:"Annuler",busy:"Enregistrement…",
  done:"Événement d'impression enregistré. Reportez-vous au numéro ci-dessous.",
  forbidden:"Vous n'avez pas l'autorisation d'imprimer des documents (m31:print).",
  unavailable:"Les détails sont indisponibles. Réessayez.",failed:"L'impression n'a pas été enregistrée : ",
  notPrintable:"Cette version n'a pas de liaison de rendu et ne peut pas être imprimée.",
  retry:"Réessayer"}
};

/** Latest SIGNED/RESIGNED version (rows arrive newest first, but do not rely on it). */
export function latestSigned(rows:VersionRow[]):VersionRow|null{
 const signed=rows.filter(r=>r.disposition==="SIGNED"||r.disposition==="RESIGNED");
 if(signed.length===0)return null;
 return signed.reduce((a,b)=>Number(b.document_version)>Number(a.document_version)?b:a);
}
/** A version is printable only when it carries language and a render binding (server enforces the same). */
export function printable(v:VersionRow|null):boolean{
 return !!v&&(v.language==="en"||v.language==="fr")&&!!v.render_version&&!!v.field_schema_digest;
}
export function fill(text:string,vars:Record<string,string>):string{
 return text.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??"");
}
export function validPurpose(p:string):boolean{
 const t=p.trim();return t.length>=1&&t.length<=2048&&![...t].some(c=>c.charCodeAt(0)<32);
}
export function errorKind(e:unknown):"forbidden"|"other"{
 const m=e instanceof Error?e.message:"";
 return m==="capability_denied"||m==="forbidden"||(e as {status?:number})?.status===403?"forbidden":"other";
}
