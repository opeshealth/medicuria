export type StoredEditorNote = {
 id:string;
 title:string;
 body:string;
 sections:Record<string,string>;
};

export type EditorDraft = {
 title:string;
 body:string;
 sections:Record<string,string>;
 amendmentBody:string;
};

export type SavedNotePart = {field:"title"|"body"|"amendment"|"section"|"none";section?:string};

/** Reconcile an acknowledged server readback without discarding other local
 * fields. This state remains in memory; persisted text goes through note APIs. */
export function reconcileNoteDraft(previous:StoredEditorNote,incoming:StoredEditorNote,draft:EditorDraft,saved:SavedNotePart):EditorDraft {
 if(previous.id!==incoming.id)return {title:incoming.title,body:incoming.body,sections:{},amendmentBody:incoming.body};
 const sections:Record<string,string>={};
 for(const [key,value] of Object.entries(draft.sections)){
  if(saved.field==="section"&&saved.section===key)continue;
  if(value!==(previous.sections[key]??"")&&value!==(incoming.sections[key]??""))sections[key]=value;
 }
 return {
  title:saved.field==="title"||draft.title===previous.title?incoming.title:draft.title,
  body:saved.field==="body"||draft.body===previous.body?incoming.body:draft.body,
  sections,
  amendmentBody:saved.field==="amendment"||draft.amendmentBody===previous.body?incoming.body:draft.amendmentBody
 };
}

export function noteDraftChanged(note:StoredEditorNote,draft:EditorDraft):boolean {
 return draft.title!==note.title||draft.body!==note.body||Object.entries(draft.sections).some(([key,value])=>value!==(note.sections[key]??""));
}

export function savedNotePart(operation:string,inputs:Record<string,string>):SavedNotePart {
 switch(operation){
  case "note.title_draft":return {field:"title"};
  case "note.write_draft":return {field:"body"};
  case "note.update_amendment":return {field:"amendment"};
  case "note.set_section":
  case "note.remove_section":return {field:"section",section:inputs.section};
  default:return {field:"none"};
 }
}
