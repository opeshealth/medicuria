/**
 * The document store (operations V1140, contracts/openapi/medicuria-operations-document-store-v1.yaml): images and attachments kept on the
 * hospital's backup server or backup drive. The browser sends the file once (base64) with its SHA-256; the service checks the size and
 * type settings, permission and facility, and re-checks the hash on every download. One command id per intent, so a retry after a lost
 * reply stores nothing twice. Nothing is deleted: a retraction is a new document naming the retracted one.
 */
import {LOST_CODE} from "../answer-lost";
import {answerLostText} from "../clinical/server-message";
import {call as operations,OperationsError} from "../facility-configuration/api";
import {uuidV4} from "../uuid";

/** Mirrors DocumentStore.OWNERS in operations-core (the one list); the service refuses any other. */
export type DocumentOwner="portal-message"|"ed-case"|"incident"|"imaging-study"|"blood-register"|"ward-record";
export type StoredDocument={documentId:string;owner:DocumentOwner;subject:string;fileName:string|null;mediaType:string|null;sizeBytes:number|null;sha256:string|null;
 retracts:string|null;retracted:boolean;note:string|null;uploadedBy:string;uploadedAt:string};
export type DocumentList={documents:StoredDocument[];maxBytes:number;mediaTypes:string[];storeReady:boolean};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** A subject the service accepts (letters, digits and . _ : | -, at most 120). Anything else is not sent. */
export const validSubject=(s:string)=>/^[A-Za-z0-9._:|-]{1,120}$/.test(s);

export async function listDocuments(owner:DocumentOwner,subject:string):Promise<{ok:true;list:DocumentList}|{ok:false;code:string}>{
 if(!validSubject(subject))return {ok:false,code:"invalid_document"};
 try{
  const raw=await operations<Partial<DocumentList>>("documents?owner="+encodeURIComponent(owner)+"&subject="+encodeURIComponent(subject));
  return {ok:true,list:{documents:Array.isArray(raw.documents)?raw.documents.filter(d=>d&&UUID.test(d.documentId)):[],maxBytes:Number(raw.maxBytes)||0,
   mediaTypes:Array.isArray(raw.mediaTypes)?raw.mediaTypes.filter(t=>typeof t==="string"):[],storeReady:raw.storeReady===true}};
 }catch(e){return {ok:false,code:e instanceof OperationsError?e.message:"unavailable"};}
}
export const documentHref=(id:string)=>UUID.test(id)?"/api/operations/proxy/documents/"+id.toLowerCase()+"/file":"#";

const intents=new Map<string,string>();
const once=(intent:string)=>{let c=intents.get(intent);if(!c){c=uuidV4();intents.set(intent,c);}return c;};
async function hex(buf:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");}
function b64(buf:ArrayBuffer){let s="";const b=new Uint8Array(buf);for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode(...b.subarray(i,i+0x8000));return btoa(s);}

/** Checks done here only to answer at once; the service decides. */
export function checkFile(file:File,list:Pick<DocumentList,"maxBytes"|"mediaTypes">):string|null{
 if(!file||!file.size)return "invalid_document";
 if(list.maxBytes&&file.size>list.maxBytes)return "document_too_large";
 if(list.mediaTypes.length&&!list.mediaTypes.includes((file.type||"").toLowerCase()))return "document_type_refused";
 return null;
}
export async function storeDocument(owner:DocumentOwner,subject:string,file:File,opts?:{note?:string;retracts?:string}):Promise<{ok:true;document:StoredDocument}|{ok:false;code:string}>{
 if(!validSubject(subject)||!file||!file.size)return {ok:false,code:"invalid_document"};
 const buf=await file.arrayBuffer();const digest=await hex(buf);
 const intent=["store",owner,subject,digest,file.name,opts?.retracts??"",opts?.note??""].join("|");
 try{
  const document=await operations<StoredDocument>("documents",{method:"POST",body:{commandId:once(intent),owner,subject,
   fileName:file.name.replace(/[\\/\u0000-\u001f]/g,"_").slice(0,200)||"file",mediaType:(file.type||"application/octet-stream").toLowerCase(),
   contentBase64:b64(buf),contentSha256:digest,retracts:opts?.retracts??null,note:opts?.note?.trim().slice(0,300)||null}});
  intents.delete(intent);
  return {ok:true,document};
 }catch(e){
  const code=e instanceof OperationsError?e.message:"unavailable";
  // Keep the command id only when the reply may have been lost, so the retry is the same command.
  if(!/unavailable|answer_lost|^5/.test(code))intents.delete(intent);
  return {ok:false,code};
 }
}

/** Retract a document with no replacement file: a new metadata-only row naming it, with the reason (at least 5 characters). */
export async function retractDocument(owner:DocumentOwner,subject:string,documentId:string,reason:string):Promise<{ok:true}|{ok:false;code:string}>{
 const why=reason.trim();
 if(!validSubject(subject)||!UUID.test(documentId))return {ok:false,code:"invalid_document"};
 if(why.length<5)return {ok:false,code:"reason_required"};
 const intent=["retract",owner,subject,documentId,why].join("|");
 try{await operations("documents",{method:"POST",body:{commandId:once(intent),owner,subject,retracts:documentId,note:why.slice(0,300)}});intents.delete(intent);return {ok:true};}
 catch(e){const code=e instanceof OperationsError?e.message:"unavailable";if(!/unavailable|answer_lost|^5/.test(code))intents.delete(intent);return {ok:false,code};}
}
const WORDS={
 en:{invalid_document:"This file cannot be stored. Choose another file.",document_too_large:"The file is larger than this hospital allows.",
  document_type_refused:"This type of file is not accepted here.",content_digest_mismatch:"The file changed while it was being sent. Try again.",
  document_store_not_configured:"No backup drive or backup server is set for documents yet. Ask IT.",document_store_unavailable:"The backup drive or backup server for documents cannot be reached. Ask IT.",
  document_integrity_failed:"The stored file no longer matches what was saved. It is not shown. Tell IT.",idempotency_collision:"This upload was already sent with different details. Choose the file again.",
  not_found:"Not found.",forbidden:"Your role cannot do this here.",permission_denied:"Your role cannot do this here.",unavailable:"The document store could not be reached. Nothing was saved. Try again.",reason_required:"Say why, in at least 5 characters."},
 fr:{invalid_document:"Ce fichier ne peut pas être conservé. Choisissez un autre fichier.",document_too_large:"Le fichier dépasse la taille autorisée par l’hôpital.",
  document_type_refused:"Ce type de fichier n’est pas accepté ici.",content_digest_mismatch:"Le fichier a changé pendant l’envoi. Réessayez.",
  document_store_not_configured:"Aucun disque ou serveur de sauvegarde n’est encore défini pour les documents. Contactez l’informatique.",document_store_unavailable:"Le disque ou serveur de sauvegarde des documents est injoignable. Contactez l’informatique.",
  document_integrity_failed:"Le fichier conservé ne correspond plus à ce qui a été enregistré. Il n’est pas affiché. Prévenez l’informatique.",idempotency_collision:"Cet envoi a déjà été fait avec d’autres détails. Choisissez de nouveau le fichier.",
  not_found:"Introuvable.",forbidden:"Votre rôle ne permet pas cette action ici.",permission_denied:"Votre rôle ne permet pas cette action ici.",unavailable:"Le stockage des documents est injoignable. Rien n’a été enregistré. Réessayez.",reason_required:"Indiquez pourquoi, en au moins 5 caractères."}
} as const;
export function documentError(code:string,lang:"en"|"fr"):string{
 if(LOST_CODE.test(code))return answerLostText(lang);
 const w=WORDS[lang] as Record<string,string>;
 return w[code]??(/^(4|5)\d\d$|unavailable|upstream/.test(code)?w.unavailable:w.forbidden);
}
export function sizeText(n:number|null|undefined,lang:"en"|"fr"){
 if(n==null)return "—";
 const u=lang==="fr"?["o","Ko","Mo"]:["B","KB","MB"];
 return n<1024?n+" "+u[0]:n<1048576?(n/1024).toFixed(0)+" "+u[1]:(n/1048576).toFixed(1).replace(".",lang==="fr"?",":".")+" "+u[2];
}
