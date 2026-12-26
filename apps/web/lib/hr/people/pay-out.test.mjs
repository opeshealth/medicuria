/** An approved advance waits for its money to be handed over; the button appears then, and only then. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;return next(name+".ts",context);}}});
const {loadRows}=await import("./source.ts");
const {col,offersFor}=await import("./model.ts");
test("approved money that nobody handed over is offered to the payroll officer and the HR officer",async()=>{
 const one=(id,kind,paidOutAt)=>({id,kind,status:"APPROVED",version:2,totalAmount:"20000",leftAmount:"20000",monthlyAmount:"5000",paidOutAt});
 const was=globalThis.fetch,items=[one("a","ADVANCE",null),one("b","ADVANCE","2026-12-20T10:00:00Z"),one("c","LOAN",null),one("d","COURT_ORDER",null)];
 globalThis.fetch=async()=>new Response(JSON.stringify({items,page:0,size:100,total:4}),{status:200,headers:{"content-type":"application/json"}});
 let r;try{r=await loadRows("advances");}finally{globalThis.fetch=was;}
 const rows=r.rows??r.data?.rows??r.data??r;
 assert.deepEqual(rows.map(x=>[x.id,x.status]),[["a","APPROVED"],["b","RECOVERING"],["c","APPROVED"],["d","RECOVERING"]]);
 for(const role of ["payroll","officer","manager"])assert.ok(offersFor(col("advances"),"APPROVED",role,false).some(a=>a.k==="pay"),role);
 for(const role of ["director","head","self"])assert.ok(!offersFor(col("advances"),"APPROVED",role,false).some(a=>a.k==="pay"),role);
});
