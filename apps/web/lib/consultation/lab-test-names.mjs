/**
 * Laboratory test names for the consultation chart. A name is shown only when the laboratory service gave one (on the order
 * row or in the hospital's active test list); otherwise the test's own code is shown, as before. Nothing is guessed.
 */

const text=v=>typeof v==="string"&&v.trim()?v.trim():"";

/** Code to name, from the active versions of the laboratory test list (config/TEST). Unknown shape gives an empty map. */
export function testNameMap(versions){
 const map={};
 if(!Array.isArray(versions))return map;
 for(const v of versions){
  if(!v||typeof v!=="object")continue;
  const code=text(v.testCode),name=text(v.display);
  if(code&&name&&(!v.status||v.status==="ACTIVE"))map[code]=name;
 }
 return map;
}

/** The tests of one order row: [{code,name}] where name is the service's own name when it sent one on the row. */
export function orderTests(row){
 const list=row&&typeof row==="object"?(Array.isArray(row.testCodes)?row.testCodes:row.tests):null;
 if(!Array.isArray(list))return [];
 return list.map(x=>typeof x==="string"?{code:text(x),name:""}
  :x&&typeof x==="object"?{code:text(x.testCode)||text(x.code),name:text(x.display)||text(x.testDisplay)||text(x.name)}:{code:"",name:""})
  .filter(t=>t.code||t.name);
}

/** The words shown for one test: its name from the row, then from the test list, then its code. */
export function testLabel(test,names){
 if(typeof test==="string")return (names&&text(names[test]))||test;
 if(!test||typeof test!=="object")return "";
 return text(test.name)||(names&&text(names[test.code]))||text(test.code);
}
