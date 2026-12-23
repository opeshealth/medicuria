export type Condition={id:string;code:string;status:string;labelEn:string;labelFr:string;notifyWithinHours:number;icdPrefixes?:string[]};
export function conditionFor(code:string,conditions:Condition[]):Condition|null;
export function diagnosisSource(id:string):string;
export type ResultWords={testCode:string;analyteCode:string;value:string};
export function resultSource(id:string):string;
export function maySuggest(result:ResultWords|null|undefined):boolean;
export function conditionForResult(result:ResultWords,conditions:Condition[]):Condition|null;
