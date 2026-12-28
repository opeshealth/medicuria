// Reception desk after the launch test of 28 December 2026 (RA5, RA7 to RA11): what the desk must say, read from the source.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const read=name=>readFileSync(fileURLToPath(new URL("../apps/web/components/dashboards/office/"+name,import.meta.url)),"utf8");
const pages=read("ReceptionPages.tsx"),flows=read("ReceptionWorkflows.tsx");
/** The source of one function, from its declaration to the next top-level declaration. */
const part=(src,start)=>{const at=src.indexOf(start);assert.ok(at>=0,"missing: "+start);const end=src.slice(at+start.length).search(/\r?\n(?:export )?(?:function|const|type) /);return src.slice(at,end<0?undefined:at+start.length+end);};

test("RA5: a form's refusal stands inside its card, at its top since 28 Dec 2026, and moves to the field it names",()=>{
 assert.doesNotMatch(flows,/<\/FormCard>\s*<Error /,"no refusal under the card, away from Save");
 // Launch test of 28 Dec 2026: the refusal is the card's `error` (the top of the card, under the title); it was the last line above the buttons.
 assert.ok((flows.match(/<FormCard error=\{<Error text=\{error\} need=\{t\.need\}\/>\} wrong=\{\{text:error,need:t\.need\}\}/g)??[]).length>=8,"each form card holds its own refusal");
 const error=part(flows,"function Error(");
 assert.match(error,/className="cx-note urg w"/,"the refusal takes the whole width of the field grid");
 assert.match(error,/role="alert"/);
 assert.match(error,/\.focus\(\)/,"a missing field is moved to");
 assert.match(part(flows,"export function WaitForm("),/if\(f\.an&&!proof\.proof\)\{setError\(t\.need\+t\.proof\);return;\}/,"the identity proof stays required");
});
test("RA7: the cashier state is plain words, and the button says what it does",()=>{
 const state=part(pages,"function CashierState(");
 assert.doesNotMatch(state,/disabled title=\{words\}/,"no switched-off main button named Cashier confirmed");
 assert.match(state,/<RefreshCw aria-hidden="true"\/><span>\{DESK_WORD\[lang\]\.refreshPay\}<\/span>/);
 assert.match(state,/<Pill tone="warn">\{words\}<\/Pill>/,"the state is shown as words");
 assert.match(pages,/refreshPay:"Refresh payment"/);assert.match(pages,/refreshPay:"Actualiser le paiement"/);
});
test("RA8: a switched-off Call says why in the row",()=>{
 const acts=part(pages,"function ArrivalActions(");
 assert.match(acts,/aria-describedby=\{off\?whyId:undefined\}/);
 assert.match(acts,/<small id=\{whyId\} data-reception-off-why="">\{off\}<\/small>/);
});
test("RA9: removing a ticket that was paid warns about the money and asks for a confirmation",()=>{
 const form=part(pages,"function RemoveForm(");
 assert.match(form,/const paid=ticketPaid\(a,entryOf\(a,q\.entries\)\)/);
 assert.match(form,/data-reception-remove-paid/);
 assert.match(form,/if\(paid&&!told\)\{setError\(w\.paidNeed\);return;\}/,"no removal of a paid ticket without the confirmation");
 assert.ok(form.indexOf("if(paid&&!told)")<form.indexOf("q.act(a,\"REMOVE\""),"asked before the queue command");
 assert.ok(form.indexOf("if(paid&&!told)")<form.indexOf("/cancel"),"asked before the arrival is cancelled");
 assert.match(form,/q\.act\(a,"REMOVE",why\)/,"removal stays possible");
 assert.match(form,/if\(!paid&&\(s==="waiting"\|\|s==="called"\)&&entryOf\(a,q\.entries\)\)/,"a paid ticket cancels the arrival, so the cashier is shown the fee (RC-6)");
 assert.doesNotMatch(form,/refund|billing|payments?\//i,"reception creates no money movement");
 assert.match(pages,/paidWarn:"[^"]*paid[^"]*refund[^"]*credit/);assert.match(pages,/paidWarn:"[^"]*payé[^"]*rembours[^"]*avoir/);
 assert.match(part(pages,"export const ticketPaid="),/"PAID"/);
});
test("RA10: a linked arrival shows the record's name and number, and the payment state the arrival carries",()=>{
 assert.match(part(pages,"function panelPay("),/const s=e\?\.paymentState\?\?a\.paymentState;/,"the arrival's own payment state when the queue read has no entry");
 const linked=part(pages,"function useLinkedNames(");
 assert.match(linked,/useNames\(/);assert.match(linked,/declaredName:n/);
 assert.match(part(pages,"function ArrivalsPage("),/list=useLinkedNames\(arrivalsOf\(ctx\.day\),ctx\)/);
 assert.match(part(pages,"function ArrivalsPage("),/recordNumber\(a\.patientId\)/,"the record number under the name");
 assert.match(part(pages,"function QueuePage("),/useLinkedNames\(arrivalsOf\(ctx\.day\),ctx\)/);
});
test("RA11: the desk's own handover note carries the name of who wrote it",()=>{
 const page=part(pages,"function HandoverPage(");
 assert.match(page,/self=useDrawnReception\(\)/);
 assert.match(page,/read\?\.mine\.has\(n\.noteId\)\?self\?\.name/);
 assert.doesNotMatch(page,/nameOf\(n\.senderId\)/);
});
