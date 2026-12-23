export type Condition={id:string;code:string;status:string;labelEn:string;labelFr:string;notifyWithinHours:number;icdPrefixes?:string[]};
export function conditionFor(code:string,conditions:Condition[]):Condition|null;
export function diagnosisSource(id:string):string;
