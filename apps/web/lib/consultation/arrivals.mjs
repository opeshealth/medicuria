/**
 * Pure rules for consultation-point arrivals (M03, V484) shared by the public self-registration page, the staff arrivals desk and the
 * administrator's intake questions. The server checks everything again; these rules only stop an incomplete form before it is sent.
 */
export const ANSWER_KINDS=Object.freeze(["TEXT","YES_NO","CHOICE"]);
const PHONE=/^\+?[0-9 ]{6,20}$/;
const SAFE=/^[^\u0000-\u001f\u007f<>]*$/;

/** Checks the person's details and answers against the facility's questions; returns the answers to send or the first field in error. */
export function selfAnswers(questions,values,name,phone){
 const trimmed=String(name??"").trim();
 if(!trimmed||trimmed.length>200||!SAFE.test(trimmed))return {error:"name",field:"name",answers:[]};
 const p=String(phone??"").trim();
 if(p&&!PHONE.test(p))return {error:"phone",field:"phone",answers:[]};
 const answers=[];
 for(const q of questions??[]){
  const v=String(values?.[q.questionId]??"").trim();
  if(!v){if(q.required)return {error:"answer",field:q.questionId,answers:[]};continue;}
  if(v.length>200||!SAFE.test(v))return {error:"answer",field:q.questionId,answers:[]};
  if(q.answerKind==="YES_NO"&&v!=="YES"&&v!=="NO")return {error:"answer",field:q.questionId,answers:[]};
  if(q.answerKind==="CHOICE"&&!(/^[0-9]{1,2}$/.test(v)&&Number(v)<(q.choices?.length??0)))return {error:"answer",field:q.questionId,answers:[]};
  answers.push({questionId:q.questionId,value:v});
 }
 return {error:null,field:null,answers};
}

/** A question as the administrator typed it, or the first field in error. Choices are one per line, "English | Français". */
export function questionDraft(d){
 const position=Number(d.position);
 if(!Number.isInteger(position)||position<1||position>99)return {error:"position"};
 const en=String(d.promptEn??"").trim(),fr=String(d.promptFr??"").trim();
 if(!en||en.length>200||!SAFE.test(en))return {error:"promptEn"};
 if(!fr||fr.length>200||!SAFE.test(fr))return {error:"promptFr"};
 if(!ANSWER_KINDS.includes(d.answerKind))return {error:"answerKind"};
 const choices=d.answerKind==="CHOICE"?String(d.choices??"").split("\n").map(l=>l.trim()).filter(Boolean).map(l=>{const [a,b]=l.split("|").map(x=>(x??"").trim());return {en:a,fr:b||a};}):[];
 if(d.answerKind==="CHOICE"&&(choices.length<1||choices.length>12||choices.some(c=>!c.en||c.en.length>80||c.fr.length>80||!SAFE.test(c.en)||!SAFE.test(c.fr))))return {error:"choices"};
 return {error:null,value:{position,promptEn:en,promptFr:fr,answerKind:d.answerKind,choices,required:Boolean(d.required)}};
}

/** Where an arrival stands, in the words staff use: identity to confirm, waiting for the queue gate, in the queue, or ended. */
export function arrivalStage(a){
 if(a.state==="CANCELLED")return "CANCELLED";
 if(a.state==="AWAITING_IDENTITY")return "IDENTITY";
 if(a.queueState)return a.queueState;
 if(a.admission&&a.admission!=="QUEUED")return a.admission;
 return "REGISTERED";
}
