/**
 * Protects the template editor from late or wrong answers: an answer for another template or an earlier selection is dropped.
 * "Saved" is shown only after the stored template was read back and matches the identity and version asked for.
 */
import type {Item,StoredDefinition} from "./template-designer";

export type DefinitionRequest={id:string;generation:number};

/** Keeps asynchronous definitions bound to the selected template and session. */
export class DefinitionRequests {
 private generation=0;
 private id="";
 begin(id:string):DefinitionRequest{this.id=id;return {id,generation:++this.generation};}
 capture():DefinitionRequest{return {id:this.id,generation:this.generation};}
 current(request:DefinitionRequest):boolean{return request.id===this.id&&request.generation===this.generation;}
 invalidate():void{this.id="";this.generation++;}
}

function ordered(value:unknown):unknown{
 if(Array.isArray(value))return value.map(ordered);
 if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).filter(([,entry])=>entry!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([key,entry])=>[key,ordered(entry)]));
 return value;
}

/** A comparison key, never a client-chosen server content digest. */
export function editorValueKey(value:unknown):string{return JSON.stringify(ordered(value));}

export function isTemplateItem(value:unknown,id?:string,version?:number):value is Item{
 if(!value||typeof value!=="object")return false;
 const item=value as Item;
 return typeof item.id==="string"&&item.id.length>0&&(!id||item.id===id)&&item.recordType==="TEMPLATE"&&typeof item.status==="string"&&Number.isSafeInteger(item.version)&&item.version>0&&(version===undefined||item.version===version)&&!!item.fields&&typeof item.fields==="object"&&!Array.isArray(item.fields);
}

/** Validate readback identity/version and editor shape before using it or reporting saved. */
export function isStoredDefinition(value:unknown,item:Item,exactVersion=false):value is StoredDefinition{
 if(!value||typeof value!=="object")return false;
 const stored=value as StoredDefinition;
 if(stored.itemId!==item.id||!Number.isSafeInteger(stored.definitionVersion)||stored.definitionVersion<1||stored.definitionVersion>item.version||(exactVersion&&stored.definitionVersion!==item.version))return false;
 if(typeof stored.contentDigest!=="string"||!/^[a-f0-9]{64}$/.test(stored.contentDigest)||typeof stored.fieldSchemaDigest!=="string"||!/^[a-f0-9]{64}$/.test(stored.fieldSchemaDigest)||typeof stored.renderVersion!=="string"||!stored.renderVersion||stored.storageRef!==`m31-template-definition:${item.id}:${stored.definitionVersion}`)return false;
 const definition=stored.definition;
 if(!definition||typeof definition.schemaVersion!=="string"||!Array.isArray(definition.sections))return false;
 return definition.sections.every(section=>section&&typeof section.key==="string"&&section.title&&typeof section.title.en==="string"&&typeof section.title.fr==="string"&&Array.isArray(section.fields)&&section.fields.every(field=>field&&typeof field.key==="string"&&["text","textarea","number","date","datetime","select","checkbox"].includes(field.type)&&field.label&&typeof field.label.en==="string"&&typeof field.label.fr==="string"&&(!field.options||Array.isArray(field.options)&&field.options.every(option=>option&&typeof option.value==="string"&&option.label&&typeof option.label.en==="string"&&typeof option.label.fr==="string"))));
}

/** Language-line buffers retain partial input; incomplete or duplicate keys cannot be silently dropped on save. */
export function languageLinesComplete(text:string):boolean{
 const seen=new Set<string>();
 for(const line of text.split("\n")){
  if(!line.trim())continue;
  const separator=line.indexOf("=");
  if(separator<1)return false;
  const key=line.slice(0,separator).trim();
  if(!key||seen.has(key))return false;
  seen.add(key);
 }
 return true;
}
