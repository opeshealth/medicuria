# Stock requests shared between drawings (both agents follow this exactly)

Drawings are served from the same origin (http://localhost:4601/), so they share `localStorage`. Listen to the `storage` event (and re-read on page draw) so an open tab updates without reload.

Key `med.stockRequests` = JSON array of:

```
{id:"REQ-0301", dept:"Pharmacy"|"Laboratory"|"Nursing ward"|"Outpatients / doctor"|"Reception"|"Cashier"|..., by:"name", role:"title",
 at:"2026-12-04T09:32", neededBy:"2026-12-05", priority:"Routine"|"Urgent"|"Emergency", reason:"", 
 lines:[{code:"ITM-001", name:"Examination gloves M", unit:"box of 100", qty:10, approved:null, issued:0, received:0}],
 status:"Draft"|"Submitted"|"Approved"|"Rejected"|"Picking"|"Issued"|"Part issued"|"Received"|"Cancelled",
 history:[{at, by, action, note}]}
```

Key `med.stockCatalogue` = JSON array `{code,name,unit,category,available}` written by the stock office; department pages use it, with the same built-in fallback list if empty.

Who changes what: the department creates, edits a draft, submits, cancels before picking, and confirms receipt (full or short, with reason). The stock office approves/rejects (never the requester), picks, issues (part issue keeps a back-order), and its stock figures move on issue. Ids are unique: next = max existing + 1. A "Reset sample data" control in the stock office preview clears both keys.
