// Laboratory test names on the consultation page.
// Types only: the code and the reasons are in lab-test-names.mjs; a change there is made here too.
export type OrderTest={code:string;name:string};
export function testNameMap(versions:unknown):Record<string,string>;
export function orderTests(row:unknown):OrderTest[];
export function testLabel(test:OrderTest|string,names:Record<string,string>|null|undefined):string;
