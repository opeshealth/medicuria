/**
 * What a pharmacy row shows for its medicine. Orders and batches carry the id of the medicines-list entry they were written with; the name
 * comes from that list. When there is no name the row shows the start of the code on the record and says why, so two rows never look the
 * same and nothing is invented. `state`: "reading", "ready" (the whole list was read), "failed" (it could not be read), "refused".
 */
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const WHY={reading:["reading the name","lecture du nom"],ready:["not in the medicines list","absent de la liste des médicaments"],
 failed:["name could not be read","nom impossible à lire"],refused:["no access to the medicines list","pas d’accès à la liste des médicaments"]};
export function medicineLabel(names,code,state,lang){
 const k=code===null||code===undefined?"":String(code);
 if(!k)return "—";
 const name=names?.[k.toLowerCase()];
 if(name)return name;
 if(!ID.test(k))return k;
 return "Code "+k.slice(0,8).toUpperCase()+(lang==="fr"?" : ":": ")+(WHY[state]??WHY.failed)[lang==="fr"?1:0];
}
