// Checks of the self-registration form and of the hospital's own intake questions.
// Types only: the code and the reasons are in arrivals.mjs; a change there is made here too.
export type SelfQuestion={questionId:string;pointId:string|null;position:number;promptEn:string;promptFr:string;answerKind:"TEXT"|"YES_NO"|"CHOICE";choices:{en:string;fr:string}[];required:boolean;active:boolean;revision:number};
export const ANSWER_KINDS:readonly ["TEXT","YES_NO","CHOICE"];
export function selfAnswers(questions:SelfQuestion[],values:Record<string,string>,name:string,phone:string):{error:null|"name"|"phone"|"answer";field:string|null;answers:{questionId:string;value:string}[]};
export type QuestionDraft={position:string|number;promptEn:string;promptFr:string;answerKind:string;choices:string;required:boolean};
export function questionDraft(d:QuestionDraft):{error:string;value?:undefined}|{error:null;value:{position:number;promptEn:string;promptFr:string;answerKind:"TEXT"|"YES_NO"|"CHOICE";choices:{en:string;fr:string}[];required:boolean}};
export function arrivalStage(a:{state:string;admission:string|null;queueState:string|null}):string;
