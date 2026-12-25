/**
 * The three steps that save a new document as a draft note of the visit: create, title, text. Each step is one command with its own id and the visit
 * revision it was read at. Kept here so the doctor's and the nurse's form repeat a step in the same way after a refusal or a lost answer.
 */
export type Draft={/** The visit and kind of document. */place:string;/** What was written. */text:string;noteId:string;ids:string[];/** The first step not confirmed yet. */next:number;
 /** The visit revision to send; null: read it again first. */revision:number|null};

/**
 * The command set for what is on the form now. The same words keep their ids, so a press after a lost answer writes nothing twice. Changed words for
 * the same document go into the draft already begun: a second one would leave an empty draft behind.
 */
export function draftFor(old:Draft|null,place:string,text:string,newId:()=>string):Draft{
 if(!old||old.place!==place)return {place,text,noteId:newId(),ids:[newId(),newId(),newId(),newId()],next:0,revision:null};
 if(old.text===text)return old;
 // Created already: title and text are sent again, at the revision read now. Not confirmed yet: the creation is repeated exactly as it was sent.
 return {...old,text,ids:[old.ids[0],newId(),newId(),newId()],next:Math.min(old.next,1),revision:old.next>0?null:old.revision};
}
/**
 * After a step that was not confirmed. A lost answer (no answer, 5xx) or an ended session keeps ids and revision: the next press sends the very same
 * command. A refusal wrote nothing, so new ids are taken; and when the visit had changed meanwhile (409) its revision is read again, or every further
 * press would be refused for the same reason.
 */
export function afterStep(draft:Draft,status:number,newId:()=>string):void{
 if(status<400||status===401||status>=500)return;
 for(let i=draft.next;i<draft.ids.length;i++)draft.ids[i]=newId();
 if(status===409)draft.revision=null;
}
