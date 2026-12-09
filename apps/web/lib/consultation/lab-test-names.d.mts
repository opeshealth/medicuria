export type OrderTest={code:string;name:string};
export function testNameMap(versions:unknown):Record<string,string>;
export function orderTests(row:unknown):OrderTest[];
export function testLabel(test:OrderTest|string,names:Record<string,string>|null|undefined):string;
