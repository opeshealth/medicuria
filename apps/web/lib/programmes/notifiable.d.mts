// Whether a diagnosis or laboratory result is on the hospital's list of diseases to report.
// Types only: the code and the reasons are in notifiable.mjs; a change there is made here too.
export type Condition={id:string;code:string;status:string;labelEn:string;labelFr:string;notifyWithinHours:number;icdPrefixes?:string[]};
export function conditionFor(code:string,conditions:Condition[]):Condition|null;
export function diagnosisSource(id:string):string;
export type ResultWords={testCode:string;analyteCode:string;value:string};
export function resultSource(id:string):string;
export function maySuggest(result:ResultWords|null|undefined):boolean;
export function conditionForResult(result:ResultWords,conditions:Condition[]):Condition|null;
